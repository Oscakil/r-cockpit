/**
 * R-Cockpit v3.0 Deterministic Sizing Engine
 * Zero external dependencies. Supports single-entry sizing, multi-leg split-entry
 * risk-budgeted sizing, and net-of-fee 1R/2R/3R target ruler.
 */
(function (root) {
  "use strict";

  function decimalsFromStep(stepStr) {
    if (!stepStr) return null;
    const s = String(stepStr).replace(/0+$/, "");
    const dot = s.indexOf(".");
    return dot === -1 ? 0 : s.length - dot - 1;
  }

  function inferPriceStep(price) {
    const p = Math.abs(Number(price) || 0);
    if (p >= 10000) return 0.1;
    if (p >= 100) return 0.01;
    if (p >= 1) return 0.001;
    if (p >= 0.01) return 0.00001;
    return 0.0000001;
  }

  function inferQtyStep(price) {
    const p = Math.abs(Number(price) || 0);
    if (p >= 10000) return 0.001;
    if (p >= 500) return 0.01;
    if (p >= 20) return 0.1;
    return 1;
  }

  function floorToStep(val, step) {
    const s = Number(step) || 0.001;
    const dec = decimalsFromStep(s.toFixed(10));
    const floored = Math.floor((val + 1e-12) / s) * s;
    return Number(floored.toFixed(Math.min(dec ?? 4, 8)));
  }

  function roundToStep(val, step) {
    const s = Number(step) || 0.01;
    const dec = decimalsFromStep(s.toFixed(10));
    const rounded = Math.round(val / s) * s;
    return Number(rounded.toFixed(Math.min(dec ?? 4, 8)));
  }

  function getShanghaiTimeParts(nowDate) {
    const d = nowDate || new Date();
    const utcMs = d.getTime() + d.getTimezoneOffset() * 60000;
    const sh = new Date(utcMs + 8 * 3600000);
    const yyyy = sh.getFullYear();
    const mm = String(sh.getMonth() + 1).padStart(2, "0");
    const dd = String(sh.getDate()).padStart(2, "0");
    const hh = String(sh.getHours()).padStart(2, "0");
    const mi = String(sh.getMinutes()).padStart(2, "0");
    return {
      dateStr: `${yyyy}-${mm}-${dd}`,
      timeStr: `${hh}:${mi}`,
      hour: sh.getHours(),
      isCurfew: sh.getHours() >= 0 && sh.getHours() < 5,
    };
  }

  function getShanghaiHour(nowDate) {
    return getShanghaiTimeParts(nowDate).hour;
  }

  function computeRTargets(entry, stop, side, feeRate, priceStep) {
    const rawDiff = Math.abs(entry - stop);
    const feePerUnit = ((entry + stop) / 2) * feeRate;
    const lossPerUnit = rawDiff + feePerUnit;
    const calc = (mult) => {
      // Price where net profit after round-trip fee = mult * (actual risk per unit)
      const grossMove = mult * lossPerUnit + feePerUnit;
      const raw = side === "LONG" ? entry + grossMove : Math.max(priceStep, entry - grossMove);
      return roundToStep(raw, priceStep);
    };
    const breakeven = roundToStep(
      side === "LONG" ? entry + feePerUnit : Math.max(priceStep, entry - feePerUnit),
      priceStep
    );
    return {
      breakevenPrice: breakeven,
      r1Price: calc(1),
      r2Price: calc(2),
      r3Price: calc(3),
    };
  }

  /**
   * Single-entry deterministic sizing.
   */
  function calculatePlan(p) {
    const entry = Number(p.entryPrice);
    const stop = Number(p.stopPrice);
    const maxLoss = Number(p.maxLossUsdt);
    const feeRate = p.feeBufferRate !== undefined ? Number(p.feeBufferRate) : 0.0012;
    const sh = getShanghaiTimeParts(p.now);

    if (!(entry > 0) || !(stop > 0) || !(maxLoss > 0) || entry === stop) {
      return {
        valid: false,
        isCurfew: sh.isCurfew,
        shanghaiHour: sh.hour,
        reason: entry === stop ? "入场价与止损价不能相同" : "输入止损价算仓位",
      };
    }

    const side = stop < entry ? "LONG" : "SHORT";
    const priceStep = Number(p.priceStep) > 0 ? Number(p.priceStep) : inferPriceStep(entry);
    const qtyStep = Number(p.qtyStep) > 0 ? Number(p.qtyStep) : inferQtyStep(entry);
    const minQty = Number(p.minQty) > 0 ? Number(p.minQty) : qtyStep;

    const rawPriceDiff = Math.abs(entry - stop);
    const stopDistPct = (rawPriceDiff / entry) * 100;
    const feePerUnit = ((entry + stop) / 2) * feeRate;
    const lossPerUnit = rawPriceDiff + feePerUnit;

    const rawQty = maxLoss / lossPerUnit;
    const qty = floorToStep(rawQty, qtyStep);

    if (qty < minQty || qty <= 0) {
      return {
        valid: false,
        side,
        isCurfew: sh.isCurfew,
        shanghaiHour: sh.hour,
        reason: `止损过宽或金额过小（低于最小量 ${minQty}）`,
      };
    }

    const roundedEntry = roundToStep(entry, priceStep);
    const roundedStop = roundToStep(stop, priceStep);
    const notionalUsdt = Number((qty * entry).toFixed(2));
    const estFeeUsdt = Number((qty * feePerUnit).toFixed(2));
    const actualRiskUsdt = Number((qty * lossPerUnit).toFixed(2));
    const rTargets = computeRTargets(entry, stop, side, feeRate, priceStep);

    return {
      valid: true,
      side,
      entryPrice: roundedEntry,
      stopPrice: roundedStop,
      qty,
      notionalUsdt,
      actualRiskUsdt,
      estFeeUsdt,
      stopDistPct: Number(stopDistPct.toFixed(2)),
      breakevenPrice: rTargets.breakevenPrice,
      r1Price: rTargets.r1Price,
      r2Price: rTargets.r2Price,
      r3Price: rTargets.r3Price,
      oneRPrice: rTargets.r1Price,
      priceStep,
      qtyStep,
      minQty,
      isCurfew: sh.isCurfew,
      shanghaiHour: sh.hour,
    };
  }

  /**
   * Multi-leg split-entry deterministic sizing (2 or 3 legs sharing one stop-loss & total max loss).
   * Allocates the total risk budget across legs by normalized weight so worst-case full-fill loss <= maxLossUsdt.
   *
   * @param {Object} p
   * @param {Array<{price:number, weight:number}>} p.legs
   * @param {number} p.stopPrice
   * @param {number} p.maxLossUsdt
   * @param {number} [p.feeBufferRate=0.0012]
   * @param {number} [p.priceStep]
   * @param {number} [p.qtyStep]
   * @param {number} [p.minQty]
   */
  function calculateSplitPlan(p) {
    const stop = Number(p.stopPrice);
    const maxLoss = Number(p.maxLossUsdt);
    const feeRate = p.feeBufferRate !== undefined ? Number(p.feeBufferRate) : 0.0012;
    const rawLegs = Array.isArray(p.legs) ? p.legs : [];
    const sh = getShanghaiTimeParts(p.now);

    if (!(stop > 0) || !(maxLoss > 0)) {
      return { valid: false, isCurfew: sh.isCurfew, reason: "输入止损价与总亏损上限" };
    }

    const activeLegs = rawLegs
      .map((leg, idx) => ({
        index: idx,
        price: Number(leg.price),
        weight: Math.max(0, Number(leg.weight) || 0),
      }))
      .filter((leg) => leg.price > 0 && leg.weight > 0);

    if (activeLegs.length < 2) {
      return { valid: false, isCurfew: sh.isCurfew, reason: "至少填写 2 档有效入场价" };
    }

    // Verify all entries are strictly on the same side of stopPrice
    let side = null;
    for (const leg of activeLegs) {
      if (leg.price === stop) {
        return { valid: false, isCurfew: sh.isCurfew, reason: `第 ${leg.index + 1} 档入场价不能等于止损价` };
      }
      const legSide = stop < leg.price ? "LONG" : "SHORT";
      if (side && side !== legSide) {
        return { valid: false, isCurfew: sh.isCurfew, reason: "所有分批入场价必须在止损价同侧" };
      }
      side = legSide;
    }

    const refPrice = activeLegs[0].price;
    const priceStep = Number(p.priceStep) > 0 ? Number(p.priceStep) : inferPriceStep(refPrice);
    const qtyStep = Number(p.qtyStep) > 0 ? Number(p.qtyStep) : inferQtyStep(refPrice);
    const minQty = Number(p.minQty) > 0 ? Number(p.minQty) : qtyStep;
    const roundedStop = roundToStep(stop, priceStep);

    const totalWeight = activeLegs.reduce((acc, l) => acc + l.weight, 0);
    const legsOut = [];
    let totalQty = 0;
    let totalNotional = 0;
    let totalRisk = 0;

    for (const leg of activeLegs) {
      const share = leg.weight / totalWeight;
      const legBudget = maxLoss * share;
      const diff = Math.abs(leg.price - stop);
      const feePerUnit = ((leg.price + stop) / 2) * feeRate;
      const lossPerUnit = diff + feePerUnit;
      const qty = floorToStep(legBudget / lossPerUnit, qtyStep);

      if (qty < minQty || qty <= 0) {
        return {
          valid: false,
          side,
          isCurfew: sh.isCurfew,
          reason: `第 ${leg.index + 1} 档分配量低于最小下单量 (${minQty})`,
        };
      }

      const notional = Number((qty * leg.price).toFixed(2));
      const actualRisk = Number((qty * lossPerUnit).toFixed(2));
      const distPct = Number(((diff / leg.price) * 100).toFixed(2));

      legsOut.push({
        index: leg.index,
        entryPrice: roundToStep(leg.price, priceStep),
        weightPct: Math.round(share * 100),
        qty,
        notionalUsdt: notional,
        riskUsdt: actualRisk,
        stopDistPct: distPct,
      });

      totalQty += qty;
      totalNotional += qty * leg.price;
      totalRisk += actualRisk;
    }

    totalQty = roundToStep(totalQty, qtyStep);
    const avgEntryPrice = roundToStep(totalNotional / totalQty, priceStep);
    const avgStopDistPct = Number(((Math.abs(avgEntryPrice - stop) / avgEntryPrice) * 100).toFixed(2));
    const rTargets = computeRTargets(avgEntryPrice, stop, side, feeRate, priceStep);

    return {
      valid: true,
      side,
      stopPrice: roundedStop,
      legs: legsOut,
      totalQty,
      totalNotionalUsdt: Number(totalNotional.toFixed(2)),
      totalActualRiskUsdt: Number(totalRisk.toFixed(2)),
      avgEntryPrice,
      avgStopDistPct,
      breakevenPrice: rTargets.breakevenPrice,
      r1Price: rTargets.r1Price,
      r2Price: rTargets.r2Price,
      r3Price: rTargets.r3Price,
      priceStep,
      qtyStep,
      minQty,
      isCurfew: sh.isCurfew,
      shanghaiHour: sh.hour,
    };
  }

  root.RCockpitEngine = {
    calculatePlan,
    calculateSplitPlan,
    computeRTargets,
    floorToStep,
    roundToStep,
    inferPriceStep,
    inferQtyStep,
    getShanghaiHour,
    getShanghaiTimeParts,
  };
})(typeof window !== "undefined" ? window : globalThis);
