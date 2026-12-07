# R-Cockpit v3.1 · Deterministic Risk-Based Position Sizing Side Panel

[![Version](https://img.shields.io/badge/Version-3.1.0-fcd535?style=flat-square)](./manifest.json)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-fcd535?style=flat-square&logo=googlechrome&logoColor=181a20)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-0ecb81?style=flat-square)](#architecture)
[![Zero API Keys](https://img.shields.io/badge/API%20Keys-None%20Required-0ecb81?style=flat-square)](#security--privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](./LICENSE)

> **Language:** English | [中文文档](./README.zh-CN.md) · **Live Sandbox:** [Try Interactive Web Demo](https://oscakil.github.io/r-cockpit/)

**R-Cockpit** is a zero-dependency, bilingual (**EN / 中文**) **Chrome Native Side Panel** extension (`Manifest V3`) for Binance USDⓈ-M Futures traders. It docks cleanly beside the Binance trading terminal without overlapping charts or order books, calculates deterministic risk-capped position sizes (net of fees and slippage), and silently syncs order fields into the live order form—**with zero API keys, zero private keys, and zero automated order execution.**

---

## Key Capabilities (v3.1.0)

- **Deterministic Risk-Based Sizing**: Enter a stop-loss (or use `-4% / -2% / +2% / +4%` mirrored chips, the **0.5%–8% precision scrubber slider**, or mouse-wheel/`↑↓` nudging) + max USDT loss → computes exact contract quantity floored to Binance's exchange `stepSize`, incorporating a **0.12% round-trip fee + slippage buffer**.
- **One-Click Side Mirror & Order Book Snatch**: Tap the `LONG / SHORT` pill to mirror-flip stop-loss symmetry instantly, or grab the active limit price clicked directly from Binance's order book (250ms focus-safe DOM bridge).
- **Focus-Safe Live Sync & Auto-Unlock (`Enter` / `Esc`)**: In Market mode, as live price ticks—or as you scrub stop-loss and risk budget—the side panel silently updates Binance's quantity and TP/SL inputs without stealing focus. Automatically unlocks on order submission, form clear, or symbol/tab switch.
- **Visual Trade Geometry & Net-of-Fee `1R / 2R / 3R` Ruler**: Inline `SL — ENTRY — 3R` visual risk-reward geometry paired with a one-click copy target ruler net of round-trip costs.
- **Multi-Leg Split-Entry Scaling + Auto-Ladder (`2 / 3 Legs`)**: Share one hard stop-loss and unified max-risk budget across 2–3 limit tiers with **Even** or **Pyramid** weighting, one-click **⚡ Auto-Ladder** price generation, and per-leg fill buttons.
- **Daily Risk Ledger, Risk Cap Progress Bar & Markdown Export**: Automatically logs executed risk plans in `chrome.storage.local`, tracks cumulative exposure against a configurable daily risk cap, and copies a clean Markdown summary to clipboard for post-session review.
- **Built-In EN / 中文 Switch**: Instant one-click UI language toggle in the header.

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
├── manifest.json     # Chrome Manifest V3 (v3.1.0: sidePanel, tabs, storage, scripting)
├── background.js     # Service worker managing side-panel lifecycle & tab routing
├── engine.js         # Zero-dependency deterministic sizing & R-multiple math core
├── bridge.js         # 250ms focus-safe DOM observer, order-book snatch & form sync bridge
├── sidepanel.html    # Native Chrome Side Panel UI markup (EN / ZH)
├── sidepanel.css     # High-contrast dark cockpit design system & geometry bar
├── sidepanel.js      # State machine, scrubber, auto-ladder, keyboard shortcuts & ledger
├── icons/            # Extension icons (16 / 32 / 48 / 128 px)
└── docs/
    └── index.html    # Standalone interactive web sandbox (GitHub Pages)
```

---

## Security & Privacy

- **Zero API Keys / Zero Custody**: Never asks for exchange API keys, secrets, or wallet signatures.
- **Never Clicks Submit**: Only populates quantity and stop-loss fields; execution remains 100% manual.
- **100% Local State**: Daily risk ledger, daily cap, and preferences stay strictly in local browser storage with zero telemetry.
- **Minimal Permissions**: Scoped strictly to `https://www.binance.com/*` and `https://fapi.binance.com/*` (read-only public `exchangeInfo` for `stepSize`/`tickSize`).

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
