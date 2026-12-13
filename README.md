# Solana Pulse

**See where money is rotating inside the Solana ecosystem today — in one page, with a shareable daily brief.**

Built for the **Long Tail** hackathon (CoinGecko API × Superteam), **Analytics, Data & Media** track.

- **Live demo:** https://ball-ibra.github.io/solana-pulse/
- **Demo video:** https://x.com/Ball_Ibra04/status/2132223823990988951

## Who it's for

Solana traders and ecosystem watchers who open five tabs every morning to answer one question: *what is actually moving inside Solana today?* Solana Pulse answers it on one page — sector rotation, top tokens, movers, any-token lookup by contract address — and auto-writes a short market brief you can copy or post to X in one click.

## The insight

CoinGecko's "Solana Ecosystem" category tracks ~$350B across its top 250 tokens — but most of that is global stablecoin supply (USDT, USDC…) and bridged majors (wBTC, LINK…) that merely also exist on Solana. Quoting that number as "the Solana ecosystem" is misleading, and it hides the rotation signal entirely.

Solana Pulse classifies every token in the category into sectors (SOL & Liquid Staking, DeFi, Meme, AI & DePIN, RWA & Tokenized, Infrastructure, Gaming & NFT, plus Stablecoins and Bridged/Multi-chain) and computes a **Solana-native market cap** that excludes stablecoins and bridged majors. Sector shares, cap-weighted 24h changes, and relative strength vs the native total then show where capital is rotating *inside* Solana — with classification coverage and a cross-check against CoinGecko's own Solana Meme category shown on the page for honesty.

## Features

- **Overview strip** — SOL price (24h/7d + sparkline), Solana-native market cap, full ecosystem category total, native 24h volume/turnover, and global context (total crypto market cap, BTC dominance, SOL's share of global).
- **Sector rotation** — each native sector's market cap, share of native cap (bars), cap-weighted 24h change, relative strength vs the native total, token count, volume, and top token. Ranked by relative strength so the rotation leader is first.
- **Daily brief generator** — auto-writes an accurate brief from the live numbers on screen (native cap move, leading/lagging sector, top mover, volume concentration, BTC dominance), with **Copy brief** and **Share on X** (a ≤280-character version) buttons.
- **Top gainers / losers** — native tokens only, filtered to meaningful volume (>$500K) and size (>$25M) so junk doesn't dominate.
- **Top 250 token table** — price, 24h %, 7d %, market cap, volume, 7-day sparkline, sector badge. Searchable, filterable by sector, sortable by price/change/market cap/volume.
- **Token detail** — click any token for an interactive price chart (24h / 7d / 30d with hover), key stats, Solana contract address with copy button, and Solscan / Jupiter / CoinGecko links.
- **Contract lookup** — paste any Solana mint address to identify the token and see its live market data, with a clear "not found" state for unlisted tokens.
- **Optional Phantom connect** — if the Phantom wallet is present, connect and see your SOL balance (read-only, public RPC). Hidden gracefully when no wallet exists.
- **Honest data states** — responses are cached for 120s with "Updated HH:MM" timestamps; on rate limits or network errors the app shows cached data with its timestamp or a clear retry state. No fabricated numbers, ever.

## Run it

No build step, no backend, no dependencies — vanilla HTML/CSS/JS.

**Option A — open the file:**

```bash
open index.html        # macOS
# or just double-click index.html
```

**Option B — serve statically (recommended):**

```bash
cd app
python3 -m http.server 8000
# then visit http://localhost:8000
```

Any static host works the same way (GitHub Pages, Netlify, Vercel, Cloudflare Pages): deploy the folder as-is.

### Optional: CoinGecko Demo API key

The app works keyless against CoinGecko's public API. Keyless rate limits are tight, so heavy refreshing can hit HTTP 429 (the app handles this gracefully). For higher limits:

1. Get a free Demo API key at <https://www.coingecko.com/en/api/pricing>.
2. Click **API key** in the app's top bar and paste it.

The key is stored only in your browser's localStorage and sent only to CoinGecko as the `x-cg-demo-api-key` header. **No API key is embedded in this code** (see `.env.example`).

## How the CoinGecko API is used

CoinGecko is the product's only market-data source — every number on the page, including every number in the auto-generated brief, comes from these endpoints:

| Endpoint | Used for |
|---|---|
| `GET /coins/markets?category=solana-ecosystem&per_page=250&sparkline=true&price_change_percentage=24h,7d` | The core dataset: overview, sector rotation, movers, token table, brief. One call drives most of the page. |
| `GET /global` | Global market context: total market cap, 24h change, BTC dominance. |
| `GET /coins/categories` | Cross-check against CoinGecko's own `solana-meme-coins` category total. |
| `GET /coins/{id}` | Token detail: Solana contract address (`platforms.solana`), stats, description. |
| `GET /coins/{id}/market_chart?days=1\|7\|30` | Interactive price chart in the token detail view. |
| `GET /coins/solana/contract/{address}` | Contract-address lookup for any Solana token. |

Responses are cached in localStorage (120s for markets/global, longer for categories/detail) and trimmed before caching, so a typical session makes very few requests. Attribution ("Data by CoinGecko") appears in the footer and next to data sections.

## How Solana is used

- The entire dataset is CoinGecko's **Solana Ecosystem** category, reclassified into Solana-native sectors.
- **Contract lookup** resolves any Solana mint address to its token via CoinGecko's Solana contract endpoint.
- Token detail surfaces the **Solana contract address** with one-click copy, plus **Solscan** explorer and **Jupiter** swap links for that exact mint.
- Optional **Phantom** wallet connect reads the user's SOL balance from the public Solana RPC (`api.mainnet-beta.solana.com`, `getBalance`). Read-only; no signing, no transactions.

## Methodology notes

- **Native market cap** = sum of the top 250 category tokens excluding the Stablecoins and Bridged/Multi-chain sectors. It is a computed figure and is labeled as such in the UI.
- **Sector 24h change** is market-cap-weighted: each token's implied market cap 24h ago is derived from its `market_cap_change_percentage_24h`, summed, and compared with the current total.
- **Relative strength** = sector 24h change minus native-total 24h change (percentage points). Positive means the sector is gaining share.
- **Classification** is a curated CoinGecko-id → sector map in `app.js` with conservative fallbacks (e.g. `xstock`/`tokenized` → RWA, `staked-sol` → SOL & LST). Coverage of native market cap is displayed on the page; unclassified tokens sit in "Other" rather than being guessed into a sector.
- Movers exclude stablecoins/bridged assets and require >$500K 24h volume and >$25M market cap.

## Screenshots

![Overview, daily brief and sector rotation](screenshots/shot-overview.png)

![Top gainers, top losers and contract lookup](screenshots/shot-movers.png)

![Top 250 Solana ecosystem tokens with sector badges and sparklines](screenshots/shot-table.png)

## Tech

Vanilla HTML/CSS/JS, custom SVG sparklines and charts (no chart library), no build step, no backend, no tracking. Dark, responsive, fast.

## Disclaimer

Not financial advice. Market data by [CoinGecko](https://www.coingecko.com); prices can move fast — verify before trading.
