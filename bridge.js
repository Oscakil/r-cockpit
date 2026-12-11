/**
 * R-Cockpit v3.0 Binance Futures Bridge (Zero-UI Content Script)
 * - Reads live symbol, mark/last price, unit mode (COIN/USDT), margin mode (cross/isolated)
 * - Performs focus-free silent React input injection for real-time lock sync
 * - Detects order submission (submit click + qty clear / confirm modal / success toast) for auto-unlock
 */
(function () {
  "use strict";

  if (window.__AGY_RCOCKPIT_BRIDGE_V3__) return;
  window.__AGY_RCOCKPIT_BRIDGE_V3__ = true;

  const bridgeState = {
    locked: false,
    pausedAfterClick: false,
    lastSymbol: "",
    lastFilledQty: "",
    lastFilledStop: "",
    lastFilledTp: "",
    lastSnapshotHash: "",
    highlightedBoxes: new Map(), // Element -> prevOutline
    pendingSubmitTimer: null,
    lastTypedEl: null,
    lastTypedAt: 0,
  };

  // Track real keyboard edits inside Binance inputs so live sync never fights manual typing,
  // while still working seamlessly even when Binance auto-focuses an input.
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.target && e.target.tagName === "INPUT") {
        bridgeState.lastTypedEl = e.target;
        bridgeState.lastTypedAt = Date.now();
      }
    },
    true
  );

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function parseCleanNumber(str) {
    if (!str) return 0;
    const cleaned = String(str).replace(/,/g, "").trim();
    const m = cleaned.match(/^-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : 0;
  }

  function normalizeNumStr(str) {
    return String(str || "").replace(/,/g, "").trim();
  }

  function isDomVisible(el) {
    return Boolean(el && (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0));
  }

  function detectSymbol() {
    const m = location.pathname.match(/\/(?:futures|delivery)\/([A-Z0-9_]+)/i);
    if (m && m[1]) return m[1].toUpperCase();
    const titleMatch = document.title.match(/\|\s*([A-Z0-9]{4,18})\s/);
    return titleMatch ? titleMatch[1].toUpperCase() : "BTCUSDT";
  }

  function inferBaseAsset(sym) {
    for (const quote of ["USDT", "USDC", "FDUSD", "BUSD", "USD"]) {
      if (sym.endsWith(quote) && sym.length > quote.length) {
        return sym.slice(0, -quote.length);
      }
    }
    return sym;
  }

  function detectLivePrice() {
    const firstSeg = (document.title || "").split("|")[0];
    const pTitle = parseCleanNumber(firstSeg);
    if (pTitle > 0) return pTitle;
    const priceEl = document.querySelector(".showPrice, .contractPrice");
    if (priceEl) {
      const pd = parseCleanNumber(priceEl.textContent);
      if (pd > 0) return pd;
    }
    return 0;
  }

  function findOrderPanelRoot() {
    const unitEl = document.querySelector('input[id^="unitAmount"]');
    if (!unitEl) return document;
    let cur = unitEl.parentElement;
    for (let i = 0; i < 9 && cur; i++) {
      if (
        cur.querySelectorAll("input").length >= 2 &&
        /买入|卖出|買入|賣出|Buy|Sell|Long|Short|登录|注册/i.test(cur.textContent || "")
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return document;
  }

  function detectUnit(panelRoot) {
    const qtyInput = panelRoot.querySelector('input[id^="unitAmount"]') || document.querySelector('input[id^="unitAmount"]');
    if (!qtyInput) return "COIN";
    const box = qtyInput.closest(".bn-textField") || qtyInput.parentElement?.parentElement;
    const suffixText = (box ? box.textContent : "").replace(/\s+/g, " ").trim().toUpperCase();
    return /\b(USDT|USDC|FDUSD|BNFCR)\b/.test(suffixText) ? "USDT" : "COIN";
  }

  function detectMarginMode() {
    const buttons = Array.from(document.querySelectorAll("button"));
    for (const el of buttons) {
      if (el.children.length > 1 || !isDomVisible(el)) continue;
      const t = (el.textContent || "").trim();
      if (/^(全仓|全倉|Cross)$/i.test(t)) return "cross";
      if (/^(逐仓|逐倉|Isolated)$/i.test(t)) return "isolated";
    }
    return "unknown";
  }

  function colorLuminance(rgbStr) {
    const m = String(rgbStr || "").match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    return m ? Number(m[1]) + Number(m[2]) + Number(m[3]) : 0;
  }

  function detectBinanceOrderType() {
    const limitTab = document.querySelector('[data-testid="limit"]');
    const marketTab = document.querySelector('[data-testid="market"]');
    if (limitTab && marketTab) {
      const lLum = colorLuminance(getComputedStyle(limitTab).color);
      const mLum = colorLuminance(getComputedStyle(marketTab).color);
      if (lLum > mLum + 30) return "limit";
      if (mLum > lLum + 30) return "market";
    }
    const limEl = document.querySelector('input[id^="limitPrice"]');
    const qtyEl = document.querySelector('input[id^="unitAmount"]');
    if (isDomVisible(limEl)) return "limit";
    if (isDomVisible(qtyEl)) return "market";
    return "unknown";
  }

  function getSnapshot() {
    const symbol = detectSymbol();
    const panelRoot = findOrderPanelRoot();
    const qtyEl = document.querySelector('input[id^="unitAmount"]');
    const limEl = document.querySelector('input[id^="limitPrice"]');
    const bnLimitPrice = limEl && isDomVisible(limEl) ? parseCleanNumber(limEl.value) : 0;
    return {
      connected: true,
      symbol,
      baseAsset: inferBaseAsset(symbol),
      livePrice: detectLivePrice(),
      binanceUnit: detectUnit(panelRoot),
      marginMode: detectMarginMode(),
      binanceOrderType: detectBinanceOrderType(),
      binanceLimitPrice: bnLimitPrice,
      qtyValue: qtyEl ? normalizeNumStr(qtyEl.value) : "",
      hasOrderForm: Boolean(qtyEl),
      locked: bridgeState.locked,
      ts: Date.now(),
    };
  }

  function pushBridgeEvent(payload) {
    try {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: "RC_BRIDGE_EVENT", ...payload }).catch(() => {});
      }
    } catch (_) {}
  }

  // --- Visual Lock Highlighting ---
  function markBoxSynced(inputEl, isLocked) {
    if (!inputEl) return;
    const box = inputEl.closest(".bn-textField") || inputEl;
    if (!isLocked) return;
    if (!bridgeState.highlightedBoxes.has(box)) {
      bridgeState.highlightedBoxes.set(box, box.style.outline || "");
    }
    box.style.outline = "1.5px solid rgba(14, 203, 129, 0.8)";
    box.style.outlineOffset = "-1px";
  }

  function clearBoxHighlight(inputEl) {
    if (!inputEl) return;
    const box = inputEl.closest(".bn-textField") || inputEl;
    if (!bridgeState.highlightedBoxes.has(box)) return;
    try {
      box.style.outline = bridgeState.highlightedBoxes.get(box);
      box.style.outlineOffset = "";
    } catch (_) {}
    bridgeState.highlightedBoxes.delete(box);
  }

  function clearAllHighlights() {
    for (const [box, prev] of bridgeState.highlightedBoxes.entries()) {
      try {
        box.style.outline = prev;
        box.style.outlineOffset = "";
      } catch (_) {}
    }
    bridgeState.highlightedBoxes.clear();
  }

  function flashBoxOnce(inputEl) {
    if (!inputEl) return;
    const box = inputEl.closest(".bn-textField") || inputEl;
    const prev = box.style.outline || "";
    box.style.outline = "1.5px solid #FCD535";
    setTimeout(() => {
      if (!bridgeState.locked) {
        box.style.outline = prev;
      }
    }, 900);
  }

  // --- Focus-Free Silent React Input Setter ---
  function setReactInputSilent(inputEl, rawValue, opts = {}) {
    if (!inputEl) return { ok: false, changed: false };
    const strVal = String(rawValue);
    const curNorm = normalizeNumStr(inputEl.value);

    // Avoid fighting the user only if they physically typed in this exact Binance input in the last 2.5s
    if (
      !opts.forceWhenFocused &&
      bridgeState.lastTypedEl === inputEl &&
      Date.now() - bridgeState.lastTypedAt < 2500
    ) {
      return { ok: true, changed: false, skippedTyping: true };
    }

    if (curNorm === strVal) {
      if (opts.locked) markBoxSynced(inputEl, true);
      return { ok: true, changed: false };
    }

    const lastValue = inputEl.value;
    const proto = Object.getPrototypeOf(inputEl);
    const propDesc =
      Object.getOwnPropertyDescriptor(proto, "value") ||
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");

    if (propDesc && propDesc.set) {
      propDesc.set.call(inputEl, strVal);
    } else {
      inputEl.value = strVal;
    }

    // Reset React 16/17/18 internal _valueTracker so synthetic onChange ALWAYS fires without focus()
    const tracker = inputEl._valueTracker;
    if (tracker && typeof tracker.setValue === "function") {
      tracker.setValue(lastValue);
    }

    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));

    if (opts.locked) {
      markBoxSynced(inputEl, true);
    } else if (opts.flash) {
      flashBoxOnce(inputEl);
    }
    return { ok: true, changed: true };
  }

  const NON_TEXT_INPUT_TYPES = new Set([
    "checkbox",
    "radio",
    "hidden",
    "range",
    "button",
    "submit",
    "reset",
    "file",
    "color",
    "image",
  ]);
  const CORE_ORDER_INPUT_ID_RE = /^limitPrice|^unitAmount|^stopPrice/i;
  const TPSL_COMBO_RE = /止盈\s*\/\s*止[损損]|止[损損]\s*\/\s*止盈|tp\s*\/\s*sl|sl\s*\/\s*tp/gi;
  const TP_LABEL_RE = /止盈|take[\s_-]*profit|stop[\s_-]*profit|(?:^|[^a-z])tp[\s_-]*price|(?:^|[^a-z])tp(?:$|[^a-z])/i;
  const SL_LABEL_RE = /止损|止損|stop[\s_-]*loss|(?:^|[^a-z])sl[\s_-]*price|(?:^|[^a-z])sl(?:$|[^a-z])/i;

  function buildExcludeSet(excludeEls) {
    const set = new Set();
    if (!excludeEls) return set;
    for (const el of excludeEls) {
      if (el) set.add(el);
    }
    return set;
  }

  function isEditableTextInput(el) {
    if (!el || el.tagName !== "INPUT" || el.disabled || el.readOnly) return false;
    const t = (el.getAttribute("type") || "text").toLowerCase();
    if (NON_TEXT_INPUT_TYPES.has(t)) return false;
    return t === "text" || t === "number" || el.classList.contains("bn-textField-input");
  }

  function cleanTpSlText(str) {
    return String(str || "").replace(TPSL_COMBO_RE, " ");
  }

  function matchesExclusive(str, selfRe, otherRe) {
    const cleaned = cleanTpSlText(str);
    return selfRe.test(cleaned) && !otherRe.test(cleaned);
  }

  function getAssociatedLabelText(inp, root) {
    const parts = [];
    if (inp.id) {
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(inp.id) : inp.id.replace(/["\\]/g, "\\$&");
      const lbl = root.querySelector(`label[for="${escaped}"]`) || document.querySelector(`label[for="${escaped}"]`);
      if (lbl) parts.push(lbl.textContent || "");
    }
    const labelledBy = inp.getAttribute("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.trim().split(/\s+/)) {
        const el = document.getElementById(id);
        if (el) parts.push(el.textContent || "");
      }
    }
    return parts.join(" ");
  }

  function findFieldInput(panelRoot, directSelector, selfRe, otherRe, excludeEls) {
    const root = panelRoot || document;
    const excluded = buildExcludeSet(excludeEls);
    const isCandidate = (inp) =>
      Boolean(inp) &&
      !excluded.has(inp) &&
      !CORE_ORDER_INPUT_ID_RE.test(inp.id || "") &&
      isEditableTextInput(inp) &&
      isDomVisible(inp);

    for (const inp of root.querySelectorAll(directSelector)) {
      if (!isCandidate(inp)) continue;
      const idName = cleanTpSlText(`${inp.id || ""} ${inp.name || ""}`);
      if (!otherRe.test(idName)) return inp;
    }

    const allInputs = Array.from(root.querySelectorAll("input")).filter(isCandidate);

    for (const inp of allInputs) {
      const ownMeta = [
        inp.id,
        inp.name,
        inp.placeholder,
        inp.getAttribute("aria-label"),
        inp.getAttribute("data-testid"),
        getAssociatedLabelText(inp, root),
      ].join(" ");
      if (matchesExclusive(ownMeta, selfRe, otherRe)) return inp;
    }

    // Walk up only while the container wraps this single visible editable input so sibling TP/SL never bleed together
    for (const inp of allInputs) {
      let cur = inp.closest(".bn-textField") || inp.parentElement;
      for (let depth = 0; depth < 3 && cur && cur !== root && cur !== document.body && cur !== document.documentElement; depth++) {
        const visibleInputs = Array.from(cur.querySelectorAll("input")).filter(
          (el) => isEditableTextInput(el) && isDomVisible(el)
        );
        if (visibleInputs.length !== 1 || visibleInputs[0] !== inp) break;
        if (matchesExclusive(cur.textContent || "", selfRe, otherRe)) return inp;
        cur = cur.parentElement;
      }
    }

    return null;
  }

  async function ensureTpSlChecked(panelRoot) {
    const existingSl = findSlInput(panelRoot);
    const existingTp = findTpInput(panelRoot, [existingSl]);
    if (isDomVisible(existingSl) || isDomVisible(existingTp)) return true;

    const candidates = Array.from(
      panelRoot.querySelectorAll('label, [role="checkbox"], .bn-checkbox, span, div')
    ).filter((el) => /^(止盈\/止损|止盈\/止損|TP\/SL)$/i.test((el.textContent || "").trim()));

    for (const el of candidates) {
      const chk =
        el.closest('[role="checkbox"], label, .bn-checkbox') ||
        el.parentElement?.querySelector('[role="checkbox"], input[type="checkbox"]') ||
        el;
      const isChecked =
        chk.getAttribute("aria-checked") === "true" ||
        chk.classList.contains("checked") ||
        chk.querySelector('input[type="checkbox"]:checked, [aria-checked="true"]');
      if (!isChecked) {
        chk.click();
        await sleep(150);
      }
      return true;
    }
    return false;
  }

  function findSlInput(panelRoot, excludeEls) {
    return findFieldInput(
      panelRoot,
      'input[id^="stopLoss"], input[id*="stopLoss" i], input[name*="stopLoss" i], input[id*="slPrice" i], input[name*="slPrice" i], input[data-rcockpit="sl"]',
      SL_LABEL_RE,
      TP_LABEL_RE,
      excludeEls
    );
  }

  function findTpInput(panelRoot, excludeEls) {
    return findFieldInput(
      panelRoot,
      'input[id^="takeProfit"], input[id*="takeProfit" i], input[name*="takeProfit" i], input[id*="stopProfit" i], input[name*="stopProfit" i], input[id*="tpPrice" i], input[name*="tpPrice" i], input[data-rcockpit="tp"]',
      TP_LABEL_RE,
      SL_LABEL_RE,
      excludeEls
    );
  }

  async function handleSyncCommand(cmd) {
    // cmd: { orderType, entryPrice, qty, notionalUsdt, stopPrice, takeProfitPrice, ensureSl, ensureTp, switchTab, locked, isInitial, flash }
    if (bridgeState.pausedAfterClick && !cmd.isInitial) {
      return { ok: false, skipped: "paused_after_click" };
    }

    const tpNum = Number(cmd.takeProfitPrice);
    const hasTpTarget = Number.isFinite(tpNum) && tpNum > 0;

    if (typeof cmd.locked === "boolean") {
      bridgeState.locked = cmd.locked;
      if (cmd.isInitial) {
        bridgeState.pausedAfterClick = false;
        clearTimeout(bridgeState.pendingSubmitTimer);
      }
      if (!cmd.locked) {
        clearAllHighlights();
        bridgeState.lastFilledQty = "";
        bridgeState.lastFilledStop = "";
        bridgeState.lastFilledTp = "";
        // Only return early if this was a pure unlock command with no fields to fill
        if (!cmd.qty && !cmd.entryPrice && !cmd.stopPrice && !hasTpTarget) {
          return { ok: true, unlocked: true };
        }
      }
    }

    if (cmd.switchTab && (cmd.orderType === "limit" || cmd.orderType === "market")) {
      const targetTab = document.querySelector(`[data-testid="${cmd.orderType}"]`);
      if (targetTab) {
        const curType = detectBinanceOrderType();
        if (curType !== cmd.orderType) {
          targetTab.click();
          await sleep(75);
        }
      }
    }

    const panelRoot = findOrderPanelRoot();
    const unitMode = detectUnit(panelRoot);
    const filled = [];
    let tpCleared = false;
    const setOpts = { locked: bridgeState.locked, flash: Boolean(cmd.flash), forceWhenFocused: Boolean(cmd.isInitial) };

    const limitInput = document.querySelector('input[id^="limitPrice"]');
    if (cmd.orderType === "limit" && cmd.entryPrice) {
      const r = setReactInputSilent(limitInput, cmd.entryPrice, setOpts);
      if (r.ok) filled.push("entry");
    }

    const qtyEl = document.querySelector('input[id^="unitAmount"]');
    const amountVal = unitMode === "USDT" ? cmd.notionalUsdt : cmd.qty;
    if (qtyEl && amountVal) {
      const r = setReactInputSilent(qtyEl, amountVal, setOpts);
      if (r.ok) {
        filled.push("qty");
        bridgeState.lastFilledQty = normalizeNumStr(amountVal);
      }
    }

    const baseExclude = [qtyEl, limitInput];
    if ((cmd.stopPrice && (cmd.isInitial || cmd.ensureSl)) || (hasTpTarget && cmd.isInitial) || cmd.ensureTp) {
      await ensureTpSlChecked(panelRoot);
    }

    const tpHintEl = findTpInput(panelRoot, baseExclude);
    const slEl = findSlInput(panelRoot, [...baseExclude, tpHintEl]);
    if (cmd.stopPrice && slEl) {
      const r = setReactInputSilent(slEl, cmd.stopPrice, setOpts);
      if (r.ok) {
        filled.push("sl");
        bridgeState.lastFilledStop = normalizeNumStr(cmd.stopPrice);
      }
    }

    const tpEl = findTpInput(panelRoot, [...baseExclude, slEl]);
    if (hasTpTarget) {
      if (tpEl) {
        const tpStr = normalizeNumStr(cmd.takeProfitPrice);
        const r = setReactInputSilent(tpEl, tpStr, setOpts);
        if (r.ok && !r.skippedTyping) {
          filled.push("tp");
          bridgeState.lastFilledTp = tpStr;
        }
      }
    } else if (bridgeState.lastFilledTp) {
      if (tpEl) {
        if (normalizeNumStr(tpEl.value) === bridgeState.lastFilledTp) {
          const r = setReactInputSilent(tpEl, "", { locked: false, flash: false, forceWhenFocused: false });
          if (r.ok && !r.skippedTyping) {
            clearBoxHighlight(tpEl);
            bridgeState.lastFilledTp = "";
            tpCleared = r.changed;
          }
        } else {
          // User edited or cleared Binance's TP input manually; never overwrite it
          clearBoxHighlight(tpEl);
          bridgeState.lastFilledTp = "";
        }
      } else {
        bridgeState.lastFilledTp = "";
      }
    }

    const finalSlEl = findSlInput(panelRoot, [...baseExclude, tpEl]);
    const finalTpEl = findTpInput(panelRoot, [...baseExclude, finalSlEl]);
    return {
      ok: filled.length > 0 || tpCleared,
      filled,
      unitMode,
      hasSlInput: Boolean(finalSlEl),
      hasTpInput: Boolean(finalTpEl),
      snapshot: getSnapshot(),
    };
  }

  function disarmLock(reason, extra = {}) {
    if (!bridgeState.locked && !bridgeState.pausedAfterClick) return;
    bridgeState.locked = false;
    bridgeState.pausedAfterClick = false;
    bridgeState.lastFilledQty = "";
    bridgeState.lastFilledStop = "";
    bridgeState.lastFilledTp = "";
    clearTimeout(bridgeState.pendingSubmitTimer);
    clearAllHighlights();
    pushBridgeEvent({ event: "AUTO_UNLOCK", reason, ...extra });
  }

  // --- Detect Order Submit Clicks (Capture Phase, Non-Interfering!) ---
  const ORDER_BTN_RE =
    /^(买入\/做多|卖出\/做空|買入\/做多|賣出\/做空|开多|开空|開多|開空|买入|卖出|買入|賣出|买多|卖空|Buy\/Long|Sell\/Short|Open Long|Open Short|Buy|Sell)$/i;
  const MODAL_CONFIRM_RE = /^(确认|確認|Confirm|确认买入|确认卖出|确定)$/i;
  const MODAL_CANCEL_RE = /^(取消|Cancel)$/i;

  function detectBinanceSuccessToast() {
    const nodes = document.querySelectorAll('.bn-notification, [role="alert"], .css-toast, [class*="toast" i]');
    for (const n of nodes) {
      const t = (n.textContent || "").trim();
      if (/委托已提交|下单成功|订单已提交|Order Submitted|Order Placed|已成交/i.test(t)) return true;
    }
    return false;
  }

  document.addEventListener(
    "click",
    (e) => {
      if (!bridgeState.locked && !bridgeState.pausedAfterClick) return;
      const btn = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!btn || btn.disabled) return;
      const text = (btn.textContent || "").replace(/\s+/g, "").trim();

      // Check confirmation modal cancel/confirm while paused after order click
      const inModal = Boolean(btn.closest('.bn-modal, [role="dialog"], [class*="modal" i]'));
      if (bridgeState.pausedAfterClick && inModal) {
        if (MODAL_CANCEL_RE.test(text)) {
          disarmLock("ORDER_CANCELLED", { confirmed: false });
          return;
        }
        if (MODAL_CONFIRM_RE.test(text)) {
          setTimeout(() => disarmLock("ORDER_SUBMITTED", { confirmed: true }), 220);
          return;
        }
      }

      // Check main order panel Buy/Sell button
      const panelRoot = findOrderPanelRoot();
      const inPanel = panelRoot !== document && panelRoot.contains(btn);
      if (inPanel && ORDER_BTN_RE.test(text)) {
        const sideHint = /卖|賣|空|Sell|Short/i.test(text) ? "SHORT" : "LONG";
        // Immediately pause syncing so we don't mutate form while submitting/confirming
        bridgeState.pausedAfterClick = true;
        clearTimeout(bridgeState.pendingSubmitTimer);

        // Watch for actual order confirmation (qty cleared or success toast) within 3.5s
        let checks = 0;
        const pollConfirm = () => {
          if (!bridgeState.pausedAfterClick) return;
          checks++;
          const qtyEl = document.querySelector('input[id^="unitAmount"]');
          const curQty = qtyEl ? normalizeNumStr(qtyEl.value) : "";
          const modalOpen = Boolean(document.querySelector('.bn-modal, [role="dialog"]'));

          if (curQty === "" || detectBinanceSuccessToast()) {
            disarmLock("ORDER_SUBMITTED", { confirmed: true, sideHint });
            return;
          }
          if (checks >= 14) {
            // If confirm modal is still open after 3.5s, stay paused briefly or unlock unconfirmed
            if (modalOpen && checks < 40) {
              bridgeState.pendingSubmitTimer = setTimeout(pollConfirm, 300);
              return;
            }
            disarmLock("ORDER_CLICK_UNLOCK", { confirmed: false, sideHint });
            return;
          }
          bridgeState.pendingSubmitTimer = setTimeout(pollConfirm, 250);
        };
        bridgeState.pendingSubmitTimer = setTimeout(pollConfirm, 220);
      }
    },
    true
  );

  // --- Background Watcher for Price Updates, Symbol Changes & Silent Qty Clear ---
  function pollPage() {
    const snap = getSnapshot();

    // 1. Auto-unlock immediately on symbol change so old symbol's SL/TP never leaks
    if (bridgeState.lastSymbol && snap.symbol !== bridgeState.lastSymbol) {
      bridgeState.lastFilledTp = "";
      if (bridgeState.locked) {
        disarmLock("SYMBOL_CHANGED", { confirmed: false, newSymbol: snap.symbol });
      }
    }
    bridgeState.lastSymbol = snap.symbol;

    // 2. Detect silent Binance qty reset after order submit (e.g. hotkey submit or unseen button)
    if (bridgeState.locked && !bridgeState.pausedAfterClick && bridgeState.lastFilledQty) {
      const qtyEl = document.querySelector('input[id^="unitAmount"]');
      if (qtyEl && document.activeElement !== qtyEl && normalizeNumStr(qtyEl.value) === "") {
        disarmLock("ORDER_SUBMITTED", { confirmed: true });
      }
    }

    // 3. Push snapshot to Side Panel only when meaningful fields change
    const hash = `${snap.symbol}|${snap.livePrice}|${snap.binanceUnit}|${snap.marginMode}|${snap.binanceOrderType}|${snap.binanceLimitPrice}|${snap.hasOrderForm}`;
    if (hash !== bridgeState.lastSnapshotHash) {
      bridgeState.lastSnapshotHash = hash;
      pushBridgeEvent({ event: "SNAPSHOT", snapshot: snap });
    }
  }

  // --- Message Handler for Side Panel Commands ---
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || !msg.type) return;
      if (msg.type === "RC_GET_SNAPSHOT") {
        sendResponse(getSnapshot());
        return true;
      }
      if (msg.type === "RC_SYNC") {
        handleSyncCommand(msg.payload || {})
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }
      if (msg.type === "RC_UNLOCK") {
        bridgeState.locked = false;
        bridgeState.pausedAfterClick = false;
        bridgeState.lastFilledQty = "";
        bridgeState.lastFilledStop = "";
        bridgeState.lastFilledTp = "";
        clearTimeout(bridgeState.pendingSubmitTimer);
        clearAllHighlights();
        sendResponse({ ok: true });
        return true;
      }
    });
  }

  // Also expose helper for Playwright E2E testing in isolated world
  window.__RCockpitBridgeTest = { getSnapshot, handleSyncCommand, disarmLock, findSlInput, findTpInput };

  setInterval(pollPage, 250);
  pollPage();
})();
