# R-Cockpit · Deterministic Risk-Based Position Sizing Side Panel

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-fcd535?style=flat-square&logo=googlechrome&logoColor=181a20)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-0ecb81?style=flat-square)](#architecture)
[![Zero API Keys](https://img.shields.io/badge/API%20Keys-None%20Required-0ecb81?style=flat-square)](#security--privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](./LICENSE)

> **Language:** English | [中文文档](./README.zh-CN.md)

**R-Cockpit** is a zero-dependency **Chrome Native Side Panel** extension (`Manifest V3`) for Binance USDⓈ-M Futures traders. It docks cleanly beside the Binance trading terminal without overlapping charts or order books, calculates deterministic risk-capped position sizes (net of fees and slippage), and silently syncs order fields into the live order form—**with zero API keys, zero private keys, and zero automated order execution.**

---

## Why R-Cockpit?

Manual position sizing under fast futures price action is error-prone: traders forget round-trip taker fees, misalign contract `stepSize`/`tickSize`, or overshoot their risk budget when scaling into limit orders.

R-Cockpit solves this with a pure deterministic engine (`engine.js`) paired with a focus-safe DOM bridge (`bridge.js`):

- **Deterministic Risk-Based Sizing**: Enter a stop-loss (or tap `-4% / -2% / +2% / +4%` mirrored chips) + max USDT loss → computes exact contract quantity floored to Binance's exchange `stepSize`, incorporating a configurable **0.12% round-trip fee + slippage buffer**.
- **Focus-Safe Live Sync & Auto-Unlock**: In Market mode, as live mark/last price ticks every second—or as you tweak stop-loss and risk budget—the side panel silently updates Binance's quantity and TP/SL inputs without stealing keyboard/mouse focus. Automatically unlocks the moment an order is submitted, cleared, or the symbol/tab changes.
- **Net-of-Fee 1R / 2R / 3R Target Ruler**: Single-row reference bar calculating net break-even (`1R`), `2R`, and `3R` targets after round-trip costs, with one-click copy.
- **Multi-Leg Split-Entry Scaling (2 or 3 Tiers)**: Share a single hard stop-loss and unified max-risk budget across multiple limit entries, with **Even Risk** or **Pyramid** risk weighting and per-leg fill buttons.
- **Local Daily Risk Ledger**: Automatically logs executed risk plans (timestamp, symbol, direction, entry, stop-loss, budgeted USDT risk) in `chrome.storage.local` to track daily trade count and cumulative risk exposure.

---

## Sizing Formula

For a single entry at price $E$, stop-loss $S$, max loss budget $R_{\max}$, and round-trip fee + slippage buffer $f$ (default $0.0012$):

$$\text{FeePerUnit} = \frac{E + S}{2} \cdot f$$

$$\text{LossPerUnit} = |E - S| + \text{FeePerUnit}$$

$$\text{Qty} = \left\lfloor \frac{R_{\max}}{\text{LossPerUnit} \cdot \text{stepSize}} \right\rfloor \cdot \text{stepSize}$$

For multi-leg split entries with weights $w_i$ sharing one stop-loss $S$, each leg receives budget $R_i = R_{\max} \cdot \frac{w_i}{\sum w_j}$, ensuring worst-case full-fill stop-out loss never exceeds $R_{\max}$.

---

## Architecture

```text
binance-risk-cockpit/
├── manifest.json     # Chrome Manifest V3 (sidePanel, tabs, storage, scripting)
├── background.js     # Service worker managing side-panel lifecycle & tab routing
├── engine.js         # Zero-dependency deterministic sizing & R-multiple math core
├── bridge.js         # Focus-safe DOM observer & form sync bridge for Binance Futures
├── sidepanel.html    # Native Chrome Side Panel UI markup
├── sidepanel.css     # High-contrast dark cockpit design system
├── sidepanel.js      # State machine, live-lock controller, split-entry & local ledger
├── icons/            # Extension icons (16 / 32 / 48 / 128 px)
└── docs/
    └── index.html    # Standalone interactive web sandbox (GitHub Pages demo)
```

---

## Security & Privacy

- **Zero API Keys / Zero Custody**: Never asks for exchange API keys, secrets, or wallet signatures.
- **Never Clicks Submit**: Only populates quantity and stop-loss fields; the trader always retains 100% manual execution control.
- **100% Local State**: Daily risk ledger and user preferences stay strictly inside local browser storage with zero telemetry or external servers.
- **Minimal Permissions**: Scoped strictly to `https://www.binance.com/*` and `https://fapi.binance.com/*` (read-only public exchangeInfo for `stepSize`/`tickSize`).

---

## Interactive Web Sandbox

Want to test the deterministic sizing engine, multi-leg split calculator, and net-of-fee `1R / 2R / 3R` ruler directly in your browser without installing the extension?

Open `docs/index.html` locally or enable **GitHub Pages** (`Settings → Pages → Deploy from branch → main / docs`).

---

## Installation (Chrome / Arc / Brave / Edge)

1. Download the latest release zip (or clone this repository).
2. Open `chrome://extensions/` and enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select this repository folder.
4. Pin **R-Cockpit** to your toolbar and open any Binance Futures page (`binance.com/en/futures/BTCUSDT`).
5. Click the extension icon or press `Alt + R` to toggle the native side panel.

---

## License

MIT License — see [LICENSE](./LICENSE).
