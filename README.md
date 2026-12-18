# DeepK MCP Server

[![MCP Protocol](https://img.shields.io/badge/MCP-2025--03--26%20%7C%202024--11--05-blue)](https://modelcontextprotocol.io)
[![mcptry](https://mcptry.com/badge/app.deepk/deepk-mcp)](https://mcptry.com/servers/app.deepk/deepk-mcp)
[![Transport](https://img.shields.io/badge/Transport-Streamable%20HTTP%20%7C%20Stdio%20Bridge-0ea5e9)](https://deepk.app/en/mcp-server/)
[![Read-Only](https://img.shields.io/badge/Access-100%25%20Read--Only-10b981)](https://deepk.app/en/mcp-server/)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](./LICENSE)

Official documentation, client configurations, and zero-dependency `stdio` bridge for the **[DeepK](https://deepk.app/en/) Model Context Protocol (MCP) Server** (`https://deepk.app/mcp`).

Connect **Claude Desktop**, **Cursor**, **Codex**, **Antigravity**, or your own AI trading agents directly to DeepK's **strictly causal Al Brooks Price Action × Smart Money Concepts (SMC)** market-structure engine across **8 exchanges** and **14,000+ crypto, US stock, and gold/silver instruments** — with zero screenshots, zero fragile scraping, and zero order-execution permissions.

> **Other Languages (Official Docs):**
> [English](https://deepk.app/en/mcp-server/) · [简体中文](https://deepk.app/mcp-server/) · [繁體中文](https://deepk.app/zh-tw/mcp-server/) · [日本語](https://deepk.app/ja/mcp-server/) · [한국어](https://deepk.app/ko/mcp-server/)
>
> **Related DeepK Resources:**
> [PA × SMC Knowledge Base](https://deepk.app/en/learn/) · [Interactive 32-Diagram Guide](https://deepk.app/en/guide.html) · [Free 1R Position Calculator](https://deepk.app/en/tools/position-size-calculator/) · [Free Causal Bar Replay](https://deepk.app/en/bar-replay/)

---

## Why DeepK MCP?

- **Strictly Closed-Bar Causal (Zero Repaint):** All market cycles, swings, Order Blocks, FVGs, higher-timeframe overlays, and PA/SMC signals are computed server-side on closed candles, with 1-minute sub-bar trigger-vs-stop sequencing.
- **Unified Brooks PA × SMC + Activity Context:** 19+ PA & SMC models (`H1/H2/L1/L2`, `BKP`, `TR`, `FB`, `3P`, `DB/DT`, `BO`, `IB/ii`, `SQPB`, `SHB`, `MTP`, `RE`, `MSS`, `BB`, `SOB`, `IFVG`, `DFVG`), empirically calibrated **Resistance Wall / Liquidity Magnet / Backing Support** price ladders, Conservative & Step-Trail expectancy stats, and causal Crypto `5m/15m` `RVOL_day20` activity context.
- **8 Venues · Multi-Asset:** Binance, OKX, Bybit, Bitget, Gate (spot & perp) + Hyperliquid, Lighter, Aster (perp) covering Crypto, US Equities (`SPY`, `QQQ`, `NVDA`, etc.), and Precious Metals (`XAU`, `XAG`).
- **100% Read-Only & Revocable:** Keys have zero trading or withdrawal permissions and can be revoked in one click at any time.

---

## Prerequisites

1. A **DeepK Max** account ([pricing & plans](https://deepk.app/en/#pricing)).
2. A personal MCP Bearer API key (`dk_live_...`), generated inside the [DeepK Terminal](https://deepk.app/chart.html) under **Settings → MCP Keys**.

---

## Quick Start

### Option 1: Native Remote Streamable HTTP (Recommended — Zero Install)

Most modern MCP clients connect directly to `https://deepk.app/mcp` with no local software required.

#### Claude Desktop / Cursor / Antigravity (`mcpServers` JSON)

```json
{
  "mcpServers": {
    "deepk": {
      "type": "streamable-http",
      "url": "https://deepk.app/mcp",
      "headers": {
        "Authorization": "Bearer dk_live_YOUR_API_KEY"
      }
    }
  }
}
```

#### OpenAI Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.deepk]
url = "https://deepk.app/mcp"
http_headers = { Authorization = "Bearer dk_live_YOUR_API_KEY" }
```

#### Quick Connectivity Test (`curl`)

```bash
curl -sS https://deepk.app/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer dk_live_YOUR_API_KEY" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

Ready-to-copy templates are in [`examples/`](./examples/).

---

### Option 2: Local `stdio` Bridge (For `stdio`-Only Clients)

If your MCP client only supports local `stdio` servers (Node.js `>= 18` required, **zero runtime dependencies**):

```bash
git clone https://github.com/deepkapp/deepk-mcp.git
```

Point your MCP client to `src/index.js` with `DEEPK_API_KEY`:

```json
{
  "mcpServers": {
    "deepk": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/deepk-mcp/src/index.js"],
      "env": {
        "DEEPK_API_KEY": "dk_live_YOUR_API_KEY"
      }
    }
  }
}
```

**Optional Environment Variables:**

| Variable | Default | Description |
| --- | --- | --- |
| `DEEPK_API_KEY` | *(required)* | Your `dk_live_...` Bearer API key |
| `DEEPK_MCP_URL` | `https://deepk.app/mcp` | Remote Streamable HTTP endpoint (HTTPS enforced; HTTP allowed on `localhost` only) |
| `DEEPK_TIMEOUT_MS` | `30000` | Upstream HTTP request timeout in milliseconds |

---

## Available Tools (7 Read-Only Tools)

| Tool | Required Args | Key Optional Args | Description |
| --- | --- | --- | --- |
| `search_instruments` | `query` | `exchange`, `market`, `limit` | Resolve exact `exchange`, `market` (`swap`/`spot`), and `symbol_id` across 8 connected venues (crypto, US stocks, gold/silver). |
| `get_market_context` | `exchange`, `market`, `symbol` | `tfs` (up to 5), `tf`, `detail`, `include_bars`, `include_events`, `include_levels`, `include_live_signals`, `lang`, `tz` | Causal PA + SMC market cycle, internal sub-cycle, EMA20/ATR/PDH/PDL/PDC baseline, 3-tier HTF board, recent OHLCV bars, structural events (BOS/CHoCH, sweeps, breakouts, MTR, climax), and live signal summaries. |
| `get_signals` | `exchange`, `market`, `symbol`, `tf` | `status`, `min_grade`, `source`, `activity` (`all`/`inplay`/`both`), `limit`, `detail`, `include_ladder`, `ladder_mode`, `include_rules`, `include_raw_path`, `lang`, `tz` | Live and recent PA & SMC trade tickets with trigger, stop, T1/T2, risk %, Step-Trail state, R-axis Wall/Magnet/Support price ladder, `sr_summary`, structural score, orthogonal tags, and optional Crypto `5m/15m` `inplay` (`RVOL_day20`) metadata. |
| `get_key_levels` | `exchange`, `market`, `symbol`, `tf` | `detail`, `include_raw_zones`, `max_zones`, `lang`, `tz` | Multi-TF key price ladder around current price: EMA20, ATR, PDH/PDL/PDC, HTF EMA20, merged Wall/Magnet/Support clusters, nearest active HTF zones (`fresh` + ATR distance), and optional raw OB/FVG/liquidity zones. |
| `get_signal_stats` | `exchange`, `market`, `symbol`, `tf` | `days`, `source`, `grade`, `mode` (`conservative`/`step_trail`/`both`), `activity` (`all`/`inplay`/`both`), `include_equity_curve`, `lang` | Empirical closed-bar win rates (`T1+`, `T2`, `T3+`, `T5+`), uncapped **Max Reachable R ladder** (`median_win_peak_r`, `best_peak_r` up to `≥10R`), expectancy (`EV` in `R`, 5R cap in `step_trail`), Profit Factor, max drawdown, grade/setup breakdown, and `RVOL_day20` activity split. |
| `scan_watchlist_radar` | *(none)* | `watchlist_id`, `only_live_signals`, `detail`, `lang`, `tz` | Cross-symbol live cycle & active signal scanner across your authenticated DeepK watchlists. |
| `get_market_events` | *(none)* | `symbol`, `hours_ahead`, `lang` | Upcoming high-impact macro & crypto calendar events (CPI, FOMC, NFP, PCE, unlocks) and recent market-moving news. |

### Resources (2)

- `deepk://watchlists/radar` — Live cycles and active signals across the authenticated user's watchlists (`application/json`).
- `deepk://events/upcoming` — Next 48h economic/crypto calendar events and recent high-impact news (`application/json`).

### Built-In Workflow Prompts (2)

- `pre_trade_checklist(exchange, market, symbol, tf)` — End-to-end top-down PA + SMC + Price Ladder + Macro Event pre-trade decision checklist.
- `multi_tf_diagnosis(exchange, market, symbol)` — Multi-timeframe (`1d` → `4h` → `1h` → `15m` → `5m`) alignment and conflict diagnosis.

---

## Example Prompts to Try

- *"Run `pre_trade_checklist` for Binance swap `BTCUSDT` on `15m` and tell me whether there is a hard resistance wall before T1."*
- *"Scan my watchlists with `scan_watchlist_radar` and rank active `★A+` / `A` setups that have a clean path to T1 and a liquidity magnet ahead."*
- *"Compare `ETHUSDT` `15m` `get_signal_stats` over the last 30 days under `conservative` vs `step_trail`, and check `inplay` vs quiet expectancy."*
- *"Check `get_market_events` for the next 24 hours before I open a `XAUUSDT` or `SPYUSDT` position."*

---

## Protocol, Rate Limits & Security

- **Protocol:** MCP JSON-RPC 2.0 over Streamable HTTP (`2025-03-26` and `2024-11-05` compatible).
- **Endpoint:** `POST https://deepk.app/mcp` (supports single requests and JSON-RPC batch arrays up to **20** calls), `DELETE https://deepk.app/mcp` (`204` session close).
- **Rate Limit:** **60 requests / minute** per API key (`HTTP 429` with `Retry-After` header).
- **Security:** Strictly read-only analytical endpoints. Never commit real `dk_live_...` keys to Git or share them publicly.

---

## Local Verification (Stdio Bridge)

```bash
npm test
```

Runs the built-in Node.js test suite (`test/bridge.test.js`) against a local mock Streamable HTTP server (verifying `initialize`, `Mcp-Session-Id` propagation, `202` notifications, JSON-RPC batches, `401`/`429` error handling, `DELETE` teardown, and CLI `stdio` streaming).

---

## Links

- **DeepK Homepage:** [https://deepk.app/en/](https://deepk.app/en/)
- **MCP Server Docs:** [EN](https://deepk.app/en/mcp-server/) · [zh-CN](https://deepk.app/mcp-server/) · [zh-TW](https://deepk.app/zh-tw/mcp-server/) · [JA](https://deepk.app/ja/mcp-server/) · [KO](https://deepk.app/ko/mcp-server/)
- **PA × SMC Knowledge Base:** [https://deepk.app/en/learn/](https://deepk.app/en/learn/)
- **Interactive PA × SMC Guide:** [https://deepk.app/en/guide.html](https://deepk.app/en/guide.html)
- **Free 1R Position Size Calculator:** [https://deepk.app/en/tools/position-size-calculator/](https://deepk.app/en/tools/position-size-calculator/)
- **Free Causal Bar Replay:** [https://deepk.app/en/bar-replay/](https://deepk.app/en/bar-replay/)
- **DeepK vs TradingView Indicators:** [https://deepk.app/en/vs-tradingview-indicators/](https://deepk.app/en/vs-tradingview-indicators/)
- **Glama MCP Directory:** [https://glama.ai/mcp/servers/deepkapp/deepk-mcp](https://glama.ai/mcp/servers/deepkapp/deepk-mcp)
- **LLM Documentation:** [`llms.txt`](https://deepk.app/llms.txt) · [`llms-full.txt`](https://deepk.app/llms-full.txt)
- **Support:** hi@deepk.app

<a href="https://glama.ai/mcp/servers/deepkapp/deepk-mcp">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/deepkapp/deepk-mcp/badge" alt="DeepK MCP Server" />
</a>

---

## Disclaimer & License

All market-structure classifications, key levels, statistics, and signals returned by DeepK MCP are objective rule-based analytical outputs for research, workflow support, and review only. They do not constitute financial or investment advice.

This repository is licensed under the [MIT License](./LICENSE).
