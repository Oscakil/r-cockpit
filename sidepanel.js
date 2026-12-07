/**
 * R-Cockpit v3.0 Side Panel Controller
 * - Native Chrome Side Panel synced with active Binance Futures tab via bridge.js
 * - Real-time lock sync (focus-free) + automatic unlock & ledger entry on order submission
 * - Single-entry mode + 2/3-leg risk-budgeted split-entry mode + 1R/2R/3R ruler + daily risk ledger
 */
(function () {
  "use strict";

  const HAS_CHROME_EXT = Boolean(typeof chrome !== "undefined" && chrome.tabs && chrome.runtime);
  const HAS_CHROME_STORAGE = Boolean(typeof chrome !== "undefined" && chrome.storage && chrome.storage.local);
  const STATE_KEY = "rcockpit_v3_prefs";
  const LEDGER_KEY = "rcockpit_v3_ledger";

  const WEIGHT_PRESETS = {
    2: { even: [50, 50], pyramid: [40, 60] },
    3: { even: [33, 33, 34], pyramid: [25, 35, 40] },
  };

  const prefs = {
    mode: "single", // 'single' | 'split'
    orderType: "market", // 'limit' | 'market'
    maxLossUsdt: 300,
    splitLegCount: 2, // 2 | 3
    splitWeightMode: "even", // 'even' | 'pyramid'
  };

  const runtime = {
    activeTabId: null,
    connected: false,
    symbol: "BTCUSDT",
    baseAsset: "BTC",
    livePrice: 0,
    binanceUnit: "COIN", // 'COIN' | 'USDT'
    marginMode: "unknown", // 'cross' | 'isolated' | 'unknown'
    exchangeRules: {},
    exchangeInfoLoaded: false,
    entryInputTouched: false,
    locked: false,
    syncing: false,
    lastSyncSignature: "",
    latestSinglePlan: null,
    latestSplitPlan: null,
    splitFilledFlags: [false, false, false],
    ledger: [],
  };

  const $ = (id) => document.getElementById(id);

  const symBadge = $("symBadge");
  const livePxEl = $("livePx");
  const curfewMoon = $("curfewMoon");
  const bnMetaChip = $("bnMetaChip");
  const connBadge = $("connBadge");
  const connText = $("connText");

  const singleSection = $("singleSection");
  const splitSection = $("splitSection");
  const singleResultWrap = $("singleResultWrap");
  const sidePill = $("sidePill");
  const splitSidePill = $("splitSidePill");
  const entryWrap = $("entryWrap");
  const entryInput = $("entryInput");
  const stopLabel = $("stopLabel");
  const stopInput = $("stopInput");
  const stopPctTag = $("stopPctTag");
  const riskLabel = $("riskLabel");
  const riskInput = $("riskInput");
  const sumLeft = $("sumLeft");
  const outQty = $("outQty");
  const lockBtn = $("lockBtn");
  const lockSub = $("lockSub");
  const toastBox = $("toastBox");

  const legInputs = [$("legPrice0"), $("legPrice1"), $("legPrice2")];
  const legWeights = [$("legWeight0"), $("legWeight1"), $("legWeight2")];
  const legQtys = [$("legQty0"), $("legQty1"), $("legQty2")];
  const legFillBtns = [$("legFill0"), $("legFill1"), $("legFill2")];
  const legRow2 = $("legRow2");
  const splitSummary = $("splitSummary");

  const r1Val = $("r1Val");
  const r2Val = $("r2Val");
  const r3Val = $("r3Val");

  const ledgerStat = $("ledgerStat");
  const ledgerList = $("ledgerList");

  let toastTimer = null;

  // --- Storage Helpers ---
  async function loadStorage(key, fallback) {
    if (HAS_CHROME_STORAGE) {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (res) => resolve(res && res[key] !== undefined ? res[key] : fallback));
      });
    }
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveStorage(key, val) {
    if (HAS_CHROME_STORAGE) {
      try {
        chrome.storage.local.set({ [key]: val });
      } catch (_) {}
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function persistPrefs() {
    saveStorage(STATE_KEY, { ...prefs });
  }

  function parseCleanNumber(str) {
    if (!str) return 0;
    const cleaned = String(str).replace(/,/g, "").trim();
    const m = cleaned.match(/^-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : 0;
  }

  function formatPrice(val) {
    if (!(val > 0)) return "--";
    return val >= 1000 ? val.toLocaleString("en-US", { maximumFractionDigits: 4 }) : String(val);
  }

  function showToast(msg, isWarn = false) {
    toastBox.textContent = msg;
    toastBox.classList.toggle("warn", isWarn);
    toastBox.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.classList.remove("show"), 3600);
  }

  function copyText(str, label) {
    if (!str || str === "--") return;
    navigator.clipboard?.writeText(String(str)).catch(() => {});
    showToast(`已复制${label ? " " + label : ""}：${str}`);
  }

  // --- Exchange Rules (Public Read-Only Precision) ---
  async function loadExchangeInfo() {
    if (runtime.exchangeInfoLoaded) return;
    runtime.exchangeInfoLoaded = true;
    try {
      const resp = await fetch("https://fapi.binance.com/fapi/v1/exchangeInfo");
      if (!resp.ok) return;
      const data = await resp.json();
      for (const s of data.symbols || []) {
        let priceStep = 0.01;
        let qtyStep = 0.001;
        let minQty = 0.001;
        for (const f of s.filters || []) {
          if (f.filterType === "PRICE_FILTER" && Number(f.tickSize) > 0) priceStep = Number(f.tickSize);
          if (f.filterType === "LOT_SIZE") {
            if (Number(f.stepSize) > 0) qtyStep = Number(f.stepSize);
            if (Number(f.minQty) > 0) minQty = Number(f.minQty);
          }
        }
        runtime.exchangeRules[s.symbol] = { priceStep, qtyStep, minQty };
      }
      recalculate();
    } catch (_) {}
  }

  // --- Bridge Communication ---
  function isBinanceFuturesUrl(url) {
    return typeof url === "string" && /https:\/\/www\.binance\.com\/(?:[^/]+\/)?futures\//i.test(url);
  }

  function sendToTab(tabId, message) {
    return new Promise((resolve) => {
      if (!HAS_CHROME_EXT || !tabId) return resolve(null);
      try {
        chrome.tabs.sendMessage(tabId, message, (resp) => {
          if (chrome.runtime.lastError) return resolve(null);
          resolve(resp || null);
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function unlockBridge(tabId, silent = false) {
    const wasLocked = runtime.locked;
    runtime.locked = false;
    runtime.lastSyncSignature = "";
    if (tabId) {
      await sendToTab(tabId, { type: "RC_UNLOCK" });
    }
    updateLockVisuals();
    if (wasLocked && !silent) {
      showToast("已解除联动锁定", true);
    }
  }

  function applySnapshot(snap) {
    if (!snap || !snap.connected) {
      runtime.connected = false;
      updateHeader();
      updateLockVisuals();
      return;
    }

    const symChanged = snap.symbol && snap.symbol !== runtime.symbol;
    runtime.connected = Boolean(snap.hasOrderForm);
    runtime.symbol = snap.symbol || runtime.symbol;
    runtime.baseAsset = snap.baseAsset || runtime.baseAsset;
    if (snap.livePrice > 0) runtime.livePrice = snap.livePrice;
    if (snap.binanceUnit) runtime.binanceUnit = snap.binanceUnit;
    if (snap.marginMode) runtime.marginMode = snap.marginMode;

    if (symChanged) {
      runtime.entryInputTouched = false;
      entryInput.value = runtime.livePrice > 0 ? String(runtime.livePrice) : "";
      stopInput.value = "";
      legInputs.forEach((inp) => (inp.value = ""));
      runtime.splitFilledFlags = [false, false, false];
      if (runtime.locked) {
        runtime.locked = false;
        runtime.lastSyncSignature = "";
        showToast(`已切换至 ${runtime.symbol}，联动已自动解锁`, true);
      }
    }

    updateHeader();
    recalculate();
  }

  async function refreshActiveTab() {
    if (!HAS_CHROME_EXT) {
      // Standalone preview fallback (no chrome.tabs)
      updateHeader();
      recalculate();
      return;
    }

    let tabs = [];
    try {
      tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    } catch (_) {
      return;
    }

    const tab = tabs[0];
    const prevTabId = runtime.activeTabId;
    const newTabId = tab ? tab.id : null;

    if (prevTabId && prevTabId !== newTabId && runtime.locked) {
      await unlockBridge(prevTabId, true);
      showToast("已切换标签页，联动自动解锁", true);
    }

    runtime.activeTabId = newTabId;

    if (!tab || !isBinanceFuturesUrl(tab.url)) {
      runtime.connected = false;
      if (runtime.locked) {
        runtime.locked = false;
        runtime.lastSyncSignature = "";
      }
      updateHeader();
      recalculate();
      return;
    }

    let snap = await sendToTab(newTabId, { type: "RC_GET_SNAPSHOT" });
    if ((!snap || !snap.connected) && chrome.scripting && chrome.scripting.executeScript) {
      // Auto-inject bridge.js into already-open Binance tabs after extension reload (zero page refresh needed!)
      try {
        await chrome.scripting.executeScript({ target: { tabId: newTabId }, files: ["bridge.js"] });
        await new Promise((r) => setTimeout(r, 120));
        snap = await sendToTab(newTabId, { type: "RC_GET_SNAPSHOT" });
      } catch (_) {}
    }
    if (snap && snap.connected) {
      applySnapshot(snap);
    } else {
      runtime.connected = false;
      updateHeader();
      recalculate();
    }
  }

  // --- UI Sync ---
  function updateHeader() {
    symBadge.textContent = runtime.symbol;
    livePxEl.textContent = runtime.livePrice > 0 ? formatPrice(runtime.livePrice) : "--";

    const sh = window.RCockpitEngine.getShanghaiTimeParts();
    curfewMoon.classList.toggle("show", sh.isCurfew);

    connBadge.classList.toggle("online", runtime.connected);
    connText.textContent = runtime.connected ? "已连币安" : "离线";

    if (runtime.connected) {
      const mText = runtime.marginMode === "isolated" ? "逐仓" : runtime.marginMode === "cross" ? "全仓" : "";
      const uText = runtime.binanceUnit === "USDT" ? "按U" : "按币";
      bnMetaChip.textContent = mText ? `${mText} · ${uText}` : uText;
      bnMetaChip.classList.remove("hidden");
    } else {
      bnMetaChip.classList.add("hidden");
    }
  }

  function syncModeAndControlHighlights() {
    document.querySelectorAll(".mode-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === prefs.mode);
    });

    const isSplit = prefs.mode === "split";
    singleSection.classList.toggle("hidden", isSplit);
    singleResultWrap.classList.toggle("hidden", isSplit);
    splitSection.classList.toggle("hidden", !isSplit);
    stopLabel.textContent = isSplit ? "统一止损价" : "止损价";
    riskLabel.textContent = isSplit ? "总最大亏损 (U)" : "最大亏损 (U)";

    // Order type tabs
    document.querySelectorAll(".seg-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.otype === prefs.orderType);
    });
    entryWrap.classList.toggle("readonly", prefs.orderType === "market");
    entryInput.readOnly = prefs.orderType === "market";

    // Risk presets
    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.risk) === Number(prefs.maxLossUsdt));
    });

    // Split chips
    document.querySelectorAll("[data-legs]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.legs) === prefs.splitLegCount);
    });
    document.querySelectorAll("[data-weight]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.weight === prefs.splitWeightMode);
    });

    legRow2.classList.toggle("hidden", prefs.splitLegCount < 3);
    const wArr = WEIGHT_PRESETS[prefs.splitLegCount][prefs.splitWeightMode];
    for (let i = 0; i < 3; i++) {
      if (wArr[i] !== undefined) legWeights[i].textContent = `${wArr[i]}%`;
    }
  }

  function updateRRuler(plan) {
    if (!plan || !plan.valid) {
      r1Val.textContent = "--";
      r2Val.textContent = "--";
      r3Val.textContent = "--";
      return;
    }
    r1Val.textContent = formatPrice(plan.r1Price);
    r2Val.textContent = formatPrice(plan.r2Price);
    r3Val.textContent = formatPrice(plan.r3Price);
  }

  function updateLockVisuals() {
    const plan = runtime.latestSinglePlan;
    lockBtn.classList.remove("locked", "offline-copy");
    lockSub.classList.add("hidden");

    if (!plan || !plan.valid) {
      lockBtn.disabled = true;
      lockBtn.textContent = runtime.connected ? "⚡ 锁定联动币安" : "📋 输入止损价算仓位";
      return;
    }

    lockBtn.disabled = false;

    if (!runtime.connected) {
      lockBtn.classList.add("offline-copy");
      lockBtn.textContent = `📋 复制开仓量 · ${plan.qty} ${runtime.baseAsset}`;
      return;
    }

    if (runtime.locked) {
      lockBtn.classList.add("locked");
      lockBtn.textContent = "🔒 实时联动中 · 点击解锁";
      lockSub.classList.remove("hidden");
      return;
    }

    const amtLabel =
      runtime.binanceUnit === "USDT" ? `${plan.notionalUsdt} USDT` : `${plan.qty} ${runtime.baseAsset}`;
    lockBtn.textContent = `⚡ 锁定联动 · ${amtLabel} + 止损`;
  }

  // --- Silent Live Sync to Binance when Locked ---
  async function syncToBinanceNow({ isInitial = false, switchTab = false } = {}) {
    if (!runtime.connected || !runtime.activeTabId) return null;
    const plan = runtime.latestSinglePlan;
    if (!plan || !plan.valid) return null;
    if (!isInitial && !runtime.locked) return null;

    const sig = `${prefs.orderType}|${plan.entryPrice}|${plan.qty}|${plan.notionalUsdt}|${plan.stopPrice}|${runtime.binanceUnit}`;
    if (!isInitial && sig === runtime.lastSyncSignature) return null;
    if (runtime.syncing && !isInitial) return null;

    runtime.syncing = true;
    try {
      const resp = await sendToTab(runtime.activeTabId, {
        type: "RC_SYNC",
        payload: {
          orderType: prefs.orderType,
          entryPrice: plan.entryPrice,
          qty: plan.qty,
          notionalUsdt: plan.notionalUsdt,
          stopPrice: plan.stopPrice,
          switchTab: Boolean(switchTab),
          locked: true,
          isInitial: Boolean(isInitial),
          ensureSl: Boolean(isInitial),
        },
      });
      if (resp && resp.ok) {
        runtime.lastSyncSignature = sig;
      }
      return resp;
    } finally {
      runtime.syncing = false;
    }
  }

  // --- Recalculate Single & Split Plans ---
  function recalculate() {
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const stopVal = parseCleanNumber(stopInput.value);
    const riskVal = parseCleanNumber(riskInput.value);

    if (prefs.mode === "single") {
      if (prefs.orderType === "market" && runtime.livePrice > 0) {
        entryInput.value = String(runtime.livePrice);
      } else if (
        prefs.orderType === "limit" &&
        !runtime.entryInputTouched &&
        runtime.livePrice > 0 &&
        !entryInput.value
      ) {
        entryInput.value = String(runtime.livePrice);
      }

      const entryVal = parseCleanNumber(entryInput.value);
      const plan = window.RCockpitEngine.calculatePlan({
        entryPrice: entryVal,
        stopPrice: stopVal,
        maxLossUsdt: riskVal,
        feeBufferRate: 0.0012,
        priceStep: rules.priceStep,
        qtyStep: rules.qtyStep,
        minQty: rules.minQty,
      });

      runtime.latestSinglePlan = plan;

      if (!plan.valid) {
        sidePill.className = "side-pill";
        sidePill.textContent = "--";
        stopPctTag.textContent = "--";
        sumLeft.textContent = stopVal > 0 ? plan.reason : "输入止损价算仓位";
        outQty.textContent = "--";
        updateRRuler(null);
        if (runtime.locked) {
          unlockBridge(runtime.activeTabId, true);
        }
        updateLockVisuals();
        return;
      }

      sidePill.className = `side-pill ${plan.side === "LONG" ? "long" : "short"}`;
      sidePill.textContent = plan.side === "LONG" ? "做多" : "做空";
      stopPctTag.textContent = `${plan.side === "LONG" ? "-" : "+"}${plan.stopDistPct}%`;
      sumLeft.textContent = `约 ${plan.notionalUsdt.toLocaleString("en-US")} U`;
      outQty.textContent = `${plan.qty} ${runtime.baseAsset}`;

      updateRRuler(plan);
      updateLockVisuals();

      // If locked in single mode, push silent real-time update whenever values change
      if (runtime.locked && runtime.connected) {
        syncToBinanceNow({ isInitial: false, switchTab: false });
      }
      return;
    }

    // --- SPLIT MODE ---
    const wArr = WEIGHT_PRESETS[prefs.splitLegCount][prefs.splitWeightMode];
    const legsPayload = [];
    for (let i = 0; i < prefs.splitLegCount; i++) {
      legsPayload.push({
        price: parseCleanNumber(legInputs[i].value),
        weight: wArr[i],
      });
    }

    const splitPlan = window.RCockpitEngine.calculateSplitPlan({
      legs: legsPayload,
      stopPrice: stopVal,
      maxLossUsdt: riskVal,
      feeBufferRate: 0.0012,
      priceStep: rules.priceStep,
      qtyStep: rules.qtyStep,
      minQty: rules.minQty,
    });

    runtime.latestSplitPlan = splitPlan;

    if (!splitPlan.valid) {
      splitSidePill.className = "side-pill";
      splitSidePill.textContent = "--";
      stopPctTag.textContent = "--";
      for (let i = 0; i < 3; i++) {
        legQtys[i].textContent = "--";
        legFillBtns[i].disabled = true;
      }
      splitSummary.innerHTML = `<span>${splitPlan.reason}</span><strong class="mono">--</strong>`;
      updateRRuler(null);
      return;
    }

    splitSidePill.className = `side-pill ${splitPlan.side === "LONG" ? "long" : "short"}`;
    splitSidePill.textContent = splitPlan.side === "LONG" ? "做多" : "做空";
    stopPctTag.textContent = `均 ${splitPlan.side === "LONG" ? "-" : "+"}${splitPlan.avgStopDistPct}%`;

    for (let i = 0; i < 3; i++) {
      const leg = splitPlan.legs.find((l) => l.index === i);
      if (leg) {
        legQtys[i].textContent = `${leg.qty} ${runtime.baseAsset}`;
        legFillBtns[i].disabled = false;
        legFillBtns[i].classList.toggle("done", runtime.splitFilledFlags[i]);
        legFillBtns[i].textContent = runtime.splitFilledFlags[i] ? "✓" : runtime.connected ? "填入" : "复制";
      } else {
        legQtys[i].textContent = "--";
        legFillBtns[i].disabled = true;
      }
    }

    splitSummary.innerHTML = `
      <span>均价 <strong class="mono">${formatPrice(splitPlan.avgEntryPrice)}</strong> · 总亏 <strong class="mono">${splitPlan.totalActualRiskUsdt} U</strong></span>
      <strong class="mono">${splitPlan.totalQty} ${runtime.baseAsset}</strong>
    `;
    updateRRuler(splitPlan);
  }

  // --- Module 3: Daily Risk Ledger ---
  function getTodayStr() {
    return window.RCockpitEngine.getShanghaiTimeParts().dateStr;
  }

  function renderLedger() {
    const today = getTodayStr();
    const todayEntries = runtime.ledger.filter((item) => item.dateStr === today);
    const totalRisk = todayEntries.reduce((acc, it) => acc + (Number(it.riskUsdt) || 0), 0);
    ledgerStat.textContent = `${todayEntries.length} 笔 · ${Math.round(totalRisk)} U`;

    if (todayEntries.length === 0) {
      ledgerList.innerHTML = `<div class="ledger-empty">锁定联动并在币安下单后自动记录<br />也可点右上角「+ 记一笔」手动记录</div>`;
      return;
    }

    ledgerList.innerHTML = todayEntries
      .map((item) => {
        const isLong = item.side === "LONG";
        const sideText = isLong ? "多" : "空";
        const modeTag = item.isSplit ? "分批" : item.orderType === "market" ? "市" : "限";
        return `
          <div class="ledger-item">
            <div class="lg-row-top">
              <div class="lg-left">
                <span class="lg-time mono">${item.timeStr}</span>
                <span class="lg-sym ${isLong ? "long" : "short"}">${item.baseAsset} ${sideText}<span style="opacity:.65;font-weight:500;">·${modeTag}</span></span>
              </div>
              <div class="lg-right">
                <span class="lg-risk mono">-${Math.round(item.riskUsdt)} U</span>
                <button class="lg-del" data-del-id="${item.id}" title="删除此条">×</button>
              </div>
            </div>
            <div class="lg-detail mono">
              <span>${item.qty} ${item.baseAsset} @ ${formatPrice(item.entryPrice)}</span>
              <span>止损 ${formatPrice(item.stopPrice)}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function addLedgerEntry(entry) {
    const sh = window.RCockpitEngine.getShanghaiTimeParts();
    const item = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateStr: sh.dateStr,
      timeStr: sh.timeStr,
      symbol: entry.symbol || runtime.symbol,
      baseAsset: entry.baseAsset || runtime.baseAsset,
      side: entry.side,
      orderType: entry.orderType || prefs.orderType,
      isSplit: Boolean(entry.isSplit),
      qty: entry.qty,
      entryPrice: entry.entryPrice,
      stopPrice: entry.stopPrice,
      riskUsdt: entry.riskUsdt,
    };
    runtime.ledger.unshift(item);
    // Keep only recent 100 entries locally
    if (runtime.ledger.length > 100) runtime.ledger = runtime.ledger.slice(0, 100);
    saveStorage(LEDGER_KEY, runtime.ledger);
    renderLedger();
  }

  // --- Event Listeners ---
  document.querySelectorAll(".mode-tab").forEach((btn) => {
    btn.onclick = async () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === prefs.mode) return;
      if (runtime.locked) await unlockBridge(runtime.activeTabId, true);
      prefs.mode = nextMode;
      persistPrefs();
      // Pre-fill leg 1 with live price if empty when switching to split
      if (nextMode === "split" && runtime.livePrice > 0 && !legInputs[0].value) {
        const rules = runtime.exchangeRules[runtime.symbol] || {};
        const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(runtime.livePrice);
        legInputs[0].value = String(window.RCockpitEngine.roundToStep(runtime.livePrice, step));
        if (!legInputs[1].value) {
          legInputs[1].value = String(window.RCockpitEngine.roundToStep(runtime.livePrice * 0.985, step));
        }
      }
      syncModeAndControlHighlights();
      recalculate();
    };
  });

  document.querySelectorAll(".seg-tab").forEach((btn) => {
    btn.onclick = () => {
      prefs.orderType = btn.dataset.otype;
      if (prefs.orderType === "market" && runtime.livePrice > 0) {
        entryInput.value = String(runtime.livePrice);
      }
      persistPrefs();
      syncModeAndControlHighlights();
      recalculate();
      if (runtime.locked && runtime.connected) {
        syncToBinanceNow({ isInitial: false, switchTab: true });
      }
    };
  });

  $("useLiveEntry").onclick = () => {
    if (!(runtime.livePrice > 0)) return;
    prefs.orderType = "limit";
    runtime.entryInputTouched = true;
    entryInput.value = String(runtime.livePrice);
    persistPrefs();
    syncModeAndControlHighlights();
    recalculate();
    if (runtime.locked && runtime.connected) {
      syncToBinanceNow({ isInitial: false, switchTab: true });
    }
  };

  document.querySelectorAll("[data-slpct]").forEach((btn) => {
    btn.onclick = () => {
      const base =
        prefs.mode === "split"
          ? parseCleanNumber(legInputs[0].value) || runtime.livePrice
          : parseCleanNumber(entryInput.value) || runtime.livePrice;
      if (!(base > 0)) return;
      const pct = Number(btn.dataset.slpct) / 100;
      const rules = runtime.exchangeRules[runtime.symbol] || {};
      const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(base);
      stopInput.value = String(window.RCockpitEngine.roundToStep(base * (1 + pct), step));
      recalculate();
    };
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.onclick = () => {
      prefs.maxLossUsdt = Number(btn.dataset.risk);
      riskInput.value = String(prefs.maxLossUsdt);
      persistPrefs();
      syncModeAndControlHighlights();
      recalculate();
    };
  });

  riskInput.oninput = () => {
    const v = parseCleanNumber(riskInput.value);
    if (v > 0) prefs.maxLossUsdt = v;
    persistPrefs();
    syncModeAndControlHighlights();
    recalculate();
  };

  entryInput.oninput = () => {
    runtime.entryInputTouched = true;
    recalculate();
  };

  stopInput.oninput = () => recalculate();

  outQty.onclick = () => {
    if (!runtime.latestSinglePlan?.valid) return;
    copyText(runtime.latestSinglePlan.qty, "开仓量");
  };

  // Primary Lock Sync Button
  lockBtn.onclick = async () => {
    const plan = runtime.latestSinglePlan;
    if (!plan || !plan.valid) return;

    if (!runtime.connected) {
      copyText(plan.qty, "开仓量");
      return;
    }

    if (runtime.locked) {
      await unlockBridge(runtime.activeTabId, false);
      return;
    }

    // Arm live lock + initial fill
    runtime.locked = true;
    runtime.lastSyncSignature = "";
    updateLockVisuals();

    const resp = await syncToBinanceNow({ isInitial: true, switchTab: true });
    if (!resp || !resp.ok) {
      runtime.locked = false;
      updateLockVisuals();
      showToast("未找到币安下单输入框，请刷新币安合约页重试", true);
      return;
    }

    const slWarn = !resp.hasSlInput ? "（未检测到止损框，止损价已复制）" : "";
    if (!resp.hasSlInput) navigator.clipboard?.writeText(String(plan.stopPrice)).catch(() => {});
    showToast(`🔒 已锁定联动币安 · 现价/参数变动自动同步${slWarn}`);
  };

  // Split Mode Controls
  document.querySelectorAll("[data-legs]").forEach((btn) => {
    btn.onclick = () => {
      prefs.splitLegCount = Number(btn.dataset.legs);
      runtime.splitFilledFlags = [false, false, false];
      if (prefs.splitLegCount === 3 && !legInputs[2].value && runtime.livePrice > 0) {
        const rules = runtime.exchangeRules[runtime.symbol] || {};
        const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(runtime.livePrice);
        legInputs[2].value = String(window.RCockpitEngine.roundToStep(runtime.livePrice * 0.97, step));
      }
      persistPrefs();
      syncModeAndControlHighlights();
      recalculate();
    };
  });

  document.querySelectorAll("[data-weight]").forEach((btn) => {
    btn.onclick = () => {
      prefs.splitWeightMode = btn.dataset.weight;
      runtime.splitFilledFlags = [false, false, false];
      persistPrefs();
      syncModeAndControlHighlights();
      recalculate();
    };
  });

  legInputs.forEach((inp, idx) => {
    inp.oninput = () => {
      runtime.splitFilledFlags[idx] = false;
      recalculate();
    };
  });

  legQtys.forEach((el, idx) => {
    el.onclick = () => {
      const leg = runtime.latestSplitPlan?.legs?.find((l) => l.index === idx);
      if (leg) copyText(leg.qty, `第 ${idx + 1} 档数量`);
    };
  });

  legFillBtns.forEach((btn, idx) => {
    btn.onclick = async () => {
      const splitPlan = runtime.latestSplitPlan;
      if (!splitPlan || !splitPlan.valid) return;
      const leg = splitPlan.legs.find((l) => l.index === idx);
      if (!leg) return;

      if (!runtime.connected || !runtime.activeTabId) {
        copyText(leg.qty, `第 ${idx + 1} 档数量`);
        return;
      }

      const resp = await sendToTab(runtime.activeTabId, {
        type: "RC_SYNC",
        payload: {
          orderType: "limit",
          entryPrice: leg.entryPrice,
          qty: leg.qty,
          notionalUsdt: leg.notionalUsdt,
          stopPrice: splitPlan.stopPrice,
          switchTab: true,
          locked: false,
          isInitial: true,
          ensureSl: true,
          flash: true,
        },
      });

      if (resp && resp.ok) {
        runtime.splitFilledFlags[idx] = true;
        recalculate();
        showToast(`✅ 第 ${idx + 1} 档已填入：限价 ${leg.entryPrice} · ${leg.qty} ${runtime.baseAsset} · SL ${splitPlan.stopPrice}`);
      } else {
        showToast("填入失败，请确认当前页是币安合约页", true);
      }
    };
  });

  // R-Ruler Click-to-Copy
  document.querySelectorAll("[data-rcopy]").forEach((cell) => {
    cell.onclick = () => {
      const plan = prefs.mode === "split" ? runtime.latestSplitPlan : runtime.latestSinglePlan;
      if (!plan || !plan.valid) return;
      const k = cell.dataset.rcopy;
      const val = k === "r1" ? plan.r1Price : k === "r2" ? plan.r2Price : plan.r3Price;
      copyText(val, k.toUpperCase());
    };
  });

  // Ledger Actions
  $("manualLogBtn").onclick = () => {
    if (prefs.mode === "split") {
      const sp = runtime.latestSplitPlan;
      if (!sp || !sp.valid) return showToast("先填好分批参数再记录", true);
      addLedgerEntry({
        side: sp.side,
        isSplit: true,
        qty: sp.totalQty,
        entryPrice: sp.avgEntryPrice,
        stopPrice: sp.stopPrice,
        riskUsdt: sp.totalActualRiskUsdt,
      });
      showToast(`已记录分批计划：总风险 -${Math.round(sp.totalActualRiskUsdt)} U`);
      return;
    }

    const p = runtime.latestSinglePlan;
    if (!p || !p.valid) return showToast("先算出有效仓位再记录", true);
    addLedgerEntry({
      side: p.side,
      orderType: prefs.orderType,
      qty: p.qty,
      entryPrice: p.entryPrice,
      stopPrice: p.stopPrice,
      riskUsdt: p.actualRiskUsdt,
    });
    showToast(`已记录今日风控账本：-${Math.round(p.actualRiskUsdt)} U`);
  };

  $("clearLedgerBtn").onclick = () => {
    const today = getTodayStr();
    runtime.ledger = runtime.ledger.filter((it) => it.dateStr !== today);
    saveStorage(LEDGER_KEY, runtime.ledger);
    renderLedger();
    showToast("已清空今日记录", true);
  };

  ledgerList.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del-id]");
    if (!delBtn) return;
    const id = delBtn.dataset.delId;
    runtime.ledger = runtime.ledger.filter((it) => it.id !== id);
    saveStorage(LEDGER_KEY, runtime.ledger);
    renderLedger();
  });

  // --- Listen to Bridge Push Events & Tab Switches ---
  if (HAS_CHROME_EXT) {
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (!msg || msg.type !== "RC_BRIDGE_EVENT") return;
      // Ignore events from background Binance tabs so two open pairs never cross-talk
      if (sender && sender.tab && runtime.activeTabId && sender.tab.id !== runtime.activeTabId) return;

      if (msg.event === "SNAPSHOT" && msg.snapshot) {
        applySnapshot(msg.snapshot);
      } else if (msg.event === "AUTO_UNLOCK") {
        const wasLocked = runtime.locked;
        runtime.locked = false;
        runtime.lastSyncSignature = "";
        updateLockVisuals();

        if (!wasLocked) return;

        if (msg.reason === "ORDER_SUBMITTED" && msg.confirmed) {
          const plan = runtime.latestSinglePlan;
          if (plan && plan.valid) {
            addLedgerEntry({
              side: msg.sideHint || plan.side,
              orderType: prefs.orderType,
              qty: plan.qty,
              entryPrice: plan.entryPrice,
              stopPrice: plan.stopPrice,
              riskUsdt: plan.actualRiskUsdt,
            });
          }
          showToast("✅ 检测到已下单，自动解锁并记入今日账本");
        } else if (msg.reason === "SYMBOL_CHANGED") {
          showToast(`币种已切换至 ${msg.newSymbol || ""}，联动已自动解锁`, true);
        } else if (msg.reason === "ORDER_CANCELLED") {
          showToast("下单已取消，联动已解锁", true);
        } else {
          showToast("检测到点击下单，联动已自动解锁", true);
        }
      }
    });

    chrome.tabs.onActivated.addListener(() => refreshActiveTab());
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (tabId === runtime.activeTabId && (changeInfo.url || changeInfo.status === "complete")) {
        refreshActiveTab();
      }
    });
    if (chrome.windows && chrome.windows.onFocusChanged) {
      chrome.windows.onFocusChanged.addListener(() => refreshActiveTab());
    }
  }

  // Cleanly remove green outline on Binance if user closes the Side Panel while locked
  window.addEventListener("pagehide", () => {
    if (runtime.locked && runtime.activeTabId) {
      sendToTab(runtime.activeTabId, { type: "RC_UNLOCK" });
    }
  });

  // --- Boot ---
  async function init() {
    const savedPrefs = await loadStorage(STATE_KEY, null);
    if (savedPrefs && typeof savedPrefs === "object") {
      Object.assign(prefs, savedPrefs);
    }
    const savedLedger = await loadStorage(LEDGER_KEY, []);
    if (Array.isArray(savedLedger)) {
      runtime.ledger = savedLedger;
    }

    riskInput.value = String(prefs.maxLossUsdt);
    syncModeAndControlHighlights();
    renderLedger();
    await refreshActiveTab();
    loadExchangeInfo();

    // Gentle heartbeat in case tab loaded after sidepanel opened
    setInterval(() => {
      if (!runtime.connected && HAS_CHROME_EXT) {
        refreshActiveTab();
      } else {
        updateHeader(); // Keep curfew moon & date accurate across midnight
      }
    }, 2000);
  }

  init();
})();
