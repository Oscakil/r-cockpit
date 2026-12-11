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

  function computeRPrice(entry, stop, side, mult, feeRate = 0.0012, priceStep) {
    const e = Number(entry);
    const s = Number(stop);
    const m = Number(mult);
    const fr = feeRate !== undefined ? Number(feeRate) : 0.0012;
    if (!(e > 0) || !(s > 0) || e === s || !Number.isFinite(m)) return 0;
    const step = Number(priceStep) > 0 ? Number(priceStep) : inferPriceStep(e);
    const rawDiff = Math.abs(e - s);
    const feePerUnit = ((e + s) / 2) * fr;
    const lossPerUnit = rawDiff + feePerUnit;
    // Price where net profit after round-trip fee = mult * (actual risk per unit)
    const grossMove = m * lossPerUnit + feePerUnit;
    const raw = side === "LONG" ? e + grossMove : Math.max(step, e - grossMove);
    return roundToStep(raw, step);
  }

  function computeRTargets(entry, stop, side, feeRate, priceStep) {
    return {
      breakevenPrice: computeRPrice(entry, stop, side, 0, feeRate, priceStep),
      r1Price: computeRPrice(entry, stop, side, 1, feeRate, priceStep),
      r2Price: computeRPrice(entry, stop, side, 2, feeRate, priceStep),
      r3Price: computeRPrice(entry, stop, side, 3, feeRate, priceStep),
    };
  }

  /**
   * Evaluate an optional take-profit price against an entry and actual risk budget.
   * Returns null when empty / <= 0 / NaN; never invalidates the parent sizing plan.
   */
  function evaluateTakeProfit({ entry, stop, takeProfit, side, qty, feeRate = 0.0012, priceStep, actualRiskUsdt } = {}) {
    const e = Number(entry);
    const tpRaw = Number(takeProfit);
    if (!(e > 0) || !(tpRaw > 0) || !Number.isFinite(tpRaw)) return null;
    const resolvedSide = side === "LONG" || side === "SHORT" ? side : Number(stop) > e ? "SHORT" : "LONG";
    if ((resolvedSide === "LONG" && tpRaw <= e) || (resolvedSide === "SHORT" && tpRaw >= e)) {
      return { valid: false, reason: "止盈价须在入场价盈利侧", code: "WRONG_SIDE" };
    }
    const step = Number(priceStep) > 0 ? Number(priceStep) : inferPriceStep(e);
    const tpPrice = roundToStep(tpRaw, step);
    if (tpPrice === roundToStep(e, step)) {
      return { valid: false, reason: "止盈价须在入场价盈利侧", code: "WRONG_SIDE" };
    }
    const q = Math.max(0, Number(qty) || 0);
    const fr = feeRate !== undefined ? Number(feeRate) : 0.0012;
    const risk = Number(actualRiskUsdt) || 0;
    const rawProfitDiff = Math.abs(tpRaw - e);
    const tpFeePerUnit = ((e + tpRaw) / 2) * fr;
    const tpDistPct = Number(((rawProfitDiff / e) * 100).toFixed(2));
    const grossProfitUsdt = Number((q * rawProfitDiff).toFixed(2));
    const estTpFeeUsdt = Number((q * tpFeePerUnit).toFixed(2));
    const netProfitUsdt = Number((q * (rawProfitDiff - tpFeePerUnit)).toFixed(2));
    const netRR = risk > 0 ? Number((netProfitUsdt / risk).toFixed(2)) : 0;
    return {
      valid: true,
      tpPrice,
      tpDistPct,
      grossProfitUsdt,
      estTpFeeUsdt,
      netProfitUsdt,
      netRR,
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
    const takeProfit = evaluateTakeProfit({
      entry,
      stop,
      takeProfit: p.takeProfitPrice,
      side,
      qty,
      feeRate,
      priceStep,
      actualRiskUsdt,
    });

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
      takeProfit,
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
    const totalActualRiskUsdt = Number(totalRisk.toFixed(2));
    const takeProfit = evaluateTakeProfit({
      entry: avgEntryPrice,
      stop,
      takeProfit: p.takeProfitPrice,
      side,
      qty: totalQty,
      feeRate,
      priceStep,
      actualRiskUsdt: totalActualRiskUsdt,
    });

    return {
      valid: true,
      side,
      stopPrice: roundedStop,
      legs: legsOut,
      totalQty,
      totalNotionalUsdt: Number(totalNotional.toFixed(2)),
      totalActualRiskUsdt,
      avgEntryPrice,
      avgStopDistPct,
      breakevenPrice: rTargets.breakevenPrice,
      r1Price: rTargets.r1Price,
      r2Price: rTargets.r2Price,
      r3Price: rTargets.r3Price,
      takeProfit,
      priceStep,
      qtyStep,
      minQty,
      isCurfew: sh.isCurfew,
      shanghaiHour: sh.hour,
    };
  }

  /**
   * Wilder ATR over OHLC bars ([{h,l,c}]), oldest first. Returns 0 if not enough data.
   */
  function computeAtr(bars, period = 14) {
    if (!Array.isArray(bars) || bars.length < period + 1) return 0;
    const trs = [];
    for (let i = 1; i < bars.length; i++) {
      const b = bars[i];
      const pc = bars[i - 1].c;
      trs.push(Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc)));
    }
    let atr = trs.slice(0, period).reduce((a, v) => a + v, 0) / period;
    for (let i = period; i < trs.length; i++) {
      atr = (atr * (period - 1) + trs[i]) / period;
    }
    return atr > 0 && Number.isFinite(atr) ? atr : 0;
  }

  /**
   * Nearest still-valid swing pivot stop beyond entry.
   * LONG  -> most recent confirmed pivot low below entry that has not been broken since, minus buffer.
   * SHORT -> mirror with pivot highs.
   * Falls back to the extreme of the lookback window if no unbroken pivot exists.
   *
   * @param {Object} p
   * @param {Array<{h:number,l:number}>} p.bars   oldest first (may include current forming bar)
   * @param {number} p.entry
   * @param {"LONG"|"SHORT"} p.side
   * @param {number} p.atr
   * @param {number} [p.priceStep]
   * @param {number} [p.span=3]        bars on each side required to confirm a pivot
   * @param {number} [p.minGapAtr=0.25] minimum distance from entry (in ATR) for a pivot to qualify
   * @param {number} [p.bufferAtr=0.1]  extra room beyond the pivot (in ATR) against wick sweeps
   */
  function findStructureStop(p) {
    const bars = Array.isArray(p.bars) ? p.bars : [];
    const entry = Number(p.entry);
    const atr = Number(p.atr) || 0;
    const isLong = p.side !== "SHORT";
    const span = p.span || 3;
    const minGap = (p.minGapAtr !== undefined ? p.minGapAtr : 0.25) * atr;
    const buffer = (p.bufferAtr !== undefined ? p.bufferAtr : 0.1) * atr;
    const step = Number(p.priceStep) > 0 ? Number(p.priceStep) : inferPriceStep(entry);
    const n = bars.length;
    if (!(entry > 0) || n < span * 2 + 2) return null;

    const val = (i) => (isLong ? bars[i].l : bars[i].h);
    const better = (a, b) => (isLong ? a < b : a > b); // a is more extreme than b

    // Running extreme of all bars after index i (inclusive) to test whether a pivot is still unbroken
    const tailExtreme = new Array(n);
    tailExtreme[n - 1] = val(n - 1);
    for (let i = n - 2; i >= 0; i--) {
      tailExtreme[i] = better(val(i), tailExtreme[i + 1]) ? val(i) : tailExtreme[i + 1];
    }

    const qualifies = (level) => (isLong ? level < entry - minGap : level > entry + minGap);
    const build = (level, idx, kind) => {
      const raw = isLong ? level - buffer : level + buffer;
      const stop = roundToStep(Math.max(step, raw), step);
      return {
        stop,
        level,
        barsAgo: n - 1 - idx,
        kind,
        distPct: Number(((Math.abs(entry - stop) / entry) * 100).toFixed(2)),
      };
    };

    for (let i = n - 1 - span; i >= span; i--) {
      const v = val(i);
      let isPivot = true;
      let leftTurn = false;
      let rightTurn = false;
      for (let k = i - span; k <= i + span; k++) {
        if (k === i) continue;
        if (better(val(k), v)) {
          isPivot = false;
          break;
        }
        if (k < i && better(v, val(k))) leftTurn = true;
        if (k > i && better(v, val(k))) rightTurn = true;
      }
      if (!isPivot || !leftTurn || !rightTurn) continue;
      if (i + 1 < n && better(tailExtreme[i + 1], v)) continue; // already broken
      if (!qualifies(v)) continue;
      return build(v, i, "pivot");
    }

    // Fallback: absolute extreme of the window
    let idx = 0;
    for (let i = 1; i < n; i++) if (better(val(i), val(idx))) idx = i;
    if (qualifies(val(idx))) return build(val(idx), idx, "extreme");
    return null;
  }

  root.RCockpitEngine = {
    computeAtr,
    findStructureStop,
    calculatePlan,
    calculateSplitPlan,
    computeRPrice,
    computeRTargets,
    evaluateTakeProfit,
    floorToStep,
    roundToStep,
    inferPriceStep,
    inferQtyStep,
    getShanghaiHour,
    getShanghaiTimeParts,
  };
})(typeof window !== "undefined" ? window : globalThis);
