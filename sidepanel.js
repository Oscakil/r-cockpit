/**
 * R-Cockpit v3.1 Side Panel Controller
 * Silky 60fps micro-interactions + zero-friction futures risk sizing:
 * - Live price tick flash + qty pop animation + visual SL/Entry/3R trade geometry bar
 * - Precision stop-distance drag scrubber (0.5%-8%) + scroll-wheel & arrow-key nudge
 * - 1-click mirror-flip Long/Short + Binance orderbook price snatch
 * - Focus-free real-time lock sync + live sync heartbeat + auto-unlock on order submit
 * - 2/3-leg split entry with 1-click Auto-Ladder generator
 * - Daily risk budget bar + 1-click Markdown export + instant CN/EN language switch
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

  const I18N = {
    zh: {
      online: "已连币安",
      offline: "离线",
      singleTab: "单笔以损定仓",
      splitTab: "分批建仓",
      limit: "限价",
      market: "市价",
      long: "做多",
      short: "做空",
      entryLabel: "入场价",
      entryPlaceholder: "自动跟随现价",
      liveChip: "现价",
      bookPrefix: "盘口",
      stopSingle: "止损价",
      stopSplit: "统一止损价",
      stopPlaceholder: "输入止损价（支持滚轮/↑↓微调）",
      riskSingle: "最大亏损 (U)",
      riskSplit: "总最大亏损 (U)",
      legs2: "2 档",
      legs3: "3 档",
      even: "均分",
      pyramid: "金字塔",
      autoLadder: "⚡阶梯",
      fill: "填入",
      copy: "复制",
      enterSlPrompt: "输入止损价算仓位",
      feeSubDefault: "内置 0.12% 往返费+滑点",
      lockBtnIdle: "⚡ 锁定联动币安",
      lockBtnOfflinePrompt: "📋 输入止损价算仓位",
      lockBtnActive: "🔒 实时联动中 · 点击解锁",
      hintIdle: "Enter 锁定 · Esc 解锁 · M/L 切换",
      hintActive: "实时无感同步中 · 下单自动解锁",
      r1Label: "1R 推保本",
      r2Label: "2R 目标",
      r3Label: "3R 目标",
      ledgerTitle: "今日风控账本",
      manualLog: "+ 记",
      clear: "清空",
      ledgerEmpty: "锁定联动并在币安下单后自动记录<br />也可点右上角「+ 记」手动记录",
      cross: "全仓",
      isolated: "逐仓",
      unitCoin: "按币",
      unitUsdt: "按U",
      notionalPrefix: "名义",
      realLossPrefix: "含费实亏",
      slWord: "止损",
      splitFillPrompt: "填写各档价格 + 统一止损",
      avgWord: "均价",
      totalLossWord: "总亏",
      langBtn: "EN",
      tradesUnit: "笔",
      sideShortLong: "多",
      sideShortShort: "空",
      modeSplitTag: "分批",
      modeMarketTag: "市",
      modeLimitTag: "限",
    },
    en: {
      online: "Live",
      offline: "Offline",
      singleTab: "Single Sizing",
      splitTab: "Split Scaling",
      limit: "Limit",
      market: "Market",
      long: "LONG",
      short: "SHORT",
      entryLabel: "Entry Price",
      entryPlaceholder: "Follows live mark",
      liveChip: "Last",
      bookPrefix: "Book",
      stopSingle: "Stop Loss",
      stopSplit: "Unified Stop Loss",
      stopPlaceholder: "Stop price (scroll / ↑↓ nudge)",
      riskSingle: "Max Loss (USDT)",
      riskSplit: "Total Max Loss (USDT)",
      legs2: "2 Legs",
      legs3: "3 Legs",
      even: "Even",
      pyramid: "Pyramid",
      autoLadder: "⚡Ladder",
      fill: "Fill",
      copy: "Copy",
      enterSlPrompt: "Enter stop-loss to size",
      feeSubDefault: "0.12% round-trip fee buffer on",
      lockBtnIdle: "⚡ Lock & Sync Binance",
      lockBtnOfflinePrompt: "📋 Enter stop-loss to size",
      lockBtnActive: "🔒 Live Syncing · Click to Unlock",
      hintIdle: "Enter Lock · Esc Unlock · M/L Mode",
      hintActive: "Silent sync active · Auto-unlocks on fill",
      r1Label: "1R Breakeven",
      r2Label: "2R Target",
      r3Label: "3R Target",
      ledgerTitle: "Risk Ledger",
      manualLog: "+Log",
      clear: "Clear",
      ledgerEmpty: "Auto-logs on Binance order fill while locked<br />or tap \"+ Log\" to record manually",
      cross: "Cross",
      isolated: "Iso",
      unitCoin: "Coin",
      unitUsdt: "USDT",
      notionalPrefix: "Notional",
      realLossPrefix: "Net risk",
      slWord: "SL",
      splitFillPrompt: "Fill leg prices + unified stop",
      avgWord: "Avg",
      totalLossWord: "Risk",
      langBtn: "中",
      tradesUnit: "tr",
      sideShortLong: "L",
      sideShortShort: "S",
      modeSplitTag: "Split",
      modeMarketTag: "Mkt",
      modeLimitTag: "Lmt",
    },
  };

  const prefs = {
    lang: "zh", // 'zh' | 'en'
    mode: "single", // 'single' | 'split'
    orderType: "market", // 'limit' | 'market'
    maxLossUsdt: 300,
    dailyRiskCap: 1000,
    splitLegCount: 2,
    splitWeightMode: "even",
  };

  const runtime = {
    activeTabId: null,
    connected: false,
    symbol: "BTCUSDT",
    baseAsset: "BTC",
    livePrice: 0,
    prevLivePrice: 0,
    binanceUnit: "COIN",
    marginMode: "unknown",
    binanceLimitPrice: 0,
    exchangeRules: {},
    exchangeInfoLoaded: false,
    entryInputTouched: false,
    locked: false,
    syncing: false,
    lastSyncSignature: "",
    lastDisplayedQty: "",
    lastSideBias: "LONG",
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
  const langBtn = $("langBtn");

  const singleSection = $("singleSection");
  const splitSection = $("splitSection");
  const singleResultWrap = $("singleResultWrap");
  const sidePill = $("sidePill");
  const splitSidePill = $("splitSidePill");
  const entryWrap = $("entryWrap");
  const entryInput = $("entryInput");
  const snatchBookBtn = $("snatchBookBtn");
  const stopLabel = $("stopLabel");
  const stopInput = $("stopInput");
  const stopPctTag = $("stopPctTag");
  const slSlider = $("slSlider");
  const riskLabel = $("riskLabel");
  const riskInput = $("riskInput");
  const sumLeft = $("sumLeft");
  const sumSub = $("sumSub");
  const outQty = $("outQty");
  const geoWrap = $("geoWrap");
  const geoSlTxt = $("geoSlTxt");
  const geoEnTxt = $("geoEnTxt");
  const geoR3Txt = $("geoR3Txt");
  const lockBtn = $("lockBtn");
  const lockSubRow = $("lockSubRow");
  const syncPulse = $("syncPulse");
  const lockSubTxt = $("lockSubTxt");
  const lastSyncQtyTxt = $("lastSyncQtyTxt");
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
  const budgetFill = $("budgetFill");
  const ledgerList = $("ledgerList");

  let toastTimer = null;
  let tickFlashTimer = null;
  let qtyFlashTimer = null;
  let syncBlinkTimer = null;

  const t = (key) => (I18N[prefs.lang] || I18N.zh)[key] || key;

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

  function formatCompactPrice(val) {
    if (!(val > 0)) return "--";
    if (val >= 10000) return val.toLocaleString("en-US", { maximumFractionDigits: 1 });
    if (val >= 100) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return String(val);
  }

  function showToast(msg, isWarn = false) {
    toastBox.textContent = msg;
    toastBox.classList.toggle("warn", isWarn);
    toastBox.classList.remove("show");
    void toastBox.offsetWidth;
    toastBox.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.classList.remove("show"), 3200);
  }

  function copyText(str, label, flashEl = null) {
    if (!str || str === "--") return;
    navigator.clipboard?.writeText(String(str)).catch(() => {});
    if (flashEl) {
      flashEl.classList.add("copied");
      setTimeout(() => flashEl.classList.remove("copied"), 850);
    }
    showToast(prefs.lang === "en" ? `Copied${label ? " " + label : ""}: ${str}` : `已复制${label ? " " + label : ""}：${str}`);
  }

  function applyStaticI18n() {
    langBtn.textContent = t("langBtn");
    $("tabSingle").textContent = t("singleTab");
    $("tabSplit").textContent = t("splitTab");
    $("otypeLimit").textContent = t("limit");
    $("otypeMarket").textContent = t("market");
    $("entryLabel").textContent = t("entryLabel");
    entryInput.placeholder = t("entryPlaceholder");
    $("useLiveEntry").textContent = t("liveChip");
    stopInput.placeholder = t("stopPlaceholder");
    $("chipLegs2").textContent = t("legs2");
    $("chipLegs3").textContent = t("legs3");
    $("chipEven").textContent = t("even");
    $("chipPyramid").textContent = t("pyramid");
    $("autoLadderBtn").textContent = t("autoLadder");
    $("r1Label").textContent = t("r1Label");
    $("r2Label").textContent = t("r2Label");
    $("r3Label").textContent = t("r3Label");
    $("ledgerTitle").textContent = t("ledgerTitle");
    $("manualLogBtn").textContent = t("manualLog");
    $("clearLedgerBtn").textContent = t("clear");
    legInputs[0].placeholder = prefs.lang === "en" ? "Leg 1 price" : "第 1 档入场价";
    legInputs[1].placeholder = prefs.lang === "en" ? "Leg 2 price" : "第 2 档入场价";
    legInputs[2].placeholder = prefs.lang === "en" ? "Leg 3 price" : "第 3 档入场价";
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
    lastSyncQtyTxt.textContent = "";
    if (tabId) {
      await sendToTab(tabId, { type: "RC_UNLOCK" });
    }
    updateLockVisuals();
    if (wasLocked && !silent) {
      showToast(prefs.lang === "en" ? "Sync unlocked" : "已解除联动锁定", true);
    }
  }

  function updateOrderbookSnatchChip() {
    const bp = runtime.binanceLimitPrice;
    const curEntry = parseCleanNumber(entryInput.value);
    const shouldShow =
      runtime.connected &&
      !runtime.locked &&
      bp > 0 &&
      Math.abs(bp - curEntry) > 1e-8 &&
      Math.abs(bp - runtime.livePrice) > 1e-8;
    if (shouldShow) {
      snatchBookBtn.textContent = `${t("bookPrefix")} ${formatCompactPrice(bp)}`;
      snatchBookBtn.classList.remove("hidden");
    } else {
      snatchBookBtn.classList.add("hidden");
    }
  }

  function flashPriceTick(oldP, newP) {
    if (!(oldP > 0) || !(newP > 0) || oldP === newP) return;
    livePxEl.classList.remove("tick-up", "tick-down");
    void livePxEl.offsetWidth;
    livePxEl.classList.add(newP > oldP ? "tick-up" : "tick-down");
    clearTimeout(tickFlashTimer);
    tickFlashTimer = setTimeout(() => livePxEl.classList.remove("tick-up", "tick-down"), 340);
  }

  function applySnapshot(snap) {
    if (!snap || !snap.connected) {
      runtime.connected = false;
      updateHeader();
      updateLockVisuals();
      updateOrderbookSnatchChip();
      return;
    }

    const symChanged = snap.symbol && snap.symbol !== runtime.symbol;
    runtime.connected = Boolean(snap.hasOrderForm);
    runtime.symbol = snap.symbol || runtime.symbol;
    runtime.baseAsset = snap.baseAsset || runtime.baseAsset;

    if (snap.livePrice > 0) {
      const prev = runtime.livePrice;
      runtime.prevLivePrice = prev;
      runtime.livePrice = snap.livePrice;
      if (!symChanged) flashPriceTick(prev, snap.livePrice);
    }
    if (snap.binanceUnit) runtime.binanceUnit = snap.binanceUnit;
    if (snap.marginMode) runtime.marginMode = snap.marginMode;
    runtime.binanceLimitPrice = Number(snap.binanceLimitPrice) || 0;

    if (symChanged) {
      runtime.entryInputTouched = false;
      entryInput.value = runtime.livePrice > 0 ? String(runtime.livePrice) : "";
      stopInput.value = "";
      legInputs.forEach((inp) => (inp.value = ""));
      runtime.splitFilledFlags = [false, false, false];
      if (runtime.locked) {
        runtime.locked = false;
        runtime.lastSyncSignature = "";
        lastSyncQtyTxt.textContent = "";
        showToast(
          prefs.lang === "en" ? `Switched to ${runtime.symbol} · unlocked` : `已切换至 ${runtime.symbol}，联动已自动解锁`,
          true
        );
      }
    }

    updateHeader();
    updateOrderbookSnatchChip();
    recalculate();
  }

  async function refreshActiveTab() {
    if (!HAS_CHROME_EXT) {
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
      showToast(prefs.lang === "en" ? "Tab switched · sync unlocked" : "已切换标签页，联动自动解锁", true);
    }

    runtime.activeTabId = newTabId;

    if (!tab || !isBinanceFuturesUrl(tab.url)) {
      runtime.connected = false;
      runtime.binanceLimitPrice = 0;
      if (runtime.locked) {
        runtime.locked = false;
        runtime.lastSyncSignature = "";
        lastSyncQtyTxt.textContent = "";
      }
      updateHeader();
      updateOrderbookSnatchChip();
      recalculate();
      return;
    }

    let snap = await sendToTab(newTabId, { type: "RC_GET_SNAPSHOT" });
    if ((!snap || !snap.connected) && chrome.scripting && chrome.scripting.executeScript) {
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
    connText.textContent = runtime.connected ? t("online") : t("offline");

    if (runtime.connected) {
      const mText = runtime.marginMode === "isolated" ? t("isolated") : runtime.marginMode === "cross" ? t("cross") : "";
      const uText = runtime.binanceUnit === "USDT" ? t("unitUsdt") : t("unitCoin");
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
    stopLabel.textContent = isSplit ? t("stopSplit") : t("stopSingle");
    riskLabel.textContent = isSplit ? t("riskSplit") : t("riskSingle");

    document.querySelectorAll(".seg-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.otype === prefs.orderType);
    });
    entryWrap.classList.toggle("readonly", prefs.orderType === "market");
    entryInput.readOnly = prefs.orderType === "market";

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.risk) === Number(prefs.maxLossUsdt));
    });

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

  function updateTradeGeometry(plan) {
    if (!plan || !plan.valid) {
      geoWrap.classList.add("inactive");
      geoWrap.classList.remove("short");
      geoSlTxt.textContent = "SL";
      geoEnTxt.textContent = "ENTRY";
      geoR3Txt.textContent = "3R";
      return;
    }
    geoWrap.classList.remove("inactive");
    geoWrap.classList.toggle("short", plan.side === "SHORT");
    geoSlTxt.textContent = `SL ${formatCompactPrice(plan.stopPrice)}`;
    geoEnTxt.textContent = `${formatCompactPrice(plan.entryPrice)}`;
    geoR3Txt.textContent = `3R ${formatCompactPrice(plan.r3Price)}`;
  }

  function updateLockVisuals() {
    const plan = runtime.latestSinglePlan;
    lockBtn.classList.remove("locked", "offline-copy");
    lockSubRow.classList.toggle("active", runtime.locked);

    if (!plan || !plan.valid) {
      lockBtn.disabled = true;
      lockBtn.textContent = runtime.connected ? t("lockBtnIdle") : t("lockBtnOfflinePrompt");
      lockSubTxt.textContent = t("hintIdle");
      lastSyncQtyTxt.textContent = "";
      return;
    }

    lockBtn.disabled = false;

    if (!runtime.connected) {
      lockBtn.classList.add("offline-copy");
      lockBtn.textContent = `📋 ${t("copy")} · ${plan.qty} ${runtime.baseAsset}`;
      lockSubTxt.textContent = t("hintIdle");
      lastSyncQtyTxt.textContent = "";
      return;
    }

    if (runtime.locked) {
      lockBtn.classList.add("locked");
      lockBtn.textContent = t("lockBtnActive");
      lockSubTxt.textContent = t("hintActive");
      return;
    }

    const amtLabel =
      runtime.binanceUnit === "USDT" ? `${plan.notionalUsdt} USDT` : `${plan.qty} ${runtime.baseAsset}`;
    lockBtn.textContent =
      prefs.lang === "en" ? `⚡ Lock & Sync · ${amtLabel} + SL` : `⚡ 锁定联动 · ${amtLabel} + 止损`;
    lockSubTxt.textContent = t("hintIdle");
    lastSyncQtyTxt.textContent = "";
  }

  function triggerSyncPulse(syncedLabel) {
    lastSyncQtyTxt.textContent = syncedLabel ? `✓ ${syncedLabel}` : "";
    syncPulse.classList.add("blink");
    clearTimeout(syncBlinkTimer);
    syncBlinkTimer = setTimeout(() => syncPulse.classList.remove("blink"), 360);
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
        const label =
          runtime.binanceUnit === "USDT" ? `${plan.notionalUsdt}U` : `${plan.qty} ${runtime.baseAsset}`;
        triggerSyncPulse(label);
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
        sidePill.innerHTML = "--";
        stopPctTag.className = "input-unit mono";
        stopPctTag.textContent = "--";
        sumLeft.textContent = stopVal > 0 ? plan.reason : t("enterSlPrompt");
        sumSub.textContent = t("feeSubDefault");
        outQty.textContent = "--";
        runtime.lastDisplayedQty = "";
        updateTradeGeometry(null);
        updateRRuler(null);
        if (runtime.locked) {
          unlockBridge(runtime.activeTabId, true);
        }
        updateLockVisuals();
        return;
      }

      runtime.lastSideBias = plan.side;
      sidePill.className = `side-pill ${plan.side === "LONG" ? "long" : "short"}`;
      sidePill.innerHTML = `<span>${plan.side === "LONG" ? t("long") : t("short")}</span><span class="side-flip">⇄</span>`;
      stopPctTag.className = `input-unit mono ${plan.side === "LONG" ? "long-dist" : "short-dist"}`;
      stopPctTag.textContent = `${plan.side === "LONG" ? "-" : "+"}${plan.stopDistPct}%`;

      // Sync slider silently to current stop distance (clamped to slider range)
      const clampedPct = Math.max(0.5, Math.min(8, plan.stopDistPct));
      if (document.activeElement !== slSlider) {
        slSlider.value = String(Number(clampedPct.toFixed(1)));
      }

      sumLeft.textContent = `${t("notionalPrefix")} ${plan.notionalUsdt.toLocaleString("en-US")} U`;
      sumSub.textContent = `${t("realLossPrefix")} -${plan.actualRiskUsdt} U`;

      const nextQtyText = `${plan.qty} ${runtime.baseAsset}`;
      if (runtime.lastDisplayedQty && runtime.lastDisplayedQty !== nextQtyText) {
        outQty.classList.remove("qty-flash");
        void outQty.offsetWidth;
        outQty.classList.add("qty-flash");
        clearTimeout(qtyFlashTimer);
        qtyFlashTimer = setTimeout(() => outQty.classList.remove("qty-flash"), 260);
      }
      runtime.lastDisplayedQty = nextQtyText;
      outQty.textContent = nextQtyText;

      updateTradeGeometry(plan);
      updateRRuler(plan);
      updateLockVisuals();
      updateOrderbookSnatchChip();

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
      stopPctTag.className = "input-unit mono";
      stopPctTag.textContent = "--";
      for (let i = 0; i < 3; i++) {
        legQtys[i].textContent = "--";
        legFillBtns[i].disabled = true;
      }
      splitSummary.innerHTML = `<span>${splitPlan.reason || t("splitFillPrompt")}</span><strong class="mono">--</strong>`;
      updateRRuler(null);
      return;
    }

    runtime.lastSideBias = splitPlan.side;
    splitSidePill.className = `side-pill ${splitPlan.side === "LONG" ? "long" : "short"}`;
    splitSidePill.textContent = splitPlan.side === "LONG" ? t("long") : t("short");
    stopPctTag.className = `input-unit mono ${splitPlan.side === "LONG" ? "long-dist" : "short-dist"}`;
    stopPctTag.textContent = `${t("avgWord")} ${splitPlan.side === "LONG" ? "-" : "+"}${splitPlan.avgStopDistPct}%`;

    const clampedPct = Math.max(0.5, Math.min(8, splitPlan.avgStopDistPct));
    if (document.activeElement !== slSlider) {
      slSlider.value = String(Number(clampedPct.toFixed(1)));
    }

    for (let i = 0; i < 3; i++) {
      const leg = splitPlan.legs.find((l) => l.index === i);
      if (leg) {
        legQtys[i].textContent = `${leg.qty} ${runtime.baseAsset}`;
        legFillBtns[i].disabled = false;
        legFillBtns[i].classList.toggle("done", runtime.splitFilledFlags[i]);
        legFillBtns[i].textContent = runtime.splitFilledFlags[i] ? "✓" : runtime.connected ? t("fill") : t("copy");
      } else {
        legQtys[i].textContent = "--";
        legFillBtns[i].disabled = true;
      }
    }

    splitSummary.innerHTML = `
      <span>${t("avgWord")} <strong class="mono">${formatPrice(splitPlan.avgEntryPrice)}</strong> · ${t("totalLossWord")} <strong class="mono">${splitPlan.totalActualRiskUsdt} U</strong></span>
      <strong class="mono">${splitPlan.totalQty} ${runtime.baseAsset}</strong>
    `;
    updateRRuler(splitPlan);
  }

  // --- Wheel & Arrow-Key Precision Nudge ---
  function attachNudge(inputEl, getStepFn, onAfter) {
    const nudge = (dir, e) => {
      const cur = parseCleanNumber(inputEl.value) || runtime.livePrice;
      if (!(cur > 0)) return;
      let step = getStepFn(cur);
      if (e.shiftKey) step *= 10;
      else if (e.altKey) step = Math.max(step / 10, 0.00001);
      const next = Math.max(step, window.RCockpitEngine.roundToStep(cur + dir * step, step));
      inputEl.value = String(next);
      onAfter();
    };

    inputEl.addEventListener("keydown", (e) => {
      if (inputEl.readOnly) return;
      if (e.key === "ArrowUp") {
        e.preventDefault();
        nudge(1, e);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        nudge(-1, e);
      }
    });

    inputEl.addEventListener(
      "wheel",
      (e) => {
        if (inputEl.readOnly || document.activeElement !== inputEl) return;
        e.preventDefault();
        nudge(e.deltaY < 0 ? 1 : -1, e);
      },
      { passive: false }
    );
  }

  const priceNudgeStep = (cur) => {
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const tick = rules.priceStep || window.RCockpitEngine.inferPriceStep(cur);
    // ~0.05% default nudge rounded to valid tick so 1 scroll notch feels natural on BTC (~20) or SOL (~0.1)
    const natural = Math.max(tick, window.RCockpitEngine.roundToStep(cur * 0.0005, tick));
    return natural;
  };

  attachNudge(entryInput, priceNudgeStep, () => {
    runtime.entryInputTouched = true;
    recalculate();
  });
  attachNudge(stopInput, priceNudgeStep, () => recalculate());
  attachNudge(riskInput, () => 50, () => {
    const v = parseCleanNumber(riskInput.value);
    if (v > 0) prefs.maxLossUsdt = v;
    persistPrefs();
    syncModeAndControlHighlights();
    recalculate();
  });
  legInputs.forEach((inp, idx) => {
    attachNudge(inp, priceNudgeStep, () => {
      runtime.splitFilledFlags[idx] = false;
      recalculate();
    });
  });

  // --- Module 3: Daily Risk Ledger + Cap Progress Bar ---
  function getTodayStr() {
    return window.RCockpitEngine.getShanghaiTimeParts().dateStr;
  }

  function renderLedger() {
    const today = getTodayStr();
    const todayEntries = runtime.ledger.filter((item) => item.dateStr === today);
    const totalRisk = todayEntries.reduce((acc, it) => acc + (Number(it.riskUsdt) || 0), 0);
    const cap = Math.max(50, Number(prefs.dailyRiskCap) || 1000);
    const ratio = Math.min(100, (totalRisk / cap) * 100);

    ledgerStat.textContent = `${todayEntries.length} ${t("tradesUnit")} · ${Math.round(totalRisk)}/${cap} U`;
    ledgerStat.classList.toggle("over", totalRisk >= cap);

    budgetFill.style.width = `${ratio.toFixed(1)}%`;
    budgetFill.classList.toggle("warn", ratio >= 70 && ratio < 100);
    budgetFill.classList.toggle("danger", ratio >= 100);

    if (todayEntries.length === 0) {
      ledgerList.innerHTML = `<div class="ledger-empty">${t("ledgerEmpty")}</div>`;
      return;
    }

    ledgerList.innerHTML = todayEntries
      .map((item) => {
        const isLong = item.side === "LONG";
        const sideText = isLong ? t("sideShortLong") : t("sideShortShort");
        const modeTag = item.isSplit
          ? t("modeSplitTag")
          : item.orderType === "market"
          ? t("modeMarketTag")
          : t("modeLimitTag");
        return `
          <div class="ledger-item">
            <div class="lg-row-top">
              <div class="lg-left">
                <span class="lg-time mono">${item.timeStr}</span>
                <span class="lg-sym ${isLong ? "long" : "short"}">${item.baseAsset} ${sideText}<span style="opacity:.65;font-weight:500;">·${modeTag}</span></span>
              </div>
              <div class="lg-right">
                <span class="lg-risk mono">-${Math.round(item.riskUsdt)} U</span>
                <button class="lg-del" data-del-id="${item.id}" title="Delete">×</button>
              </div>
            </div>
            <div class="lg-detail mono">
              <span>${item.qty} ${item.baseAsset} @ ${formatPrice(item.entryPrice)}</span>
              <span>${t("slWord")} ${formatPrice(item.stopPrice)}</span>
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
    if (runtime.ledger.length > 100) runtime.ledger = runtime.ledger.slice(0, 100);
    saveStorage(LEDGER_KEY, runtime.ledger);
    renderLedger();
  }

  // --- Event Listeners ---
  langBtn.onclick = () => {
    prefs.lang = prefs.lang === "zh" ? "en" : "zh";
    persistPrefs();
    applyStaticI18n();
    updateHeader();
    syncModeAndControlHighlights();
    recalculate();
    renderLedger();
  };

  document.querySelectorAll(".mode-tab").forEach((btn) => {
    btn.onclick = async () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === prefs.mode) return;
      if (runtime.locked) await unlockBridge(runtime.activeTabId, true);
      prefs.mode = nextMode;
      persistPrefs();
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

  // 1-Click Mirror Flip Long <-> Short
  sidePill.onclick = () => {
    const entry = parseCleanNumber(entryInput.value) || runtime.livePrice;
    const stop = parseCleanNumber(stopInput.value);
    if (!(entry > 0) || !(stop > 0) || entry === stop) return;
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(entry);
    const diff = entry - stop; // >0 if LONG, <0 if SHORT
    const mirrored = Math.max(step, window.RCockpitEngine.roundToStep(entry + diff, step));
    stopInput.value = String(mirrored);
    recalculate();
    showToast(
      prefs.lang === "en"
        ? `Flipped to ${mirrored < entry ? "LONG" : "SHORT"} · SL ${mirrored}`
        : `已镜像翻转：${mirrored < entry ? "做多" : "做空"} · 止损 ${mirrored}`
    );
  };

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

  snatchBookBtn.onclick = () => {
    if (!(runtime.binanceLimitPrice > 0)) return;
    prefs.orderType = "limit";
    runtime.entryInputTouched = true;
    entryInput.value = String(runtime.binanceLimitPrice);
    persistPrefs();
    syncModeAndControlHighlights();
    recalculate();
    showToast(
      prefs.lang === "en"
        ? `Snatched orderbook price: ${runtime.binanceLimitPrice}`
        : `已吸取盘口价：${runtime.binanceLimitPrice}`
    );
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

  // Silky Stop-Distance Drag Scrubber
  slSlider.addEventListener("input", () => {
    const base =
      prefs.mode === "split"
        ? parseCleanNumber(legInputs[0].value) || runtime.livePrice
        : parseCleanNumber(entryInput.value) || runtime.livePrice;
    if (!(base > 0)) return;
    const pct = Number(slSlider.value) / 100;
    const isShort = runtime.lastSideBias === "SHORT";
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(base);
    const nextStop = window.RCockpitEngine.roundToStep(base * (isShort ? 1 + pct : 1 - pct), step);
    stopInput.value = String(Math.max(step, nextStop));
    recalculate();
  });

  // Auto-Ladder Generator for Split Mode
  $("autoLadderBtn").onclick = () => {
    const base = parseCleanNumber(legInputs[0].value) || runtime.livePrice;
    if (!(base > 0)) return;
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(base);
    let stop = parseCleanNumber(stopInput.value);
    if (!(stop > 0) || stop === base) {
      // Default to -3% LONG stop if stop isn't filled yet
      stop = window.RCockpitEngine.roundToStep(base * 0.97, step);
      stopInput.value = String(stop);
    }
    const span = base - stop; // >0 for LONG, <0 for SHORT
    const count = prefs.splitLegCount;
    const ratios = count === 3 ? [1.0, 0.62, 0.28] : [1.0, 0.45];
    for (let i = 0; i < count; i++) {
      const p = window.RCockpitEngine.roundToStep(stop + span * ratios[i], step);
      legInputs[i].value = String(Math.max(step, p));
    }
    runtime.splitFilledFlags = [false, false, false];
    recalculate();
    showToast(prefs.lang === "en" ? `Generated ${count}-leg ladder` : `已生成 ${count} 档等距阶梯挂单`);
  };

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
    copyText(runtime.latestSinglePlan.qty, prefs.lang === "en" ? "Qty" : "开仓量", outQty);
  };

  // Primary Lock Sync Toggle
  async function toggleLockSync() {
    const plan = runtime.latestSinglePlan;
    if (!plan || !plan.valid) return;

    if (!runtime.connected) {
      copyText(plan.qty, prefs.lang === "en" ? "Qty" : "开仓量", outQty);
      return;
    }

    if (runtime.locked) {
      await unlockBridge(runtime.activeTabId, false);
      return;
    }

    runtime.locked = true;
    runtime.lastSyncSignature = "";
    updateLockVisuals();

    const resp = await syncToBinanceNow({ isInitial: true, switchTab: true });
    if (!resp || !resp.ok) {
      runtime.locked = false;
      updateLockVisuals();
      showToast(
        prefs.lang === "en" ? "Binance inputs not found — refresh Binance tab" : "未找到币安下单输入框，请刷新币安合约页重试",
        true
      );
      return;
    }

    const slWarn = !resp.hasSlInput
      ? prefs.lang === "en"
        ? " (SL copied)"
        : "（未检测到止损框，止损价已复制）"
      : "";
    if (!resp.hasSlInput) navigator.clipboard?.writeText(String(plan.stopPrice)).catch(() => {});
    showToast(
      prefs.lang === "en"
        ? `🔒 Locked & live syncing with Binance${slWarn}`
        : `🔒 已锁定联动币安 · 现价/参数变动自动同步${slWarn}`
    );
  }

  lockBtn.onclick = toggleLockSync;

  // Power Keyboard Shortcuts (Enter -> Lock, Esc -> Unlock, M/L -> Mode)
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && runtime.locked) {
      e.preventDefault();
      unlockBridge(runtime.activeTabId, false);
      return;
    }
    if (e.key === "Enter" && prefs.mode === "single") {
      if (e.target === stopInput || e.target === riskInput || e.target === entryInput) {
        e.preventDefault();
        toggleLockSync();
      }
      return;
    }
    const isTyping = e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA");
    if (!isTyping && prefs.mode === "single" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === "m" || e.key === "M") {
        $("otypeMarket").click();
      } else if (e.key === "l" || e.key === "L") {
        $("otypeLimit").click();
      }
    }
  });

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
      if (leg) copyText(leg.qty, prefs.lang === "en" ? `Leg ${idx + 1}` : `第 ${idx + 1} 档`);
    };
  });

  legFillBtns.forEach((btn, idx) => {
    btn.onclick = async () => {
      const splitPlan = runtime.latestSplitPlan;
      if (!splitPlan || !splitPlan.valid) return;
      const leg = splitPlan.legs.find((l) => l.index === idx);
      if (!leg) return;

      if (!runtime.connected || !runtime.activeTabId) {
        copyText(leg.qty, prefs.lang === "en" ? `Leg ${idx + 1}` : `第 ${idx + 1} 档`);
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
        showToast(
          prefs.lang === "en"
            ? `✅ Leg ${idx + 1} filled: ${leg.entryPrice} · ${leg.qty} ${runtime.baseAsset} · SL ${splitPlan.stopPrice}`
            : `✅ 第 ${idx + 1} 档已填入：限价 ${leg.entryPrice} · ${leg.qty} ${runtime.baseAsset} · SL ${splitPlan.stopPrice}`
        );
      } else {
        showToast(prefs.lang === "en" ? "Fill failed — open Binance Futures tab" : "填入失败，请确认当前页是币安合约页", true);
      }
    };
  });

  // R-Ruler Click-to-Copy with tactile checkmark
  document.querySelectorAll("[data-rcopy]").forEach((cell) => {
    cell.onclick = () => {
      const plan = prefs.mode === "split" ? runtime.latestSplitPlan : runtime.latestSinglePlan;
      if (!plan || !plan.valid) return;
      const k = cell.dataset.rcopy;
      const val = k === "r1" ? plan.r1Price : k === "r2" ? plan.r2Price : plan.r3Price;
      copyText(val, k.toUpperCase(), cell);
    };
  });

  // Ledger Actions
  ledgerStat.onclick = () => {
    const promptMsg =
      prefs.lang === "en"
        ? "Set daily max risk budget (USDT):"
        : "设置今日最大预设风险上限 (USDT)：";
    const ans = window.prompt(promptMsg, String(prefs.dailyRiskCap || 1000));
    if (ans === null) return;
    const v = parseCleanNumber(ans);
    if (v >= 50) {
      prefs.dailyRiskCap = Math.round(v);
      persistPrefs();
      renderLedger();
      showToast(prefs.lang === "en" ? `Daily cap set to ${prefs.dailyRiskCap} U` : `今日风险上限已设为 ${prefs.dailyRiskCap} U`);
    }
  };

  $("manualLogBtn").onclick = () => {
    if (prefs.mode === "split") {
      const sp = runtime.latestSplitPlan;
      if (!sp || !sp.valid) return showToast(prefs.lang === "en" ? "Complete split plan first" : "先填好分批参数再记录", true);
      addLedgerEntry({
        side: sp.side,
        isSplit: true,
        qty: sp.totalQty,
        entryPrice: sp.avgEntryPrice,
        stopPrice: sp.stopPrice,
        riskUsdt: sp.totalActualRiskUsdt,
      });
      showToast(
        prefs.lang === "en"
          ? `Logged split plan: -${Math.round(sp.totalActualRiskUsdt)} U`
          : `已记录分批计划：总风险 -${Math.round(sp.totalActualRiskUsdt)} U`
      );
      return;
    }

    const p = runtime.latestSinglePlan;
    if (!p || !p.valid) return showToast(prefs.lang === "en" ? "Compute a valid size first" : "先算出有效仓位再记录", true);
    addLedgerEntry({
      side: p.side,
      orderType: prefs.orderType,
      qty: p.qty,
      entryPrice: p.entryPrice,
      stopPrice: p.stopPrice,
      riskUsdt: p.actualRiskUsdt,
    });
    showToast(
      prefs.lang === "en"
        ? `Logged trade: -${Math.round(p.actualRiskUsdt)} U`
        : `已记录今日风控账本：-${Math.round(p.actualRiskUsdt)} U`
    );
  };

  $("copyLedgerBtn").onclick = () => {
    const today = getTodayStr();
    const rows = runtime.ledger.filter((it) => it.dateStr === today);
    if (!rows.length) {
      showToast(prefs.lang === "en" ? "No entries today" : "今日暂无记录可复制", true);
      return;
    }
    const total = Math.round(rows.reduce((a, b) => a + (Number(b.riskUsdt) || 0), 0));
    const lines = [
      `R-Cockpit 风控账本 (${today}) · ${rows.length} 笔 · 预设风险 ${total}/${prefs.dailyRiskCap} U`,
      ...rows.map(
        (r) =>
          `- ${r.timeStr} | ${r.symbol} ${r.side} | ${r.qty} ${r.baseAsset} @ ${r.entryPrice} | SL ${r.stopPrice} | -${Math.round(r.riskUsdt)} U`
      ),
    ];
    copyText(lines.join("\n"), prefs.lang === "en" ? "Markdown Ledger" : "今日复盘流水");
  };

  $("clearLedgerBtn").onclick = () => {
    const today = getTodayStr();
    runtime.ledger = runtime.ledger.filter((it) => it.dateStr !== today);
    saveStorage(LEDGER_KEY, runtime.ledger);
    renderLedger();
    showToast(prefs.lang === "en" ? "Cleared today's ledger" : "已清空今日记录", true);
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
      if (sender && sender.tab && runtime.activeTabId && sender.tab.id !== runtime.activeTabId) return;

      if (msg.event === "SNAPSHOT" && msg.snapshot) {
        applySnapshot(msg.snapshot);
      } else if (msg.event === "AUTO_UNLOCK") {
        const wasLocked = runtime.locked;
        runtime.locked = false;
        runtime.lastSyncSignature = "";
        lastSyncQtyTxt.textContent = "";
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
          showToast(
            prefs.lang === "en"
              ? "✅ Order detected · Auto-unlocked & logged"
              : "✅ 检测到已下单，自动解锁并记入今日账本"
          );
        } else if (msg.reason === "SYMBOL_CHANGED") {
          showToast(
            prefs.lang === "en"
              ? `Switched to ${msg.newSymbol || ""} · unlocked`
              : `币种已切换至 ${msg.newSymbol || ""}，联动已自动解锁`,
            true
          );
        } else if (msg.reason === "ORDER_CANCELLED") {
          showToast(prefs.lang === "en" ? "Order cancelled · unlocked" : "下单已取消，联动已解锁", true);
        } else {
          showToast(prefs.lang === "en" ? "Submit clicked · unlocked" : "检测到点击下单，联动已自动解锁", true);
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
    applyStaticI18n();
    syncModeAndControlHighlights();
    renderLedger();
    await refreshActiveTab();
    loadExchangeInfo();

    setInterval(() => {
      if (!runtime.connected && HAS_CHROME_EXT) {
        refreshActiveTab();
      } else {
        updateHeader();
      }
    }, 2000);
  }

  init();
})();
