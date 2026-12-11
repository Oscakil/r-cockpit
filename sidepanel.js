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
      tpLabel: "止盈价",
      tpOptTag: "可选",
      tpPlaceholder: "可选 · 手输或点 R 倍数",
      tpClearTitle: "清除止盈",
      tpWrongSide: "方向反了",
      tpWrongSideHint: "止盈须在入场价盈利侧（不影响定仓）",
      tpFeeExceedHint: "止盈过近，扣除往返费后预期净亏",
      tpNeedStopToast: "请先设置有效止损价，再点 R 倍数填入止盈",
      netProfitPrefix: "净赚",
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
      hintIdle: "Enter 锁定 · 1–5 止损 · M/L 切换",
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
      tpLabel: "Take Profit",
      tpOptTag: "opt",
      tpPlaceholder: "Optional · price or R chip",
      tpClearTitle: "Clear take profit",
      tpWrongSide: "Wrong side",
      tpWrongSideHint: "TP must be on profit side (skipped)",
      tpFeeExceedHint: "TP too tight — fees exceed profit",
      tpNeedStopToast: "Set a valid stop-loss first to fill TP by R",
      netProfitPrefix: "Net",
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
      hintIdle: "Enter Lock · 1–5 Stop · M/L Mode",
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

  const DEFAULT_SL_PCT_PRESETS = [1, 2];

  const prefs = {
    lang: "zh", // 'zh' | 'en'
    mode: "single", // 'single' | 'split'
    orderType: "market", // 'limit' | 'market'
    maxLossUsdt: 300,
    dailyRiskCap: 1000,
    splitLegCount: 2,
    splitWeightMode: "even",
    slPctPresets: [...DEFAULT_SL_PCT_PRESETS],
    atrTf: "1h",
  };

  const FEE_RATE = 0.0012;
  const FEE_SHARE_WARN = 0.2;
  const FEE_SHARE_DANGER = 0.35;
  const MIN_HEALTHY_STOP_PCT = Number((FEE_RATE * 100 * (1 / FEE_SHARE_WARN - 1)).toFixed(2)); // 0.48%
  const KL_TTL = { "15m": 60000, "1h": 120000, "4h": 300000 };
  const SLIDER_MIN = 0.2;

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
    kl: { key: "", ts: 0, bars: [], atr: 0 },
    klLoading: null,
    klRetryAt: 0,
    stopSource: null,
    tpSource: null,
    sliderTicks: [],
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
  const slPctChips = $("slPctChips");
  const slPctBtns = Array.from(document.querySelectorAll("[data-slpct]"));
  const editSlPctBtn = $("editSlPctBtn");
  const slPctEditor = $("slPctEditor");
  const slPctInputs = [$("slPctInput0"), $("slPctInput1")];
  const saveSlPctBtn = $("saveSlPctBtn");
  const structStopBtn = $("structStopBtn");
  const atrBtns = [$("atr1Btn"), $("atr2Btn")];
  const tfBtns = Array.from(document.querySelectorAll(".tf-btn"));
  const sliderTicksEl = $("sliderTicks");
  const slMinTxt = $("slMinTxt");
  const slMaxTxt = $("slMaxTxt");
  const stopHint = $("stopHint");
  const stopInput = $("stopInput");
  const stopPctTag = $("stopPctTag");
  const tpLabel = $("tpLabel");
  const tpOptTag = $("tpOptTag");
  const tpRBtns = Array.from(document.querySelectorAll("[data-tpr]"));
  const clearTpBtn = $("clearTpBtn");
  const tpInput = $("tpInput");
  const tpMetaTag = $("tpMetaTag");
  const tpHint = $("tpHint");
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

  function normalizeSlPctPresets(raw) {
    if (!Array.isArray(raw) || raw.length !== 2) return [...DEFAULT_SL_PCT_PRESETS];
    const parsed = raw.map((v) => Math.round(Math.abs(Number(v)) * 100) / 100);
    if (parsed.some((v) => !Number.isFinite(v) || v < 0.05 || v > 80)) {
      return [...DEFAULT_SL_PCT_PRESETS];
    }
    if (parsed[0] === parsed[1]) return [...DEFAULT_SL_PCT_PRESETS];
    return parsed[0] < parsed[1] ? parsed : [parsed[1], parsed[0]];
  }

  function formatPctVal(v) {
    return String(Math.round(v * 100) / 100);
  }

  function renderSlPctChips() {
    const [near, far] = normalizeSlPctPresets(prefs.slPctPresets);
    const items = [
      { pct: -far, label: `-${formatPctVal(far)}` },
      { pct: -near, label: `-${formatPctVal(near)}` },
      { pct: near, label: `+${formatPctVal(near)}` },
      { pct: far, label: `+${formatPctVal(far)}` },
    ];
    slPctBtns.forEach((btn, idx) => {
      const item = items[idx];
      if (!item) return;
      btn.dataset.slpct = String(item.pct);
      btn.textContent = item.label;
      btn.title =
        prefs.lang === "en"
          ? `Set stop to ${item.label}% · Key ${btn.dataset.skey} · Double-click to edit`
          : `设为 ${item.label}% 止损 · 快捷键 ${btn.dataset.skey} · 双击编辑`;
    });
    editSlPctBtn.title =
      prefs.lang === "en"
        ? "Edit stop-loss % presets (or double-click chip)"
        : "自定义止损百分比（也可双击数字）";
    saveSlPctBtn.title = prefs.lang === "en" ? "Save (Enter)" : "保存 (Enter)";
  }

  function openSlPctEditor(focusIdx = 0) {
    const [near, far] = normalizeSlPctPresets(prefs.slPctPresets);
    slPctInputs[0].value = formatPctVal(near);
    slPctInputs[1].value = formatPctVal(far);
    slPctChips.classList.add("hidden");
    slPctEditor.classList.remove("hidden");
    const target = slPctInputs[focusIdx === 1 ? 1 : 0];
    target.focus();
    target.select();
  }

  function closeSlPctEditor(commit, silentInvalid = false) {
    if (slPctEditor.classList.contains("hidden")) return;
    if (!commit) {
      slPctEditor.classList.add("hidden");
      slPctChips.classList.remove("hidden");
      return;
    }

    const v0 = Math.round(Math.abs(parseCleanNumber(slPctInputs[0].value)) * 100) / 100;
    const v1 = Math.round(Math.abs(parseCleanNumber(slPctInputs[1].value)) * 100) / 100;
    const bad0 = !Number.isFinite(v0) || v0 < 0.05 || v0 > 80;
    const bad1 = !Number.isFinite(v1) || v1 < 0.05 || v1 > 80;

    if (bad0 || bad1) {
      if (!silentInvalid) {
        showToast(
          prefs.lang === "en" ? "Enter values between 0.05 and 80" : "请输入 0.05–80 之间的百分比",
          true
        );
        const target = slPctInputs[bad0 ? 0 : 1];
        target.focus();
        target.select();
        return;
      }
      slPctEditor.classList.add("hidden");
      slPctChips.classList.remove("hidden");
      return;
    }

    if (v0 === v1) {
      if (!silentInvalid) {
        showToast(prefs.lang === "en" ? "Two percentages must differ" : "两个百分比不能相同", true);
        slPctInputs[1].focus();
        slPctInputs[1].select();
        return;
      }
      slPctEditor.classList.add("hidden");
      slPctChips.classList.remove("hidden");
      return;
    }

    const next = v0 < v1 ? [v0, v1] : [v1, v0];
    const prev = normalizeSlPctPresets(prefs.slPctPresets);
    const changed = next[0] !== prev[0] || next[1] !== prev[1];
    prefs.slPctPresets = next;
    persistPrefs();
    renderSlPctChips();
    refreshStopAids();
    slPctEditor.classList.add("hidden");
    slPctChips.classList.remove("hidden");
    if (changed) {
      showToast(
        prefs.lang === "en"
          ? `Stop presets saved: ±${formatPctVal(next[0])}% / ±${formatPctVal(next[1])}%`
          : `止损快捷按钮已保存：±${formatPctVal(next[0])}% / ±${formatPctVal(next[1])}%`
      );
    }
  }

  function applyStaticI18n() {
    renderSlPctChips();
    langBtn.textContent = t("langBtn");
    $("tabSingle").textContent = t("singleTab");
    $("tabSplit").textContent = t("splitTab");
    $("otypeLimit").textContent = t("limit");
    $("otypeMarket").textContent = t("market");
    $("entryLabel").textContent = t("entryLabel");
    entryInput.placeholder = t("entryPlaceholder");
    $("useLiveEntry").textContent = t("liveChip");
    stopInput.placeholder = t("stopPlaceholder");
    tpLabel.textContent = t("tpLabel");
    tpOptTag.textContent = t("tpOptTag");
    tpInput.placeholder = t("tpPlaceholder");
    clearTpBtn.title = t("tpClearTitle");
    clearTpBtn.setAttribute("aria-label", t("tpClearTitle"));
    tpRBtns.forEach((btn) => {
      const r = btn.dataset.tpr;
      btn.title =
        prefs.lang === "en"
          ? `Fill ${r}R net-of-fee TP (click again to clear)`
          : `按净盈亏比 ${r}R 填入止盈（再点清除）`;
    });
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
      runtime.stopSource = null;
      runtime.tpSource = null;
      runtime.klRetryAt = 0;
      entryInput.value = runtime.livePrice > 0 ? String(runtime.livePrice) : "";
      stopInput.value = "";
      tpInput.value = "";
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
      loadKlines();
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
    geoR3Txt.textContent = plan.takeProfit?.valid
      ? `TP ${plan.takeProfit.netRR}R ${formatCompactPrice(plan.takeProfit.tpPrice)}`
      : `3R ${formatCompactPrice(plan.r3Price)}`;
  }

  function updateTakeProfitUi(plan) {
    const hasRaw = tpInput.value.trim().length > 0;
    clearTpBtn.classList.toggle("hidden", !hasRaw);
    tpRBtns.forEach((btn) => {
      btn.classList.toggle("src-active", hasRaw && runtime.tpSource === `r:${btn.dataset.tpr}`);
    });

    const tp = plan && plan.valid ? plan.takeProfit : null;
    if (!hasRaw || !tp) {
      tpMetaTag.className = "input-unit mono";
      tpMetaTag.textContent = "";
      tpHint.classList.add("hidden");
      tpHint.classList.remove("danger");
      return;
    }

    if (!tp.valid) {
      tpMetaTag.className = "input-unit mono short-dist";
      tpMetaTag.textContent = t("tpWrongSide");
      tpHint.textContent = `⚠ ${t("tpWrongSideHint")}`;
      tpHint.classList.add("danger");
      tpHint.classList.remove("hidden");
      return;
    }

    const isLong = plan.side === "LONG";
    const colorCls =
      tp.netProfitUsdt <= 0 ? "short-dist" : tp.netRR >= 1.5 ? "long-dist" : "warn-dist";
    tpMetaTag.className = `input-unit mono ${colorCls}`;
    tpMetaTag.textContent = `${isLong ? "+" : "-"}${tp.tpDistPct}% · ${tp.netRR}R`;

    if (tp.netProfitUsdt <= 0) {
      tpHint.textContent = `⚠ ${t("tpFeeExceedHint")}`;
      tpHint.classList.remove("danger");
      tpHint.classList.remove("hidden");
    } else {
      tpHint.classList.add("hidden");
      tpHint.classList.remove("danger");
    }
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
    const hasTp = Boolean(plan.takeProfit?.valid);
    lockBtn.textContent =
      prefs.lang === "en"
        ? `⚡ Lock & Sync · ${amtLabel} + ${hasTp ? "TP/SL" : "SL"}`
        : `⚡ 锁定联动 · ${amtLabel} + ${hasTp ? "止盈/止损" : "止损"}`;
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

    const tpPrice = plan.takeProfit?.valid ? plan.takeProfit.tpPrice : 0;
    const sig = `${prefs.orderType}|${plan.entryPrice}|${plan.qty}|${plan.notionalUsdt}|${plan.stopPrice}|${tpPrice}|${runtime.binanceUnit}`;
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
          takeProfitPrice: tpPrice,
          switchTab: Boolean(switchTab),
          locked: true,
          isInitial: Boolean(isInitial),
          ensureSl: Boolean(isInitial),
          ensureTp: Boolean(isInitial && tpPrice > 0),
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

  // --- Stop Aids: Klines / ATR / Structure / Slider Ticks / Warnings ---
  const klKey = () => `${runtime.symbol}|${prefs.atrTf}`;
  const getAtr = () => (runtime.kl.key === klKey() ? runtime.kl.atr : 0);
  const getBars = () => (runtime.kl.key === klKey() ? runtime.kl.bars : []);
  const klFresh = () =>
    runtime.kl.key === klKey() && runtime.kl.atr > 0 && Date.now() - runtime.kl.ts < (KL_TTL[prefs.atrTf] || 120000);

  function loadKlines(force = false) {
    const key = klKey();
    if (!force && klFresh()) return Promise.resolve(true);
    if (runtime.klLoading && runtime.klLoading.key === key) return runtime.klLoading.promise;
    const [sym, tf] = key.split("|");
    const promise = (async () => {
      try {
        const resp = await fetch(
          `https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(sym)}&interval=${tf}&limit=150`
        );
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const raw = await resp.json();
        const bars = (Array.isArray(raw) ? raw : [])
          .map((r) => ({ h: Number(r[2]), l: Number(r[3]), c: Number(r[4]) }))
          .filter((b) => b.h > 0 && b.l > 0 && b.c > 0);
        const atr = window.RCockpitEngine.computeAtr(bars.slice(0, -1), 14);
        if (!(atr > 0)) throw new Error("ATR unavailable");
        runtime.kl = { key, ts: Date.now(), bars, atr };
        runtime.klRetryAt = 0;
        return true;
      } catch (_) {
        runtime.klRetryAt = Date.now() + 15000;
        return false;
      } finally {
        if (runtime.klLoading && runtime.klLoading.key === key) runtime.klLoading = null;
        refreshStopAids();
      }
    })();
    runtime.klLoading = { key, promise };
    return promise;
  }

  function currentBase() {
    return prefs.mode === "split"
      ? parseCleanNumber(legInputs[0].value) || runtime.livePrice
      : parseCleanNumber(entryInput.value) || runtime.livePrice;
  }

  function currentPriceStep(base) {
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    return rules.priceStep || window.RCockpitEngine.inferPriceStep(base);
  }

  function currentSide() {
    const plan = prefs.mode === "split" ? runtime.latestSplitPlan : runtime.latestSinglePlan;
    return plan && plan.valid ? plan.side : runtime.lastSideBias || "LONG";
  }

  function priceAtDist(base, distAbs, side, step) {
    const raw = side === "SHORT" ? base + distAbs : base - distAbs;
    return Math.max(step, window.RCockpitEngine.roundToStep(raw, step));
  }

  /** All quick-stop candidates for one side, keyed by source id. */
  function getStopCandidates(side) {
    const base = currentBase();
    if (!(base > 0)) return { base: 0, list: [] };
    const step = currentPriceStep(base);
    const [near, far] = normalizeSlPctPresets(prefs.slPctPresets);
    const sign = side === "SHORT" ? 1 : -1;
    const list = [];
    for (const pct of [near, far]) {
      const signed = sign * pct;
      list.push({
        source: `pct:${signed}`,
        kind: "pct",
        price: Math.max(step, window.RCockpitEngine.roundToStep(base * (1 + signed / 100), step)),
      });
    }
    const atr = getAtr();
    if (atr > 0) {
      for (const mult of [1, 2]) {
        list.push({ source: `atr:${mult}`, kind: "atr", price: priceAtDist(base, atr * mult, side, step) });
      }
      const st = window.RCockpitEngine.findStructureStop({
        bars: getBars(),
        entry: base,
        side,
        atr,
        priceStep: step,
      });
      if (st) list.push({ source: "struct", kind: "struct", price: st.stop, meta: st });
    }
    list.forEach((c) => {
      c.distPct = (Math.abs(base - c.price) / base) * 100;
    });
    return { base, step, atr, list };
  }

  function niceCeil(v) {
    if (v <= 10) return Math.ceil(v);
    if (v <= 20) return Math.ceil(v / 2) * 2;
    return Math.ceil(v / 5) * 5;
  }

  function flashChip(el) {
    if (!el) return;
    el.classList.remove("key-flash");
    void el.offsetWidth;
    el.classList.add("key-flash");
    setTimeout(() => el.classList.remove("key-flash"), 340);
  }

  function applyStopPrice(price, source) {
    if (!(price > 0)) return;
    stopInput.value = String(price);
    runtime.stopSource = source || null;
    recalculate();
  }

  function chipForSource(source) {
    if (!source) return null;
    if (source === "struct") return structStopBtn;
    if (source.startsWith("atr:")) return atrBtns[Number(source.slice(4)) - 1] || null;
    if (source.startsWith("pct:")) {
      const v = Number(source.slice(4));
      return slPctBtns.find((b) => Number(b.dataset.slpct) === v) || null;
    }
    return null;
  }

  /**
   * Quick stop by key: 1/2 = near/far %, 3 = swing structure, 4/5 = 1x/2x ATR.
   * Follows current side; `opposite` mirrors to the other side.
   */
  async function applyStopKey(key, opposite = false) {
    const base = currentBase();
    if (!(base > 0)) {
      showToast(
        prefs.lang === "en" ? "Enter an entry price or open Binance Futures" : "请先输入入场价或打开币安合约页",
        true
      );
      return;
    }
    let side = currentSide();
    if (opposite) side = side === "LONG" ? "SHORT" : "LONG";
    const sourceByKey = { 3: "struct", 4: "atr:1", 5: "atr:2" };
    let source;
    if (key === 1 || key === 2) {
      const pct = normalizeSlPctPresets(prefs.slPctPresets)[key - 1];
      source = `pct:${side === "SHORT" ? pct : -pct}`;
    } else {
      source = sourceByKey[key];
      if (!source) return;
      if (!klFresh()) {
        const ok = await loadKlines(true);
        if (!ok && !(getAtr() > 0)) {
          showToast(prefs.lang === "en" ? "Klines unavailable — check network" : "K 线加载失败，请检查网络后重试", true);
          return;
        }
      }
    }
    const cand = getStopCandidates(side).list.find((c) => c.source === source);
    if (!cand) {
      if (source === "struct") {
        showToast(
          prefs.lang === "en"
            ? `No valid swing ${side === "LONG" ? "low" : "high"} beyond entry on ${prefs.atrTf}`
            : `${prefs.atrTf} 内没有有效${side === "LONG" ? "前低" : "前高"}（距入场太近或已被跌破），可换周期`,
          true
        );
      }
      return;
    }
    applyStopPrice(cand.price, source);
    flashChip(chipForSource(source));
  }

  function updateStopHint(base, stop, atr) {
    if (!(base > 0) || !(stop > 0) || base === stop) {
      stopHint.classList.add("hidden");
      return;
    }
    const diff = Math.abs(base - stop);
    const fee = ((base + stop) / 2) * FEE_RATE;
    const feeShare = fee / (diff + fee);
    const atrMult = atr > 0 ? diff / atr : null;
    const en = prefs.lang === "en";
    const parts = [];
    let level = 0;

    if (feeShare >= FEE_SHARE_WARN) {
      const pctTxt = Math.round(feeShare * 100);
      level = Math.max(level, feeShare >= FEE_SHARE_DANGER ? 2 : 1);
      parts.push(
        en
          ? `Fees eat ${pctTxt}% of risk (keep stop ≥ ${MIN_HEALTHY_STOP_PCT}%)`
          : `费用吃掉 ${pctTxt}% 风险额（止损建议 ≥ ${MIN_HEALTHY_STOP_PCT}%）`
      );
    }
    if (atrMult !== null && atrMult < 0.5) {
      level = Math.max(level, atrMult < 0.3 ? 2 : 1);
      parts.push(
        en
          ? `only ${atrMult.toFixed(1)}×ATR(${prefs.atrTf}) — normal noise can hit it`
          : `仅 ${atrMult.toFixed(1)}×ATR(${prefs.atrTf})，正常波动就可能扫损`
      );
    }

    if (!parts.length) {
      stopHint.classList.add("hidden");
      return;
    }
    stopHint.textContent = `⚠ ${parts.join(" · ")}`;
    stopHint.classList.toggle("danger", level >= 2);
    stopHint.classList.remove("hidden");
  }

  function refreshStopAids() {
    const en = prefs.lang === "en";
    const side = currentSide();
    const { base, list } = getStopCandidates(side);
    const atr = getAtr();
    const atrPct = atr > 0 && base > 0 ? (atr / base) * 100 : 0;
    const loading = Boolean(runtime.klLoading);
    const stop = parseCleanNumber(stopInput.value);
    const curDist = base > 0 && stop > 0 && stop !== base ? (Math.abs(base - stop) / base) * 100 : 0;

    // Timeframe toggle
    tfBtns.forEach((b) => b.classList.toggle("active", b.dataset.tf === prefs.atrTf));

    // Structure chip
    const sign = side === "SHORT" ? "+" : "-";
    const structCand = list.find((c) => c.source === "struct");
    structStopBtn.textContent = side === "SHORT" ? (en ? "Swing H" : "前高") : en ? "Swing L" : "前低";
    structStopBtn.classList.toggle("pending", !structCand);
    if (structCand) {
      const m = structCand.meta;
      structStopBtn.title = en
        ? `Stop ${formatPrice(structCand.price)} (${sign}${structCand.distPct.toFixed(2)}%) · ${prefs.atrTf} swing ${formatPrice(m.level)} (${m.barsAgo} bars ago) + 0.1 ATR buffer · Key 3 (Shift = opposite)`
        : `止损 ${formatPrice(structCand.price)}（${sign}${structCand.distPct.toFixed(2)}%）· ${prefs.atrTf} ${side === "SHORT" ? "前高" : "前低"} ${formatPrice(m.level)}（${m.barsAgo} 根前）外放 0.1 ATR · 快捷键 3（Shift 反向）`;
    } else {
      structStopBtn.title = loading
        ? en ? "Loading klines…" : "K 线加载中…"
        : !(base > 0)
        ? en ? "Enter entry price or open Binance tab" : "先输入入场价或打开币安合约页"
        : atr > 0
        ? en ? "No valid swing beyond entry — try another timeframe" : "没有有效前低/前高，可换周期"
        : en ? "Klines unavailable — click to retry" : "K 线未加载，点击重试";
    }

    // ATR chips
    atrBtns.forEach((btn, idx) => {
      const cand = list.find((c) => c.source === `atr:${idx + 1}`);
      btn.classList.toggle("pending", !cand);
      btn.title = cand
        ? en
          ? `Stop ${formatPrice(cand.price)} (${sign}${cand.distPct.toFixed(2)}%) · ATR(14, ${prefs.atrTf}) = ${atrPct.toFixed(2)}% · Key ${idx + 4} (Shift = opposite)`
          : `止损 ${formatPrice(cand.price)}（${sign}${cand.distPct.toFixed(2)}%）· ATR(14, ${prefs.atrTf}) = ${atrPct.toFixed(2)}% · 快捷键 ${idx + 4}（Shift 反向）`
        : loading
        ? en ? "Loading klines…" : "K 线加载中…"
        : !(base > 0) && atr > 0
        ? en ? `ATR(14, ${prefs.atrTf}) ≈ ${formatPrice(Math.round(atr * 100) / 100)} · Enter entry price first` : `ATR(14, ${prefs.atrTf}) ≈ ${formatPrice(Math.round(atr * 100) / 100)} · 先输入入场价`
        : en ? "Klines unavailable — click to retry" : "K 线未加载，点击重试";
    });

    // Active source highlight
    const activeChip = chipForSource(runtime.stopSource);
    [...slPctBtns, structStopBtn, ...atrBtns].forEach((b) => b.classList.toggle("src-active", b === activeChip));

    // Adaptive slider range: always covers presets, 2×ATR, structure and the current stop
    const [, far] = normalizeSlPctPresets(prefs.slPctPresets);
    const wants = [8, far * 1.25, atrPct * 2.5, curDist * 1.1];
    if (structCand) wants.push(structCand.distPct * 1.15);
    const sMax = Math.min(80, niceCeil(Math.max(...wants)));
    if (!runtime.sliderDragging) {
      if (Number(slSlider.max) !== sMax) slSlider.max = String(sMax);
      if (Number(slSlider.min) !== SLIDER_MIN) slSlider.min = String(SLIDER_MIN);
      slMinTxt.textContent = `${SLIDER_MIN}%`;
      slMaxTxt.textContent = `${sMax}%`;
      if (curDist > 0) {
        slSlider.value = String(Math.max(SLIDER_MIN, Math.min(sMax, curDist)));
      }
    }

    // Slider ticks (presets, ATR, structure) with snap targets
    const rMin = Number(slSlider.min);
    const rMax = Number(slSlider.max);
    const span = rMax - rMin;
    const tol = span * 0.012;
    runtime.sliderTicks = list
      .filter((c) => c.distPct >= rMin && c.distPct <= rMax)
      .map((c) => ({ ...c, frac: (c.distPct - rMin) / span }));
    sliderTicksEl.innerHTML = runtime.sliderTicks
      .map((c) => {
        const hit = curDist > 0 && Math.abs(curDist - c.distPct) <= tol;
        return `<span class="sl-tick ${c.kind === "pct" ? "" : c.kind}${hit ? " hit" : ""}" style="left:${(c.frac * 100).toFixed(2)}%"></span>`;
      })
      .join("");

    // ATR multiple next to stop distance tag
    const splitPlan = runtime.latestSplitPlan;
    const refEntry =
      prefs.mode === "split" && splitPlan && splitPlan.valid ? splitPlan.avgEntryPrice : base;
    const oldMult = stopPctTag.querySelector(".atr-mult");
    if (oldMult) oldMult.remove();
    if (atr > 0 && curDist > 0 && refEntry > 0 && stopPctTag.textContent !== "--") {
      const multEl = document.createElement("span");
      multEl.className = "atr-mult";
      multEl.textContent = ` · ${(Math.abs(refEntry - stop) / atr).toFixed(1)} ATR`;
      stopPctTag.appendChild(multEl);
    }

    // Fee + noise warnings (single: entry; split: average entry)
    updateStopHint(refEntry, stop, atr);
  }

  // --- Recalculate Single & Split Plans ---
  function recalculate() {
    recalculateCore();
    refreshStopAids();
  }

  function recalculateCore() {
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const stopVal = parseCleanNumber(stopInput.value);
    const tpVal = parseCleanNumber(tpInput.value);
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
        takeProfitPrice: tpVal > 0 ? tpVal : 0,
        maxLossUsdt: riskVal,
        feeBufferRate: 0.0012,
        priceStep: rules.priceStep,
        qtyStep: rules.qtyStep,
        minQty: rules.minQty,
      });

      runtime.latestSinglePlan = plan;

      if (!plan.valid) {
        sidePill.className = "side-pill bias-hint";
        sidePill.innerHTML = `<span>${runtime.lastSideBias === "SHORT" ? t("short") : t("long")}</span><span class="side-flip">⇄</span>`;
        stopPctTag.className = "input-unit mono";
        stopPctTag.textContent = "--";
        sumLeft.textContent = stopVal > 0 ? plan.reason : t("enterSlPrompt");
        sumSub.textContent = t("feeSubDefault");
        outQty.textContent = "--";
        runtime.lastDisplayedQty = "";
        updateTakeProfitUi(null);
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

      const tpSub = plan.takeProfit?.valid
        ? ` · ${t("netProfitPrefix")} ${plan.takeProfit.netProfitUsdt >= 0 ? "+" : ""}${plan.takeProfit.netProfitUsdt} U`
        : "";
      sumLeft.textContent = `${t("notionalPrefix")} ${plan.notionalUsdt.toLocaleString("en-US")} U`;
      sumSub.textContent = `${t("realLossPrefix")} -${plan.actualRiskUsdt} U${tpSub}`;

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

      updateTakeProfitUi(plan);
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
      takeProfitPrice: tpVal > 0 ? tpVal : 0,
      maxLossUsdt: riskVal,
      feeBufferRate: 0.0012,
      priceStep: rules.priceStep,
      qtyStep: rules.qtyStep,
      minQty: rules.minQty,
    });

    runtime.latestSplitPlan = splitPlan;

    if (!splitPlan.valid) {
      splitSidePill.className = "side-pill bias-hint";
      splitSidePill.innerHTML = `<span>${runtime.lastSideBias === "SHORT" ? t("short") : t("long")}</span><span class="side-flip">⇄</span>`;
      stopPctTag.className = "input-unit mono";
      stopPctTag.textContent = "--";
      for (let i = 0; i < 3; i++) {
        legQtys[i].textContent = "--";
        legFillBtns[i].disabled = true;
      }
      splitSummary.innerHTML = `<span>${splitPlan.reason || t("splitFillPrompt")}</span><strong class="mono">--</strong>`;
      updateTakeProfitUi(null);
      updateRRuler(null);
      return;
    }

    runtime.lastSideBias = splitPlan.side;
    splitSidePill.className = `side-pill ${splitPlan.side === "LONG" ? "long" : "short"}`;
    splitSidePill.innerHTML = `<span>${splitPlan.side === "LONG" ? t("long") : t("short")}</span><span class="side-flip">⇄</span>`;
    stopPctTag.className = `input-unit mono ${splitPlan.side === "LONG" ? "long-dist" : "short-dist"}`;
    stopPctTag.textContent = `${t("avgWord")} ${splitPlan.side === "LONG" ? "-" : "+"}${splitPlan.avgStopDistPct}%`;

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

    const splitTpSub = splitPlan.takeProfit?.valid ? ` · ${splitPlan.takeProfit.netRR}R` : "";
    splitSummary.innerHTML = `
      <span>${t("avgWord")} <strong class="mono">${formatPrice(splitPlan.avgEntryPrice)}</strong> · ${t("totalLossWord")} <strong class="mono">${splitPlan.totalActualRiskUsdt} U</strong>${splitTpSub}</span>
      <strong class="mono">${splitPlan.totalQty} ${runtime.baseAsset}</strong>
    `;
    updateTakeProfitUi(splitPlan);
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
  attachNudge(stopInput, priceNudgeStep, () => {
    runtime.stopSource = null;
    recalculate();
  });
  attachNudge(tpInput, priceNudgeStep, () => {
    runtime.tpSource = null;
    recalculate();
  });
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
              <span>${t("slWord")} ${formatPrice(item.stopPrice)}${Number(item.tpPrice) > 0 ? ` · <span class="lg-tp">TP ${formatPrice(item.tpPrice)}</span>` : ""}</span>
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
    if (Number(entry.tpPrice) > 0) {
      item.tpPrice = Number(entry.tpPrice);
      if (Number.isFinite(Number(entry.netRR))) {
        item.netRR = Number(entry.netRR);
      }
    }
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

  // 1-Click Mirror Flip Long <-> Short (or toggle default bias before stop is entered)
  sidePill.onclick = () => {
    const entry = parseCleanNumber(entryInput.value) || runtime.livePrice;
    const stop = parseCleanNumber(stopInput.value);
    if (!(entry > 0) || !(stop > 0) || entry === stop) {
      runtime.lastSideBias = runtime.lastSideBias === "SHORT" ? "LONG" : "SHORT";
      recalculate();
      return;
    }
    const rules = runtime.exchangeRules[runtime.symbol] || {};
    const step = rules.priceStep || window.RCockpitEngine.inferPriceStep(entry);
    const diff = entry - stop; // >0 if LONG, <0 if SHORT
    const mirrored = Math.max(step, window.RCockpitEngine.roundToStep(entry + diff, step));
    stopInput.value = String(mirrored);
    if (runtime.stopSource && runtime.stopSource.startsWith("pct:")) {
      runtime.stopSource = `pct:${-Number(runtime.stopSource.slice(4))}`;
    } else {
      runtime.stopSource = null;
    }
    const tp = parseCleanNumber(tpInput.value);
    if (tp > 0) {
      const mirroredTp = Math.max(step, window.RCockpitEngine.roundToStep(entry + (entry - tp), step));
      tpInput.value = String(mirroredTp);
      if (!(runtime.tpSource && runtime.tpSource.startsWith("r:"))) {
        runtime.tpSource = null;
      }
    }
    recalculate();
    showToast(
      prefs.lang === "en"
        ? `Flipped to ${mirrored < entry ? "LONG" : "SHORT"} · SL ${mirrored}`
        : `已镜像翻转：${mirrored < entry ? "做多" : "做空"} · 止损 ${mirrored}`
    );
  };

  splitSidePill.onclick = () => {
    const base = parseCleanNumber(legInputs[0].value) || runtime.livePrice;
    const stop = parseCleanNumber(stopInput.value);
    if (!runtime.latestSplitPlan?.valid || !(base > 0) || !(stop > 0) || base === stop) {
      runtime.lastSideBias = runtime.lastSideBias === "SHORT" ? "LONG" : "SHORT";
      recalculate();
      return;
    }
    const step = currentPriceStep(base);
    for (let i = 0; i < prefs.splitLegCount; i++) {
      const p = parseCleanNumber(legInputs[i].value);
      if (p > 0) {
        legInputs[i].value = String(Math.max(step, window.RCockpitEngine.roundToStep(base + (base - p), step)));
      }
    }
    stopInput.value = String(Math.max(step, window.RCockpitEngine.roundToStep(base + (base - stop), step)));
    const tp = parseCleanNumber(tpInput.value);
    if (tp > 0) {
      tpInput.value = String(Math.max(step, window.RCockpitEngine.roundToStep(base + (base - tp), step)));
      if (!(runtime.tpSource && runtime.tpSource.startsWith("r:"))) {
        runtime.tpSource = null;
      }
    }
    runtime.splitFilledFlags = [false, false, false];
    runtime.stopSource = null;
    recalculate();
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

  slPctBtns.forEach((btn) => {
    btn.onclick = () => {
      const base = currentBase();
      if (!(base > 0)) return;
      const pct = Number(btn.dataset.slpct) / 100;
      const step = currentPriceStep(base);
      const nextStop = window.RCockpitEngine.roundToStep(base * (1 + pct), step);
      applyStopPrice(Math.max(step, nextStop), `pct:${btn.dataset.slpct}`);
    };
    btn.ondblclick = (e) => {
      e.preventDefault();
      openSlPctEditor(Number(btn.dataset.slslot));
    };
  });

  editSlPctBtn.onclick = () => openSlPctEditor(0);

  saveSlPctBtn.onmousedown = (e) => e.preventDefault();
  saveSlPctBtn.onclick = () => closeSlPctEditor(true, false);

  slPctInputs.forEach((inp) => {
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        closeSlPctEditor(true, false);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeSlPctEditor(false);
      }
    });
  });

  slPctEditor.addEventListener("focusout", () => {
    setTimeout(() => {
      if (!slPctEditor.classList.contains("hidden") && !slPctEditor.contains(document.activeElement)) {
        closeSlPctEditor(true, true);
      }
    }, 0);
  });

  // Structure / ATR quick stops (Shift-click = opposite side)
  structStopBtn.onclick = (e) => applyStopKey(3, e.shiftKey);
  atrBtns.forEach((btn, idx) => {
    btn.onclick = (e) => applyStopKey(idx + 4, e.shiftKey);
  });

  tfBtns.forEach((btn) => {
    btn.onclick = () => {
      if (prefs.atrTf === btn.dataset.tf) return;
      prefs.atrTf = btn.dataset.tf;
      persistPrefs();
      runtime.klRetryAt = 0;
      refreshStopAids();
      loadKlines();
    };
  });

  // Silky Stop-Distance Drag Scrubber (magnetic snap to preset / ATR / structure ticks)
  slSlider.addEventListener("pointerdown", () => {
    runtime.sliderDragging = true;
  });
  const endSliderDrag = () => {
    if (!runtime.sliderDragging) return;
    runtime.sliderDragging = false;
    refreshStopAids();
  };
  slSlider.addEventListener("change", endSliderDrag);
  window.addEventListener("pointerup", endSliderDrag);
  window.addEventListener("pointercancel", endSliderDrag);

  slSlider.addEventListener("input", () => {
    const base = currentBase();
    if (!(base > 0)) return;
    const v = Number(slSlider.value);
    const span = Number(slSlider.max) - Number(slSlider.min);
    let snap = null;
    for (const tk of runtime.sliderTicks) {
      const d = Math.abs(tk.distPct - v);
      if (d <= span * 0.012 && (!snap || d < Math.abs(snap.distPct - v))) snap = tk;
    }
    if (snap) {
      applyStopPrice(snap.price, snap.source);
      return;
    }
    const step = currentPriceStep(base);
    applyStopPrice(priceAtDist(base, base * (v / 100), runtime.lastSideBias, step), null);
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

  stopInput.oninput = () => {
    runtime.stopSource = null;
    recalculate();
  };

  tpInput.oninput = () => {
    runtime.tpSource = null;
    recalculate();
  };

  clearTpBtn.onclick = () => {
    tpInput.value = "";
    runtime.tpSource = null;
    recalculate();
  };

  tpRBtns.forEach((btn) => {
    btn.onclick = () => {
      const multStr = btn.dataset.tpr;
      const src = `r:${multStr}`;
      if (runtime.tpSource === src && tpInput.value.trim() !== "") {
        tpInput.value = "";
        runtime.tpSource = null;
        recalculate();
        return;
      }
      const plan = prefs.mode === "split" ? runtime.latestSplitPlan : runtime.latestSinglePlan;
      if (!plan || !plan.valid) {
        showToast(t("tpNeedStopToast"), true);
        return;
      }
      const entryRef =
        prefs.mode === "split" ? plan.avgEntryPrice : parseCleanNumber(entryInput.value) || plan.entryPrice;
      const stopRef = parseCleanNumber(stopInput.value) || plan.stopPrice;
      const tpPrice = window.RCockpitEngine.computeRPrice(
        entryRef,
        stopRef,
        plan.side,
        Number(multStr),
        FEE_RATE,
        plan.priceStep
      );
      if (!(tpPrice > 0)) return;
      tpInput.value = String(tpPrice);
      runtime.tpSource = src;
      recalculate();
      flashChip(btn);
    };
  });

  function handleMissingTpSlInputs(resp, stopPrice, tpPrice) {
    const missingSl = !resp.hasSlInput;
    const missingTp = tpPrice > 0 && !resp.hasTpInput;
    const en = prefs.lang === "en";
    if (missingSl && missingTp) {
      navigator.clipboard?.writeText(`TP ${tpPrice} / SL ${stopPrice}`).catch(() => {});
      return {
        missing: true,
        suffix: en ? " (TP & SL inputs missing — copied)" : "（未检测到止盈/止损框，已复制 TP/SL）",
      };
    }
    if (missingTp) {
      navigator.clipboard?.writeText(String(tpPrice)).catch(() => {});
      return {
        missing: true,
        suffix: en ? " (TP input missing — copied)" : "（未检测到止盈框，止盈价已复制）",
      };
    }
    if (missingSl) {
      navigator.clipboard?.writeText(String(stopPrice)).catch(() => {});
      return {
        missing: true,
        suffix: en ? " (SL copied)" : "（未检测到止损框，止损价已复制）",
      };
    }
    return { missing: false, suffix: "" };
  }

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

    const tpPrice = plan.takeProfit?.valid ? plan.takeProfit.tpPrice : 0;
    const fb = handleMissingTpSlInputs(resp, plan.stopPrice, tpPrice);
    showToast(
      prefs.lang === "en"
        ? `🔒 Locked & live syncing with Binance${fb.suffix}`
        : `🔒 已锁定联动币安 · 现价/参数变动自动同步${fb.suffix}`,
      fb.missing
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
      if (e.target === stopInput || e.target === tpInput || e.target === riskInput || e.target === entryInput) {
        e.preventDefault();
        toggleLockSync();
      }
      return;
    }
    const isTyping = e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA");
    if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const digit = /^(?:Digit|Numpad)([1-5])$/.exec(e.code || "");
      if (digit) {
        e.preventDefault();
        applyStopKey(Number(digit[1]), e.shiftKey);
        return;
      }
    }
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

      const tpPrice = splitPlan.takeProfit?.valid ? splitPlan.takeProfit.tpPrice : 0;
      const resp = await sendToTab(runtime.activeTabId, {
        type: "RC_SYNC",
        payload: {
          orderType: "limit",
          entryPrice: leg.entryPrice,
          qty: leg.qty,
          notionalUsdt: leg.notionalUsdt,
          stopPrice: splitPlan.stopPrice,
          takeProfitPrice: tpPrice,
          switchTab: true,
          locked: false,
          isInitial: true,
          ensureSl: true,
          ensureTp: Boolean(tpPrice > 0),
          flash: true,
        },
      });

      if (resp && resp.ok) {
        runtime.splitFilledFlags[idx] = true;
        recalculate();
        const tpLabel = tpPrice > 0 ? ` · TP ${tpPrice}` : "";
        const fb = handleMissingTpSlInputs(resp, splitPlan.stopPrice, tpPrice);
        showToast(
          prefs.lang === "en"
            ? `✅ Leg ${idx + 1} filled: ${leg.entryPrice} · ${leg.qty} ${runtime.baseAsset} · SL ${splitPlan.stopPrice}${tpLabel}${fb.suffix}`
            : `✅ 第 ${idx + 1} 档已填入：限价 ${leg.entryPrice} · ${leg.qty} ${runtime.baseAsset} · SL ${splitPlan.stopPrice}${tpLabel}${fb.suffix}`,
          fb.missing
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
        tpPrice: sp.takeProfit?.valid ? sp.takeProfit.tpPrice : undefined,
        netRR: sp.takeProfit?.valid ? sp.takeProfit.netRR : undefined,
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
      tpPrice: p.takeProfit?.valid ? p.takeProfit.tpPrice : undefined,
      netRR: p.takeProfit?.valid ? p.takeProfit.netRR : undefined,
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
      ...rows.map((r) => {
        const tpMd =
          Number(r.tpPrice) > 0 ? ` | TP ${r.tpPrice}${r.netRR !== undefined ? ` (${r.netRR}R)` : ""}` : "";
        return `- ${r.timeStr} | ${r.symbol} ${r.side} | ${r.qty} ${r.baseAsset} @ ${r.entryPrice} | SL ${r.stopPrice}${tpMd} | -${Math.round(r.riskUsdt)} U`;
      }),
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
              tpPrice: plan.takeProfit?.valid ? plan.takeProfit.tpPrice : undefined,
              netRR: plan.takeProfit?.valid ? plan.takeProfit.netRR : undefined,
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
    prefs.slPctPresets = normalizeSlPctPresets(prefs.slPctPresets);
    if (!KL_TTL[prefs.atrTf]) prefs.atrTf = "1h";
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
    loadKlines();

    setInterval(() => {
      if (!runtime.connected && HAS_CHROME_EXT) {
        refreshActiveTab();
      } else {
        updateHeader();
      }
      if (!klFresh() && !runtime.klLoading && Date.now() >= runtime.klRetryAt) {
        loadKlines();
      }
    }, 2000);
  }

  init();
})();
