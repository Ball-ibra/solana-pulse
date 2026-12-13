/* Solana Pulse — Solana ecosystem analytics powered by the CoinGecko API.
 *
 * Data strategy:
 *  - One /coins/markets call (category=solana-ecosystem, top 250, sparklines)
 *    drives the overview, sector rotation, movers, table and daily brief.
 *  - /global adds market context; /coins/categories cross-checks the
 *    Solana Meme category. Token detail uses /coins/{id} +
 *    /coins/{id}/market_chart; contract lookup uses
 *    /coins/solana/contract/{address}.
 *  - Responses are cached in localStorage (120s for markets/global) so the
 *    keyless public API rate limit is respected. An optional user-entered
 *    CoinGecko Demo API key (stored only in this browser) raises limits.
 *    No API key is embedded in this code.
 *  - CoinGecko's Solana category includes global stablecoins and bridged
 *    majors, so tokens are classified into sectors in-app and "native"
 *    totals exclude stablecoins + bridged/multi-chain assets. Nothing is
 *    fabricated: on failure the UI shows cached data with its timestamp or
 *    an honest error state.
 */
"use strict";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */
const API_BASE = "https://api.coingecko.com/api/v3";
const CACHE_PREFIX = "solana-pulse:";
const TTL = { markets: 120e3, global: 120e3, categories: 600e3, chart: 300e3, coin: 600e3 };
const TABLE_PAGE_SIZE = 50;

/* ------------------------------------------------------------------ */
/* Sector classification                                               */
/* ------------------------------------------------------------------ */
const SECTORS = {
  sol:     { label: "SOL & Liquid Staking", short: "SOL & LST", color: "#9945ff", native: true },
  defi:    { label: "DeFi",                 short: "DeFi",      color: "#2dd4a8", native: true },
  meme:    { label: "Meme",                 short: "Meme",      color: "#f5b43c", native: true },
  aidepin: { label: "AI & DePIN",           short: "AI & DePIN", color: "#38bdf8", native: true },
  rwa:     { label: "RWA & Tokenized",      short: "RWA",       color: "#e879f9", native: true },
  infra:   { label: "Infrastructure",       short: "Infra",     color: "#818cf8", native: true },
  gaming:  { label: "Gaming & NFT",         short: "Gaming",    color: "#fb7185", native: true },
  other:   { label: "Other",                short: "Other",     color: "#64718a", native: true },
  stable:  { label: "Stablecoins",          short: "Stable",    color: "#94a3b8", native: false },
  bridged: { label: "Bridged & Multi-chain", short: "Bridged",  color: "#475569", native: false },
};
const NATIVE_SECTOR_KEYS = Object.keys(SECTORS).filter((k) => SECTORS[k].native);

/* Curated CoinGecko id -> sector. Checked first; heuristics second. */
const SECTOR_MAP = {
  // SOL & liquid staking
  "solana": "sol", "wrapped-solana": "sol", "jito-staked-sol": "sol", "msol": "sol",
  "binance-staked-sol": "sol", "jupiter-staked-sol": "sol", "drift-staked-sol": "sol",
  "dfdv-staked-sol": "sol", "socean-staked-sol": "sol", "phantom-staked-sol": "sol",
  "the-vault-staked-sol": "sol", "jpool": "sol", "blazestake-staked-sol": "sol",
  "bybit-staked-sol": "sol", "gate-staked-sol": "sol", "mexc-staked-sol": "sol",
  "helius-staked-sol": "sol", "sanctum-2": "sol", "marinade": "sol",
  "marinade-staked-sol": "sol", "lido-staked-sol": "sol",
  // DeFi
  "jupiter-exchange-solana": "defi", "raydium": "defi", "orca": "defi", "kamino": "defi",
  "meteora": "defi", "jito-governance-token": "defi",
  "jupiter-perpetuals-liquidity-provider-token": "defi", "pump-fun": "defi",
  "mango-markets": "defi", "zebec-network": "defi", "backpack": "defi",
  "drift-protocol": "defi", "marginfi": "defi", "save": "defi", "saros": "defi",
  "lifinity": "defi", "crema-finance": "defi", "credible-finance": "defi",
  "jl-jupusd": "defi", "jupiter-lend-usdgo": "defi", "jupiter-lend-usdt": "defi",
  "jupiter-lend-wsol": "defi", "swop-2": "defi", "home": "defi", "unitas": "defi",
  // Meme
  "bonk": "meme", "dogwifcoin": "meme", "official-trump": "meme",
  "pudgy-penguins": "meme", "spx6900": "meme", "fartcoin": "meme",
  "melania-meme": "meme", "comedian": "meme", "jelly-my-jelly": "meme",
  "useless-3": "meme", "fight-2": "meme", "popcat": "meme",
  "cat-in-a-dogs-world": "meme", "peanut-the-squirrel": "meme", "moo-deng": "meme",
  "book-of-meme": "meme", "troll-2": "meme", "neet": "meme", "rekt-4": "meme",
  "anonymous-cat": "meme", "super-inu-2": "meme", "yzy": "meme", "stonk-3": "meme",
  "capybobo": "meme", "gohome": "meme", "dog-go-to-the-moon-rune": "meme",
  "catwifhat-2": "meme", "nyc-token": "meme",
  // AI & DePIN
  "render-token": "aidepin", "grass": "aidepin", "geodnet": "aidepin",
  "doublezero": "aidepin", "aethir": "aidepin", "helium": "aidepin", "io": "aidepin",
  "nosana": "aidepin", "zerebro": "aidepin", "ai-rig-complex": "aidepin",
  "alchemist-ai": "aidepin", "holoworld": "aidepin", "bless-2": "aidepin",
  "flock-2": "aidepin", "silencio": "aidepin", "deapcoin": "aidepin",
  "world-mobile-token": "aidepin", "starpower": "aidepin", "concierge-io": "aidepin",
  "cortex-2": "aidepin", "hivemapper": "aidepin", "ai16z": "aidepin",
  "griffain": "aidepin", "swarms": "aidepin", "goatseus-maximus": "aidepin",
  // RWA & tokenized assets
  "hashnote-usyc": "rwa", "ondo-us-dollar-yield": "rwa",
  "blackrock-usd-institutional-digital-liquidity-fund": "rwa",
  "superstate-short-duration-us-government-securities-fund-ustb": "rwa",
  "janus-henderson-anemoy-aaa-clo-fund": "rwa", "ousg": "rwa", "pax-gold": "rwa",
  "tether-gold-tokens": "rwa", "matrixdock-gold": "rwa", "vaneck-treasury-fund": "rwa",
  "apollo-diversified-credit-securitize-fund": "rwa", "hastra-prime": "rwa",
  "hastra-wrapped-ylds": "rwa", "hastra-auto": "rwa", "onyc": "rwa",
  "nest-blackopal-liquidstone-ii-vault": "rwa", "obligate-trade-finance-yield": "rwa",
  "securitize-corp": "rwa", "spacex-backpack-securities": "rwa",
  "openai-republic-pre-ipo": "rwa", "ondo-high-growth-powered-by-blackrock": "rwa",
  "defi-janus-henderson-anemoy-aaa-clo-fund": "rwa",
  "neuberger-securitize-high-income-tokenized-fund": "rwa",
  "blackrock-daily-reinvestment-stablecoin-reserve-vehicle": "rwa",
  "collector-crypt": "rwa", "ondo-finance": "rwa",
  // Infrastructure & oracles
  "pyth-network": "infra", "wormhole": "infra", "debridge": "infra",
  "seeker": "infra", "arcium": "infra", "zama": "infra", "soon-2": "infra",
  "ore": "infra", "metaplex": "infra",
  // Gaming & NFT
  "stepn": "gaming", "magic-eden": "gaming", "carv": "gaming",
  "loaded-lions": "gaming", "moonbirds": "gaming", "portal-2": "gaming",
  "infinity-gaming": "gaming", "aurory": "gaming", "star-atlas": "gaming",
  "tensor": "gaming",
  // Stablecoins (excluded from native totals)
  "tether": "stable", "usd-coin": "stable", "usds": "stable", "ethena-usde": "stable",
  "global-dollar": "stable", "paypal-usd": "stable", "usd1-wlfi": "stable",
  "open-usd": "stable", "usdgo": "stable", "sofiusd": "stable", "euro-coin": "stable",
  "syrupusdc": "stable", "ethena-staked-usde": "stable", "susdai": "stable",
  "apyusd": "stable", "agora-dollar": "stable", "frax-usd": "stable",
  "jupusd": "stable", "usdu": "stable", "brz": "stable", "allunity-chf": "stable",
  "societe-generale-forge-eurcv": "stable", "re-protocol-reusd": "stable",
  "apxusd": "stable", "usdtb": "stable", "usx": "stable", "wrappedm-by-m0": "stable",
  "wrapped-savings-rusd": "stable", "payfi-strategy-token-usdc": "stable",
  "paxos-standard": "stable", "straitsx-xusd": "stable", "cad-digital": "stable",
  "xsgd": "stable", "schuman-europ": "stable", "tokenised-gbp": "stable",
  "usdpt-western-union": "stable", "usd-infra": "stable", "cash-4": "stable",
  // Bridged & multi-chain majors (excluded from native totals)
  "wrapped-bitcoin": "bridged", "coinbase-wrapped-btc": "bridged",
  "chainlink": "bridged", "aave": "bridged", "ethena": "bridged",
  "gatechain-token": "bridged", "pancakeswap-token": "bridged",
  "injective-protocol": "bridged", "starknet": "bridged", "olympus": "bridged",
  "basic-attention-token": "bridged", "chiliz": "bridged", "gala": "bridged",
  "apecoin": "bridged", "ordinals": "bridged", "baby-doge-coin": "bridged",
  "world-liberty-financial": "bridged", "swissborg": "bridged",
  "instadapp": "bridged", "zetachain": "bridged", "peaq-2": "bridged",
  "ignition-fbtc": "bridged", "solv-btc": "bridged", "lombard-staked-btc": "bridged",
  "gate-wrapped-btc": "bridged", "tbtc": "bridged", "universal-btc": "bridged",
  "okx-wrapped-btc": "bridged", "wrapped-ethereum-sollet": "bridged",
  "hex-trust-wrapped-xrp": "bridged", "omnibridge-bridged-zcash-solana": "bridged",
  "wormhole-bridged-hype": "bridged", "solana-bridged-trx-solana": "bridged",
  "sushi": "bridged", "woo-network": "bridged", "threshold-network-token": "bridged",
  "rif-token": "bridged", "frax-share": "bridged", "virtual-protocol": "bridged",
  "croatian-ff-fan-token": "bridged", "solv-protocol-solvbtc-bbn": "bridged",
};

function classifySector(token) {
  const curated = SECTOR_MAP[token.id];
  if (curated) return curated;
  const id = token.id || "";
  const symbol = (token.symbol || "").toLowerCase();
  // Heuristics for tokens outside the curated map (checked in safe order).
  if (id.includes("xstock") || id.includes("tokenized") || id.includes("tokenised")) return "rwa";
  if (id.includes("staked-sol")) return "sol";
  if (id.includes("bridged")) return "bridged";
  if (id.startsWith("wrapped-") && /(btc|bitcoin|ethereum|xrp|eth)/.test(id)) return "bridged";
  if (/(usd|eur|chf|gbp)/.test(symbol) && token.price > 0.8 && token.price < 1.25) return "stable";
  if (id.includes("meme")) return "meme";
  return "other";
}

/* ------------------------------------------------------------------ */
/* Utilities                                                           */
/* ------------------------------------------------------------------ */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fmtUsd(v, digits) {
  if (v == null || !isFinite(v)) return "—";
  const abs = Math.abs(v);
  const scaled = (div, suffix) => {
    const n = v / div;
    const d = digits != null ? digits : (Math.abs(n) >= 100 ? 1 : 2);
    return "$" + n.toFixed(d) + suffix;
  };
  if (abs >= 1e12) return scaled(1e12, "T");
  if (abs >= 1e9) return scaled(1e9, "B");
  if (abs >= 1e6) return scaled(1e6, "M");
  if (abs >= 1e3) return scaled(1e3, "K");
  return "$" + v.toFixed(digits == null ? 2 : digits);
}

function fmtPrice(v) {
  if (v == null || !isFinite(v)) return "—";
  if (v >= 1000) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (v >= 1) return "$" + v.toFixed(2);
  if (v >= 0.01) return "$" + v.toFixed(4);
  if (v > 0) {
    // Sub-cent prices: keep 3 significant figures, e.g. $0.00000189.
    const s = v.toPrecision(3);
    return "$" + (s.includes("e") ? v.toFixed(10).replace(/0+$/, "").replace(/\.$/, "") : s);
  }
  return "$0";
}

function fmtPct(v, digits) {
  if (v == null || !isFinite(v)) return "—";
  const d = digits == null ? 2 : digits;
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return sign + Math.abs(v).toFixed(d) + "%";
}

function pctClass(v) {
  if (v == null || !isFinite(v) || Math.abs(v) < 0.005) return "pct-flat";
  return v > 0 ? "pct-up" : "pct-down";
}

function pctHtml(v, digits) {
  return `<span class="pct ${pctClass(v)}">${fmtPct(v, digits)}</span>`;
}

function fmtSupply(v) {
  if (v == null || !isFinite(v)) return "—";
  if (v >= 1e12) return (v / 1e12).toFixed(2) + "T";
  if (v >= 1e9) return (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(2) + "K";
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function shortAddr(addr) {
  if (!addr || addr.length < 10) return addr || "";
  return addr.slice(0, 4) + "…" + addr.slice(-4);
}

let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/* Token icon with letter fallback (CoinGecko image URLs are data, may 404). */
function tokenIconHtml(token, sizeClass) {
  const letter = esc((token.symbol || token.name || "?").slice(0, 1).toUpperCase());
  const cls = sizeClass || "token-icon";
  if (!token.image) return `<span class="token-icon-fallback ${cls === "detail-icon" ? "detail-icon" : ""}">${letter}</span>`;
  return `<img class="${cls}" src="${esc(token.image)}" alt="" loading="lazy"
    onerror="this.outerHTML='<span class=&quot;token-icon-fallback&quot;>${letter}</span>'">`;
}

/* Inline SVG sparkline from an array of prices. */
let sparkSeq = 0;
function sparklineSvg(prices, width, height) {
  if (!prices || prices.length < 2) return "";
  const w = width || 120, h = height || 36, pad = 2;
  const min = Math.min(...prices), max = Math.max(...prices);
  const range = max - min || 1;
  const stepX = (w - pad * 2) / (prices.length - 1);
  const pts = prices.map((p, i) => [
    (pad + i * stepX).toFixed(1),
    (h - pad - ((p - min) / range) * (h - pad * 2)).toFixed(1),
  ]);
  const up = prices[prices.length - 1] >= prices[0];
  const color = up ? "#16c784" : "#ea3943";
  const gid = "spark" + (++sparkSeq);
  const line = pts.map((p) => p.join(",")).join(" ");
  const area = `${pad},${h - 1} ${line} ${w - pad},${h - 1}`;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity="0.32"></stop>
      <stop offset="1" stop-color="${color}" stop-opacity="0"></stop>
    </linearGradient></defs>
    <polygon points="${area}" fill="url(#${gid})"></polygon>
    <polyline points="${line}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"></polyline>
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* API layer with localStorage cache                                   */
/* ------------------------------------------------------------------ */
function getApiKey() {
  try { return localStorage.getItem(CACHE_PREFIX + "api-key") || ""; } catch (e) { return ""; }
}

function cacheRead(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== "number" || !("data" in parsed)) return null;
    return parsed;
  } catch (e) { return null; }
}

function cacheWrite(key, data) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
  } catch (e) { /* quota or privacy mode: caching is best-effort */ }
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Fetch JSON from CoinGecko with cache.
 * Returns { data, ts, stale } — stale=true when served from expired cache
 * because the live request failed. Throws ApiError when nothing is usable.
 */
async function apiGet(path, cacheKey, ttl, opts) {
  const force = opts && opts.force;
  const cached = cacheRead(cacheKey);
  if (!force && cached && Date.now() - cached.ts < ttl) {
    return { data: cached.data, ts: cached.ts, stale: false };
  }
  const headers = { "accept": "application/json" };
  const key = getApiKey();
  if (key) headers["x-cg-demo-api-key"] = key;
  let res;
  try {
    res = await fetch(API_BASE + path, { headers });
  } catch (networkErr) {
    if (cached) return { data: cached.data, ts: cached.ts, stale: true };
    throw new ApiError(0, "Network error — could not reach the CoinGecko API.");
  }
  if (!res.ok) {
    if (cached && res.status !== 404) return { data: cached.data, ts: cached.ts, stale: true };
    if (res.status === 429) {
      throw new ApiError(429, "CoinGecko rate limit reached. Wait about a minute, or add a free Demo API key (top right) for higher limits.");
    }
    if (res.status === 404) throw new ApiError(404, "Not found on CoinGecko.");
    if (res.status === 401 || res.status === 403) {
      throw new ApiError(res.status, "CoinGecko rejected the request (HTTP " + res.status + "). If you saved a Demo API key, check that it is valid.");
    }
    throw new ApiError(res.status, "CoinGecko API error (HTTP " + res.status + ").");
  }
  const data = await res.json();
  const trimmed = opts && opts.trim ? opts.trim(data) : data;
  cacheWrite(cacheKey, trimmed);
  return { data: trimmed, ts: Date.now(), stale: false };
}

/* Trim the heavy markets payload before caching: keep only used fields and
 * downsample 7d sparklines from ~168 to ~56 points. */
function trimMarkets(rows) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((r) => {
    const spark = r.sparkline_in_7d && Array.isArray(r.sparkline_in_7d.price)
      ? r.sparkline_in_7d.price.filter((_, i) => i % 3 === 0 || i === r.sparkline_in_7d.price.length - 1)
          .map((p) => Number(p.toPrecision(6)))
      : [];
    return {
      id: r.id,
      symbol: r.symbol,
      name: r.name,
      image: r.image,
      price: r.current_price,
      mcap: r.market_cap,
      mcapRank: r.market_cap_rank,
      volume: r.total_volume,
      change24h: r.price_change_percentage_24h_in_currency != null
        ? r.price_change_percentage_24h_in_currency : r.price_change_percentage_24h,
      change7d: r.price_change_percentage_7d_in_currency,
      mcapChange24h: r.market_cap_change_percentage_24h,
      high24h: r.high_24h,
      low24h: r.low_24h,
      ath: r.ath,
      athChangePct: r.ath_change_percentage,
      circulatingSupply: r.circulating_supply,
      totalSupply: r.total_supply,
      fdv: r.fully_diluted_valuation,
      spark,
    };
  });
}

function trimCategories(rows) {
  if (!Array.isArray(rows)) return rows;
  return rows
    .filter((c) => c.id === "solana-meme-coins" || c.id === "token-2022" || c.id === "solana-ecosystem")
    .map((c) => ({
      id: c.id, name: c.name, marketCap: c.market_cap,
      marketCapChange24h: c.market_cap_change_24h, volume24h: c.volume_24h,
    }));
}

function trimGlobal(payload) {
  const d = payload && payload.data ? payload.data : {};
  return {
    totalMcap: d.total_market_cap ? d.total_market_cap.usd : null,
    totalVolume: d.total_volume ? d.total_volume.usd : null,
    mcapChange24h: d.market_cap_change_percentage_24h_usd,
    btcDominance: d.market_cap_percentage ? d.market_cap_percentage.btc : null,
    ethDominance: d.market_cap_percentage ? d.market_cap_percentage.eth : null,
    activeCryptos: d.active_cryptocurrencies,
  };
}

/* ------------------------------------------------------------------ */
/* State + aggregation                                                 */
/* ------------------------------------------------------------------ */
const state = {
  tokens: [],          // classified market rows
  sectors: {},         // key -> aggregate
  totals: null,        // ecosystem / native aggregates
  global: null,
  categories: [],
  sol: null,
  updatedTs: null,
  stale: false,
  brief: { full: "", x: "" },
  table: { search: "", sector: "all", sortKey: "mcap", sortDir: -1, showAll: false },
};

function aggregate(rows) {
  let mcap = 0, volume = 0, prevMcap = 0, count = 0;
  for (const r of rows) {
    if (r.mcap == null) continue;
    mcap += r.mcap;
    volume += r.volume || 0;
    count += 1;
    const pct = r.mcapChange24h;
    // Implied market cap 24h ago, so the aggregate change is cap-weighted.
    prevMcap += (pct != null && isFinite(pct) && pct > -100) ? r.mcap / (1 + pct / 100) : r.mcap;
  }
  return {
    mcap, volume, count,
    change24h: prevMcap > 0 ? ((mcap - prevMcap) / prevMcap) * 100 : null,
  };
}

function processMarkets(rows) {
  state.tokens = rows.map((r, i) => ({
    ...r,
    categoryRank: i + 1,
    sector: classifySector(r),
  }));

  const bySector = {};
  for (const key of Object.keys(SECTORS)) bySector[key] = [];
  for (const t of state.tokens) bySector[t.sector].push(t);

  const nativeRows = state.tokens.filter((t) => SECTORS[t.sector].native);
  const native = aggregate(nativeRows);
  const ecosystem = aggregate(state.tokens);
  const stable = aggregate(bySector.stable);
  const bridged = aggregate(bySector.bridged);

  state.sectors = {};
  for (const key of Object.keys(SECTORS)) {
    const agg = aggregate(bySector[key]);
    const top = bySector[key].slice().sort((a, b) => (b.mcap || 0) - (a.mcap || 0))[0] || null;
    state.sectors[key] = {
      key,
      ...agg,
      shareOfNative: native.mcap > 0 ? (agg.mcap / native.mcap) * 100 : 0,
      shareOfEcosystem: ecosystem.mcap > 0 ? (agg.mcap / ecosystem.mcap) * 100 : 0,
      volumeShareOfNative: native.volume > 0 ? (agg.volume / native.volume) * 100 : 0,
      relativeStrength: (agg.change24h != null && native.change24h != null)
        ? agg.change24h - native.change24h : null,
      topToken: top,
    };
  }

  const classifiedNative = native.mcap - (state.sectors.other ? state.sectors.other.mcap : 0);
  state.totals = {
    ecosystem, native, stable, bridged,
    classifiedShare: native.mcap > 0 ? (classifiedNative / native.mcap) * 100 : 0,
    turnover: native.mcap > 0 ? (native.volume / native.mcap) * 100 : null,
  };
  state.sol = state.tokens.find((t) => t.id === "solana") || null;
}

function movers() {
  const eligible = state.tokens.filter((t) =>
    SECTORS[t.sector].native &&
    t.change24h != null && isFinite(t.change24h) &&
    (t.volume || 0) > 500e3 &&
    (t.mcap || 0) > 25e6);
  const sorted = eligible.slice().sort((a, b) => b.change24h - a.change24h);
  return {
    gainers: sorted.filter((t) => t.change24h > 0).slice(0, 5),
    losers: sorted.filter((t) => t.change24h < 0).slice(-5).reverse(),
  };
}

/* ------------------------------------------------------------------ */
/* Rendering: overview, sectors, movers, brief                         */
/* ------------------------------------------------------------------ */
function setStat(id, valueHtml, subHtml) {
  const card = document.getElementById(id);
  if (!card) return;
  card.querySelector('[data-field="value"]').innerHTML = valueHtml;
  if (subHtml != null) card.querySelector('[data-field="sub"]').innerHTML = subHtml;
}

function renderHero() {
  const { totals, sol, global } = state;
  if (sol) {
    setStat("statSol", fmtPrice(sol.price),
      `${pctHtml(sol.change24h)} <span>24h</span> · ${pctHtml(sol.change7d)} <span>7d</span> · mcap ${fmtUsd(sol.mcap)}`);
    const sparkEl = $("#statSol").querySelector('[data-field="spark"]');
    sparkEl.innerHTML = sparklineSvg(sol.spark, 260, 34);
  }
  if (totals) {
    setStat("statNative", fmtUsd(totals.native.mcap),
      `${pctHtml(totals.native.change24h)} <span>24h</span> · ${totals.native.count} native tokens tracked`);
    setStat("statEcosystem", fmtUsd(totals.ecosystem.mcap),
      `${pctHtml(totals.ecosystem.change24h)} <span>24h</span> · incl. ${fmtUsd(totals.stable.mcap)} stablecoins`);
    setStat("statVolume", fmtUsd(totals.native.volume),
      totals.turnover != null
        ? `${totals.turnover.toFixed(1)}% of native market cap in 24h`
        : "Native tokens only");
  }
  if (global && global.totalMcap) {
    const solShare = sol && sol.mcap ? (sol.mcap / global.totalMcap) * 100 : null;
    setStat("statGlobal", fmtUsd(global.totalMcap),
      `${pctHtml(global.mcapChange24h)} <span>24h</span> · BTC dom ${global.btcDominance != null ? global.btcDominance.toFixed(1) + "%" : "—"}` +
      (solShare != null ? ` · SOL ${solShare.toFixed(2)}% of global` : ""));
  }
}

function renderSectors() {
  const wrap = $("#sectorList");
  const rows = NATIVE_SECTOR_KEYS
    .map((k) => state.sectors[k])
    .filter((s) => s && s.count > 0)
    .sort((a, b) => {
      if (a.key === "other") return 1;
      if (b.key === "other") return -1;
      return (b.relativeStrength || 0) - (a.relativeStrength || 0);
    });
  const maxShare = Math.max(...rows.map((s) => s.shareOfNative), 1);

  wrap.innerHTML = rows.map((s) => {
    const meta = SECTORS[s.key];
    const rs = s.relativeStrength;
    const rsText = rs == null ? "" :
      `${rs >= 0 ? "+" : "-"}${Math.abs(rs).toFixed(2)} pts vs native`;
    const topText = s.topToken
      ? `Top: ${esc(s.topToken.symbol.toUpperCase())} ${fmtUsd(s.topToken.mcap)}`
      : "";
    return `<div class="sector-row${s.key === "other" ? " is-other" : ""}">
      <div class="sector-name"><span class="sector-dot" style="background:${meta.color}"></span>${esc(meta.label)}</div>
      <div class="sector-bar-wrap">
        <div class="sector-bar-track"><div class="sector-bar" style="width:${Math.max((s.shareOfNative / maxShare) * 100, 1.5)}%;background:${meta.color}"></div></div>
        <div class="sector-detail">${fmtUsd(s.mcap)} · ${s.count} tokens · vol ${fmtUsd(s.volume)}${topText ? " · " + topText : ""}</div>
      </div>
      <div class="sector-nums">
        <div class="sector-share">${s.shareOfNative.toFixed(1)}%</div>
        <div class="sector-change">${pctHtml(s.change24h)} <span class="sector-rs">${rsText}</span></div>
      </div>
    </div>`;
  }).join("");

  const t = state.totals;
  const memeCat = state.categories.find((c) => c.id === "solana-meme-coins");
  const memeSector = state.sectors.meme;
  let footnote = `Rotation shares use native market cap (${fmtUsd(t.native.mcap)}). ` +
    `Excluded from native: ${fmtUsd(t.stable.mcap)} stablecoins and ${fmtUsd(t.bridged.mcap)} bridged/multi-chain majors ` +
    `that CoinGecko's Solana category also tracks. Sector classification covers ${t.classifiedShare.toFixed(1)}% of native market cap; the rest is "Other".`;
  if (memeCat && memeCat.marketCap && memeSector) {
    footnote += ` Cross-check: CoinGecko's own Solana Meme category is ${fmtUsd(memeCat.marketCap)} (${fmtPct(memeCat.marketCapChange24h)} 24h) vs ${fmtUsd(memeSector.mcap)} classified here from the top 250.`;
  }
  $("#sectorFootnote").textContent = footnote;
}

function moverRowHtml(token, rank) {
  return `<button class="mover-row" type="button" data-token-id="${esc(token.id)}">
    <span class="mover-rank">${rank}</span>
    <span class="token-id">${tokenIconHtml(token)}
      <span><span class="token-name">${esc(token.name)}</span>
      <span class="token-symbol">${esc(token.symbol)}</span></span>
    </span>
    <span>${sparklineSvg(token.spark, 84, 28)}</span>
    <span class="mover-nums">
      <span class="pct ${pctClass(token.change24h)}" style="font-size:16px">${fmtPct(token.change24h)}</span><br>
      <span class="mover-price">${fmtPrice(token.price)} · vol ${fmtUsd(token.volume)}</span>
    </span>
  </button>`;
}

function renderMovers() {
  const { gainers, losers } = movers();
  $("#gainersList").innerHTML = gainers.length
    ? gainers.map((t, i) => moverRowHtml(t, i + 1)).join("")
    : `<div class="empty-note">No native token with meaningful volume is up in the last 24h.</div>`;
  $("#losersList").innerHTML = losers.length
    ? losers.map((t, i) => moverRowHtml(t, i + 1)).join("")
    : `<div class="empty-note">No native token with meaningful volume is down in the last 24h.</div>`;
}

/* Daily brief: every number below comes from the live aggregates above. */
function buildBrief() {
  const t = state.totals, sol = state.sol;
  if (!t || !sol) return { full: "", x: "" };

  // Lead/lag among non-SOL sectors: SOL & LST is most of native cap, so its
  // own move is already the headline; rotation is about the rest.
  const ranked = NATIVE_SECTOR_KEYS
    .filter((k) => k !== "other" && k !== "sol")
    .map((k) => state.sectors[k])
    .filter((s) => s && s.count > 0 && s.relativeStrength != null)
    .sort((a, b) => b.relativeStrength - a.relativeStrength);
  const lead = ranked[0], lag = ranked[ranked.length - 1];
  const { gainers, losers } = movers();
  const topMover = gainers[0] || losers[0] || null;

  // Where is trading concentrated relative to size? (Ignore tiny sectors.)
  const activity = ranked
    .filter((s) => s.volumeShareOfNative >= 3 && s.shareOfNative > 0)
    .map((s) => ({ s, ratio: s.volumeShareOfNative / s.shareOfNative }))
    .sort((a, b) => b.ratio - a.ratio)[0];

  const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const nativeTxt = fmtUsd(t.native.mcap);
  const nativePct = fmtPct(t.native.change24h, 1);
  const solTxt = fmtPrice(sol.price);
  const solPct = fmtPct(sol.change24h, 1);

  let full = `Solana-native market cap is ${nativeTxt} (${nativePct} in 24h) with SOL at ${solTxt} (${solPct}).`;
  if (lead && lag && lead.key !== lag.key) {
    full += ` ${SECTORS[lead.key].label} leads rotation at ${fmtPct(lead.change24h, 1)}` +
      ` (${lead.shareOfNative.toFixed(1)}% of native cap), while ${SECTORS[lag.key].label} lags at ${fmtPct(lag.change24h, 1)}.`;
  }
  if (topMover) {
    const sym = topMover.symbol.toUpperCase();
    const moverName = topMover.name.toLowerCase() === sym.toLowerCase()
      ? sym : `${topMover.name} (${sym})`;
    full += ` ${moverName} is the top mover, ` +
      `${fmtPct(topMover.change24h, 1)} on ${fmtUsd(topMover.volume)} volume.`;
  }
  if (activity && activity.ratio >= 1.4) {
    full += ` Trading is concentrated in ${SECTORS[activity.s.key].label}: ` +
      `${activity.s.volumeShareOfNative.toFixed(1)}% of native volume vs ${activity.s.shareOfNative.toFixed(1)}% of native cap.`;
  } else if (t.turnover != null) {
    full += ` Native turnover is ${t.turnover.toFixed(1)}% of market cap in 24h.`;
  }
  if (state.global && state.global.btcDominance != null) {
    full += ` BTC dominance sits at ${state.global.btcDominance.toFixed(1)}%.`;
  }

  // Compact X version, trimmed to fit 280 characters.
  const parts = [
    `Solana Pulse ${dateStr}: native mcap ${nativeTxt} (${nativePct} 24h), SOL ${solTxt} (${solPct}).`,
  ];
  if (lead && lag && lead.key !== lag.key) {
    parts.push(`${SECTORS[lead.key].short} leads rotation (${fmtPct(lead.change24h, 1)}), ${SECTORS[lag.key].short} lags (${fmtPct(lag.change24h, 1)}).`);
  }
  if (topMover) parts.push(`Top mover: ${topMover.symbol.toUpperCase()} ${fmtPct(topMover.change24h, 1)}.`);
  parts.push("Data by @CoinGecko #Solana");
  let x = parts.join(" ");
  while (x.length > 280 && parts.length > 2) {
    parts.splice(parts.length - 2, 1); // drop mover/lag segment, keep attribution
    x = parts.join(" ");
  }
  if (x.length > 280) x = x.slice(0, 277).trimEnd() + "…";

  return { full, x };
}

function renderBrief() {
  state.brief = buildBrief();
  const textEl = $("#briefText");
  const copyBtn = $("#copyBriefBtn");
  const shareBtn = $("#shareXBtn");
  if (!state.brief.full) {
    textEl.textContent = "Brief unavailable until market data loads.";
    copyBtn.disabled = true;
    shareBtn.setAttribute("aria-disabled", "true");
    $("#briefMeta").textContent = "";
    $("#briefChars").textContent = "";
    return;
  }
  // Bold the headline numbers without injecting unescaped data.
  textEl.innerHTML = esc(state.brief.full)
    .replace(/(\$[\d.,]+[TBMK]?)/g, "<strong>$1</strong>")
    .replace(/([+-]\d+(?:\.\d+)?%)/g, "<strong>$1</strong>");
  copyBtn.disabled = false;
  shareBtn.href = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(state.brief.x);
  shareBtn.removeAttribute("aria-disabled");
  $("#briefMeta").textContent = state.updatedTs
    ? `Generated ${fmtTime(state.updatedTs)} from live CoinGecko data`
    : "";
  $("#briefChars").textContent = `X version: ${state.brief.x.length}/280 chars`;
}

/* ------------------------------------------------------------------ */
/* Token table                                                         */
/* ------------------------------------------------------------------ */
function renderSectorChips() {
  const wrap = $("#sectorChips");
  const chips = [{ key: "all", label: "All sectors" }]
    .concat(Object.keys(SECTORS).map((k) => ({ key: k, label: SECTORS[k].short })));
  wrap.innerHTML = chips.map((c) =>
    `<button type="button" class="chip${state.table.sector === c.key ? " is-active" : ""}" data-sector="${c.key}">${esc(c.label)}</button>`
  ).join("");
}

function filteredTokens() {
  const { search, sector, sortKey, sortDir } = state.table;
  const q = search.trim().toLowerCase();
  let rows = state.tokens.filter((t) => {
    if (sector !== "all" && t.sector !== sector) return false;
    if (q && !(t.name.toLowerCase().includes(q) || t.symbol.toLowerCase().includes(q))) return false;
    return true;
  });
  const val = (t) => {
    const v = t[sortKey];
    return v == null || !isFinite(v) ? -Infinity : v;
  };
  // sortDir -1 = descending (largest first), +1 = ascending.
  rows.sort((a, b) => (val(b) - val(a)) * (sortDir === -1 ? 1 : -1));
  return rows;
}

function renderTable() {
  const body = $("#tokenTableBody");
  const rows = filteredTokens();
  const visible = state.table.showAll ? rows : rows.slice(0, TABLE_PAGE_SIZE);

  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="9" class="table-empty">No tokens match this filter.</td></tr>`;
  } else {
    body.innerHTML = visible.map((t) => `<tr data-token-id="${esc(t.id)}" tabindex="0">
      <td class="col-rank">${t.categoryRank}</td>
      <td><span class="token-id">${tokenIconHtml(t)}
        <span><span class="token-name">${esc(t.name)}</span>
        <span class="token-symbol">${esc(t.symbol)}</span></span></span></td>
      <td><span class="sector-badge" style="border-color:${SECTORS[t.sector].color}55;color:${SECTORS[t.sector].color}">${esc(SECTORS[t.sector].short)}</span></td>
      <td class="num">${fmtPrice(t.price)}</td>
      <td class="num">${pctHtml(t.change24h)}</td>
      <td class="num">${pctHtml(t.change7d)}</td>
      <td class="num">${fmtUsd(t.mcap)}</td>
      <td class="num">${fmtUsd(t.volume)}</td>
      <td class="col-spark">${sparklineSvg(t.spark, 120, 32)}</td>
    </tr>`).join("");
  }

  $("#tableCount").textContent = rows.length
    ? `Showing ${visible.length} of ${rows.length} tokens`
    : "";
  const toggle = $("#tableToggleBtn");
  if (rows.length > TABLE_PAGE_SIZE) {
    toggle.hidden = false;
    toggle.textContent = state.table.showAll ? `Show top ${TABLE_PAGE_SIZE}` : `Show all ${rows.length}`;
  } else {
    toggle.hidden = true;
  }

  // Reflect sort state in headers.
  $$("#tokenTable th.sortable").forEach((th) => {
    th.classList.remove("sorted-desc", "sorted-asc");
    if (th.dataset.sort === state.table.sortKey) {
      th.classList.add(state.table.sortDir === -1 ? "sorted-desc" : "sorted-asc");
    }
  });
}

/* ------------------------------------------------------------------ */
/* Token detail modal + chart                                          */
/* ------------------------------------------------------------------ */
const detailState = { id: null, days: 7, points: [] };

function trimCoin(d) {
  if (!d || !d.id) return d;
  const md = d.market_data || {};
  const usd = (o) => (o && typeof o === "object" ? o.usd : null);
  let desc = (d.description && d.description.en) || "";
  desc = desc.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (desc.length > 700) desc = desc.slice(0, 700).trimEnd() + "…";
  return {
    id: d.id, symbol: d.symbol, name: d.name,
    image: d.image ? (d.image.large || d.image.small) : null,
    solanaContract: d.platforms ? (d.platforms.solana || null) : null,
    categories: Array.isArray(d.categories) ? d.categories.filter(Boolean) : [],
    description: desc,
    homepage: d.links && Array.isArray(d.links.homepage) ? (d.links.homepage.find(Boolean) || null) : null,
    price: usd(md.current_price),
    mcap: usd(md.market_cap),
    volume: usd(md.total_volume),
    fdv: usd(md.fully_diluted_valuation),
    high24h: usd(md.high_24h),
    low24h: usd(md.low_24h),
    ath: usd(md.ath),
    athChangePct: md.ath_change_percentage ? md.ath_change_percentage.usd : null,
    circulatingSupply: md.circulating_supply,
    totalSupply: md.total_supply,
    change24h: md.price_change_percentage_24h,
    change7d: md.price_change_percentage_7d,
    change30d: md.price_change_percentage_30d,
  };
}

function detailStatHtml(k, v) {
  return `<div class="detail-stat"><div class="k">${esc(k)}</div><div class="v">${v}</div></div>`;
}

async function openTokenDetail(id) {
  const seed = state.tokens.find((t) => t.id === id) || null;
  detailState.id = id;
  detailState.days = 7;
  detailState.points = [];

  const modal = $("#tokenModal");
  const content = $("#modalContent");
  modal.hidden = false;
  document.body.style.overflow = "hidden";

  const name = seed ? seed.name : id;
  const symbol = seed ? seed.symbol : "";
  content.innerHTML = `
    <div class="detail-head">
      ${seed ? tokenIconHtml(seed, "detail-icon") : ""}
      <div>
        <span class="detail-title" id="modalTitle">${esc(name)}</span>
        <span class="detail-symbol">${esc(symbol)}</span>
        ${seed ? `<span class="sector-badge" style="border-color:${SECTORS[seed.sector].color}55;color:${SECTORS[seed.sector].color}">${esc(SECTORS[seed.sector].label)}</span>` : ""}
      </div>
    </div>
    <div class="detail-price-row">
      <span class="detail-price" id="detailPrice">${seed ? fmtPrice(seed.price) : "—"}</span>
      <span class="detail-changes" id="detailChanges">
        ${seed ? `<span>24h ${pctHtml(seed.change24h)}</span><span>7d ${pctHtml(seed.change7d)}</span>` : ""}
      </span>
    </div>
    <div class="chart-wrap">
      <div class="chart-toolbar">
        <div class="range-btns" role="group" aria-label="Chart range">
          <button type="button" class="range-btn" data-days="1">24h</button>
          <button type="button" class="range-btn is-active" data-days="7">7d</button>
          <button type="button" class="range-btn" data-days="30">30d</button>
        </div>
        <span id="chartRangeInfo" class="card-head-note"></span>
      </div>
      <div class="chart-box" id="chartBox"><div class="chart-msg">Loading price chart…</div></div>
    </div>
    <div class="detail-grid" id="detailGrid"></div>
    <div id="detailContract"></div>
    <div class="detail-links" id="detailLinks"></div>
    <p class="detail-desc" id="detailDesc"></p>
    <p class="attribution">Data by <a href="https://www.coingecko.com" target="_blank" rel="noopener noreferrer">CoinGecko</a></p>`;

  $("#modalClose").focus();
  loadChart(id, detailState.days);

  // Coin detail: contract address, stats, description (cached 10 min).
  try {
    const { data: coin } = await apiGet(
      `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
      "coin:" + id, TTL.coin, { trim: trimCoin });
    if (detailState.id !== id) return; // user opened another token meanwhile
    renderDetailCoin(coin, seed);
  } catch (err) {
    if (detailState.id !== id) return;
    if (seed) {
      renderDetailCoin({
        id, symbol: seed.symbol, name: seed.name, image: seed.image,
        solanaContract: null, categories: [], description: "", homepage: null,
        price: seed.price, mcap: seed.mcap, volume: seed.volume, fdv: seed.fdv,
        high24h: seed.high24h, low24h: seed.low24h, ath: seed.ath,
        athChangePct: seed.athChangePct, circulatingSupply: seed.circulatingSupply,
        totalSupply: seed.totalSupply, change24h: seed.change24h,
        change7d: seed.change7d, change30d: null,
      }, seed, err.message);
    } else {
      $("#detailDesc").textContent = "Could not load token details: " + err.message;
    }
  }
}

function renderDetailCoin(coin, seed, warning) {
  const title = $("#modalTitle");
  if (title && coin.name) title.textContent = coin.name;
  if (coin.price != null) $("#detailPrice").textContent = fmtPrice(coin.price);
  $("#detailChanges").innerHTML =
    `<span>24h ${pctHtml(coin.change24h)}</span>` +
    `<span>7d ${pctHtml(coin.change7d)}</span>` +
    (coin.change30d != null ? `<span>30d ${pctHtml(coin.change30d)}</span>` : "");

  $("#detailGrid").innerHTML = [
    detailStatHtml("Market cap", fmtUsd(coin.mcap)),
    detailStatHtml("Volume 24h", fmtUsd(coin.volume)),
    detailStatHtml("Fully diluted val.", fmtUsd(coin.fdv)),
    detailStatHtml("Circulating supply", fmtSupply(coin.circulatingSupply) + (coin.symbol ? " " + esc(coin.symbol.toUpperCase()) : "")),
    detailStatHtml("Total supply", fmtSupply(coin.totalSupply)),
    detailStatHtml("All-time high", fmtPrice(coin.ath) + (coin.athChangePct != null ? ` <span class="pct ${pctClass(coin.athChangePct)}">(${fmtPct(coin.athChangePct, 1)})</span>` : "")),
    detailStatHtml("24h high", fmtPrice(coin.high24h)),
    detailStatHtml("24h low", fmtPrice(coin.low24h)),
  ].join("");

  // Solana contract + explorer / DEX links.
  let contract = coin.solanaContract;
  let contractLabel = "Solana contract";
  if (!contract && coin.id === "solana") {
    contract = "So11111111111111111111111111111111111111112";
    contractLabel = "Wrapped SOL mint";
  }
  const contractEl = $("#detailContract");
  const linksEl = $("#detailLinks");
  if (contract) {
    contractEl.innerHTML = `<div class="contract-row">
      <span class="contract-label">${esc(contractLabel)}</span>
      <span class="contract-addr">${esc(contract)}</span>
      <button type="button" class="btn btn-ghost btn-small" id="copyContractBtn">Copy</button>
    </div>`;
    $("#copyContractBtn").addEventListener("click", () => copyText(contract, "Contract address copied"));
    linksEl.innerHTML = `
      <a class="btn btn-ghost" href="https://solscan.io/token/${encodeURIComponent(contract)}" target="_blank" rel="noopener noreferrer">View on Solscan</a>
      <a class="btn btn-ghost" href="https://jup.ag/swap/SOL-${encodeURIComponent(contract)}" target="_blank" rel="noopener noreferrer">Trade on Jupiter</a>
      <a class="btn btn-ghost" href="https://www.coingecko.com/en/coins/${encodeURIComponent(coin.id)}" target="_blank" rel="noopener noreferrer">CoinGecko page</a>
      ${coin.homepage ? `<a class="btn btn-ghost" href="${esc(coin.homepage)}" target="_blank" rel="noopener noreferrer">Website</a>` : ""}`;
  } else {
    contractEl.innerHTML = `<div class="contract-row"><span class="contract-label">Solana contract</span>
      <span style="color:var(--text-2)">Not listed on CoinGecko for this token.</span></div>`;
    linksEl.innerHTML = `
      <a class="btn btn-ghost" href="https://www.coingecko.com/en/coins/${encodeURIComponent(coin.id)}" target="_blank" rel="noopener noreferrer">CoinGecko page</a>
      ${coin.homepage ? `<a class="btn btn-ghost" href="${esc(coin.homepage)}" target="_blank" rel="noopener noreferrer">Website</a>` : ""}`;
  }

  const descEl = $("#detailDesc");
  descEl.textContent = coin.description || "";
  if (warning) {
    descEl.textContent = (coin.description ? coin.description + " " : "") +
      "(Live detail refresh failed: " + warning + " Showing table data.)";
  }
}

async function loadChart(id, days) {
  const box = $("#chartBox");
  if (!box) return;
  box.innerHTML = `<div class="chart-msg">Loading price chart…</div>`;
  try {
    const { data } = await apiGet(
      `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`,
      `chart:${id}:${days}`, TTL.chart,
      { trim: (d) => ({ prices: (d && d.prices) || [] }) });
    if (detailState.id !== id || detailState.days !== days) return;
    const points = (data.prices || []).filter((p) => Array.isArray(p) && isFinite(p[1]));
    detailState.points = points;
    drawChart(points, days);
  } catch (err) {
    if (detailState.id !== id || detailState.days !== days) return;
    box.innerHTML = `<div class="chart-msg">Could not load the price chart.<br>${esc(err.message)}<br><br>
      <button type="button" class="btn btn-ghost btn-small" id="chartRetryBtn">Retry</button></div>`;
    const retry = $("#chartRetryBtn");
    if (retry) retry.addEventListener("click", () => loadChart(id, days));
  }
}

function drawChart(points, days) {
  const box = $("#chartBox");
  const info = $("#chartRangeInfo");
  if (!points.length) {
    box.innerHTML = `<div class="chart-msg">No price history returned for this range.</div>`;
    if (info) info.textContent = "";
    return;
  }
  const W = 720, H = 260, padL = 6, padR = 6, padT = 16, padB = 28;
  const prices = points.map((p) => p[1]);
  const min = Math.min(...prices), max = Math.max(...prices);
  const range = max - min || max * 0.01 || 1;
  const x = (i) => padL + (i / (points.length - 1)) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - min) / range) * (H - padT - padB);
  const changePct = prices[0] ? ((prices[prices.length - 1] - prices[0]) / prices[0]) * 100 : null;
  const color = changePct != null && changePct < 0 ? "#ea3943" : "#16c784";

  const linePts = points.map((p, i) => `${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const areaPts = `${padL},${H - padB} ${linePts} ${W - padR},${H - padB}`;
  const grid = [0.25, 0.5, 0.75].map((f) => {
    const gy = padT + f * (H - padT - padB);
    return `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="rgba(255,255,255,0.06)" stroke-width="1"></line>`;
  }).join("");
  const fmtDate = (ts) => new Date(ts).toLocaleDateString("en-US",
    days <= 1 ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric" });
  const mid = points[Math.floor(points.length / 2)];

  box.innerHTML = `
    <svg id="detailChartSvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price chart">
      <defs><linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${color}" stop-opacity="0.30"></stop>
        <stop offset="1" stop-color="${color}" stop-opacity="0"></stop>
      </linearGradient></defs>
      ${grid}
      <polygon points="${areaPts}" fill="url(#chartGrad)"></polygon>
      <polyline points="${linePts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>
      <line id="chartHoverLine" y1="${padT}" y2="${H - padB}" stroke="rgba(255,255,255,0.35)" stroke-width="1" hidden></line>
      <circle id="chartHoverDot" r="4" fill="${color}" stroke="#0a0d13" stroke-width="2" hidden></circle>
      <text x="${padL}" y="${H - 8}" fill="#64718a" font-size="11.5">${esc(fmtDate(points[0][0]))}</text>
      <text x="${W / 2}" y="${H - 8}" fill="#64718a" font-size="11.5" text-anchor="middle">${esc(fmtDate(mid[0]))}</text>
      <text x="${W - padR}" y="${H - 8}" fill="#64718a" font-size="11.5" text-anchor="end">${esc(fmtDate(points[points.length - 1][0]))}</text>
      <rect id="chartOverlay" x="0" y="0" width="${W}" height="${H}" fill="transparent"></rect>
    </svg>
    <div class="chart-tooltip" id="chartTooltip" hidden></div>`;

  if (info) {
    info.innerHTML = `Range ${changePct != null ? pctHtml(changePct) : "—"} · High ${fmtPrice(max)} · Low ${fmtPrice(min)}`;
  }

  const svg = $("#detailChartSvg");
  const overlay = $("#chartOverlay");
  const hoverLine = $("#chartHoverLine");
  const hoverDot = $("#chartHoverDot");
  const tooltip = $("#chartTooltip");
  overlay.addEventListener("pointermove", (ev) => {
    const rect = svg.getBoundingClientRect();
    const relX = ((ev.clientX - rect.left) / rect.width) * W;
    let idx = Math.round(((relX - padL) / (W - padL - padR)) * (points.length - 1));
    idx = Math.max(0, Math.min(points.length - 1, idx));
    const [ts, price] = points[idx];
    hoverLine.setAttribute("x1", x(idx));
    hoverLine.setAttribute("x2", x(idx));
    hoverLine.removeAttribute("hidden");
    hoverDot.setAttribute("cx", x(idx));
    hoverDot.setAttribute("cy", y(price));
    hoverDot.removeAttribute("hidden");
    const when = new Date(ts).toLocaleString("en-US",
      { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    tooltip.innerHTML = `<strong>${fmtPrice(price)}</strong> · ${esc(when)}`;
    tooltip.style.left = (x(idx) / W) * 100 + "%";
    tooltip.style.top = (y(price) / H) * 100 + "%";
    tooltip.hidden = false;
  });
  overlay.addEventListener("pointerleave", () => {
    hoverLine.setAttribute("hidden", "");
    hoverDot.setAttribute("hidden", "");
    tooltip.hidden = true;
  });
}

function closeTokenDetail() {
  $("#tokenModal").hidden = true;
  document.body.style.overflow = "";
  detailState.id = null;
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(successMsg);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(successMsg);
    } catch (e2) {
      toast("Copy failed — select the text manually.");
    }
    ta.remove();
  }
}

/* ------------------------------------------------------------------ */
/* Contract lookup                                                     */
/* ------------------------------------------------------------------ */
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function lookupContract(address) {
  const result = $("#lookupResult");
  const btn = $("#lookupBtn");
  if (!BASE58_RE.test(address)) {
    result.innerHTML = `<div class="lookup-error">That does not look like a Solana address (base58, 32–44 characters). Check for typos and try again.</div>`;
    return;
  }
  btn.disabled = true;
  btn.textContent = "Looking up…";
  result.innerHTML = `<div class="lookup-loading">Querying CoinGecko for ${esc(shortAddr(address))}…</div>`;
  try {
    const { data: coin } = await apiGet(
      `/coins/solana/contract/${encodeURIComponent(address)}`,
      "contract:" + address, TTL.coin, { trim: trimCoin });
    const sector = classifySector({ id: coin.id, symbol: coin.symbol, price: coin.price });
    result.innerHTML = `<div class="lookup-card-inner">
      <span class="token-id">${tokenIconHtml(coin)}
        <span><span class="token-name" style="font-size:16px">${esc(coin.name)}</span>
        <span class="token-symbol">${esc(coin.symbol)}</span><br>
        <span class="sector-badge" style="border-color:${SECTORS[sector].color}55;color:${SECTORS[sector].color}">${esc(SECTORS[sector].label)}</span></span>
      </span>
      <span class="lookup-stats">
        <span class="lookup-stat"><span class="k">Price</span><br><span class="v">${fmtPrice(coin.price)}</span></span>
        <span class="lookup-stat"><span class="k">24h</span><br><span class="v">${pctHtml(coin.change24h)}</span></span>
        <span class="lookup-stat"><span class="k">Market cap</span><br><span class="v">${fmtUsd(coin.mcap)}</span></span>
        <span class="lookup-stat"><span class="k">Volume 24h</span><br><span class="v">${fmtUsd(coin.volume)}</span></span>
      </span>
      <span class="lookup-actions">
        <button type="button" class="btn btn-primary btn-small" data-token-id="${esc(coin.id)}">View detail</button>
        <a class="btn btn-ghost btn-small" href="https://solscan.io/token/${encodeURIComponent(address)}" target="_blank" rel="noopener noreferrer">Solscan</a>
        <a class="btn btn-ghost btn-small" href="https://jup.ag/swap/SOL-${encodeURIComponent(address)}" target="_blank" rel="noopener noreferrer">Jupiter</a>
      </span>
    </div>`;
  } catch (err) {
    if (err.status === 404) {
      result.innerHTML = `<div class="lookup-error">No token found on CoinGecko for <span class="contract-addr">${esc(address)}</span>. ` +
        `It may be unlisted or too new. You can still inspect it on ` +
        `<a href="https://solscan.io/token/${encodeURIComponent(address)}" target="_blank" rel="noopener noreferrer">Solscan</a>.</div>`;
    } else {
      result.innerHTML = `<div class="lookup-error">Lookup failed: ${esc(err.message)}</div>`;
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "Look up";
  }
}

/* ------------------------------------------------------------------ */
/* API key settings (optional, browser-only storage)                   */
/* ------------------------------------------------------------------ */
function updateApiKeyDot() {
  $("#apiKeyDot").hidden = !getApiKey();
}

function openApiKeyModal() {
  $("#apiKeyModal").hidden = false;
  document.body.style.overflow = "hidden";
  $("#apiKeyInput").value = getApiKey();
  $("#apiKeyStatus").textContent = getApiKey()
    ? "A Demo API key is saved in this browser and will be sent to CoinGecko."
    : "No key saved — using the keyless public API.";
  $("#apiKeyInput").focus();
}

function closeApiKeyModal() {
  $("#apiKeyModal").hidden = true;
  document.body.style.overflow = "";
}

/* ------------------------------------------------------------------ */
/* Phantom wallet (optional, graceful when absent)                     */
/* ------------------------------------------------------------------ */
let phantomPubkey = null;

function initPhantom() {
  const btn = $("#phantomBtn");
  if (!window.solana || !window.solana.isPhantom) return; // stay hidden
  btn.hidden = false;
  btn.addEventListener("click", connectPhantom);
}

async function connectPhantom() {
  const label = $("#phantomLabel");
  try {
    if (!phantomPubkey) {
      label.textContent = "Connecting…";
      const resp = await window.solana.connect();
      phantomPubkey = resp.publicKey.toString();
    }
    label.textContent = shortAddr(phantomPubkey) + " · …";
    const rpcRes = await fetch("https://api.mainnet-beta.solana.com", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [phantomPubkey] }),
    });
    const rpcJson = await rpcRes.json();
    const lamports = rpcJson && rpcJson.result ? rpcJson.result.value : null;
    label.textContent = lamports != null
      ? `${shortAddr(phantomPubkey)} · ${(lamports / 1e9).toFixed(3)} SOL`
      : shortAddr(phantomPubkey);
  } catch (err) {
    label.textContent = phantomPubkey ? shortAddr(phantomPubkey) : "Connect Phantom";
    toast("Phantom connection was not completed.");
  }
}

/* ------------------------------------------------------------------ */
/* Data loading                                                        */
/* ------------------------------------------------------------------ */
function showBanner(html, isStale) {
  const banner = $("#statusBanner");
  banner.className = "status-banner" + (isStale ? " is-stale" : "");
  banner.innerHTML = `<span>${html}</span>
    <button type="button" class="btn btn-ghost btn-small" id="bannerRetryBtn">Retry</button>`;
  banner.hidden = false;
  $("#bannerRetryBtn").addEventListener("click", () => loadData(true));
}

function hideBanner() {
  $("#statusBanner").hidden = true;
}

async function loadData(force) {
  const refreshBtn = $("#refreshBtn");
  const refreshIcon = refreshBtn.querySelector("svg");
  refreshBtn.disabled = true;
  if (refreshIcon) refreshIcon.classList.add("spinning");

  const marketsPath = "/coins/markets?vs_currency=usd&category=solana-ecosystem" +
    "&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=24h,7d";

  const [marketsRes, globalRes, categoriesRes] = await Promise.allSettled([
    apiGet(marketsPath, "markets", TTL.markets, { force, trim: trimMarkets }),
    apiGet("/global", "global", TTL.global, { force, trim: trimGlobal }),
    apiGet("/coins/categories", "categories", TTL.categories, { force, trim: trimCategories }),
  ]);

  refreshBtn.disabled = false;
  if (refreshIcon) refreshIcon.classList.remove("spinning");

  if (globalRes.status === "fulfilled") state.global = globalRes.value.data;
  if (categoriesRes.status === "fulfilled") state.categories = categoriesRes.value.data;

  if (marketsRes.status === "rejected") {
    const err = marketsRes.reason;
    showBanner(`<strong>Could not load market data.</strong> ${esc(err.message)}`, false);
    $("#briefText").textContent = "Brief unavailable — market data failed to load.";
    $("#tokenTableBody").innerHTML =
      `<tr><td colspan="9" class="table-empty">Market data failed to load. ${esc(err.message)}</td></tr>`;
    $("#sectorList").innerHTML = `<div class="empty-note">Sector data unavailable.</div>`;
    $("#gainersList").innerHTML = `<div class="empty-note">Unavailable.</div>`;
    $("#losersList").innerHTML = `<div class="empty-note">Unavailable.</div>`;
    return;
  }

  const { data: rows, ts, stale } = marketsRes.value;
  processMarkets(rows);
  state.updatedTs = ts;
  state.stale = stale;
  $("#updatedAt").textContent = `Updated ${fmtTime(ts)}${stale ? " (cached)" : ""}`;

  if (stale) {
    showBanner(`<strong>Showing cached data from ${fmtTime(ts)}.</strong> The live CoinGecko request failed (often a rate limit). Add a free Demo API key for higher limits, or retry in a minute.`, true);
  } else {
    hideBanner();
  }

  renderHero();
  renderSectors();
  renderMovers();
  renderBrief();
  renderTable();
}

/* ------------------------------------------------------------------ */
/* Events + init                                                       */
/* ------------------------------------------------------------------ */
function init() {
  renderSectorChips();
  updateApiKeyDot();
  initPhantom();

  $("#refreshBtn").addEventListener("click", () => loadData(true));

  $("#copyBriefBtn").addEventListener("click", () => {
    if (state.brief.full) copyText(state.brief.full + " Data by CoinGecko.", "Brief copied to clipboard");
  });

  // Table search (debounced), sector chips, sorting, show-all.
  let searchTimer = null;
  $("#tableSearch").addEventListener("input", (ev) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.table.search = ev.target.value;
      state.table.showAll = false;
      renderTable();
    }, 120);
  });
  $("#sectorChips").addEventListener("click", (ev) => {
    const chip = ev.target.closest("[data-sector]");
    if (!chip) return;
    state.table.sector = chip.dataset.sector;
    state.table.showAll = false;
    renderSectorChips();
    renderTable();
  });
  $$("#tokenTable th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.table.sortKey === key) {
        state.table.sortDir = state.table.sortDir === -1 ? 1 : -1;
      } else {
        state.table.sortKey = key;
        state.table.sortDir = -1;
      }
      renderTable();
    });
  });
  $("#tableToggleBtn").addEventListener("click", () => {
    state.table.showAll = !state.table.showAll;
    renderTable();
  });

  // Open token detail from table rows, mover rows, lookup result.
  document.addEventListener("click", (ev) => {
    const rangeBtn = ev.target.closest(".range-btn[data-days]");
    if (rangeBtn && detailState.id) {
      detailState.days = Number(rangeBtn.dataset.days);
      $$(".range-btn[data-days]").forEach((b) =>
        b.classList.toggle("is-active", b === rangeBtn));
      loadChart(detailState.id, detailState.days);
      return;
    }
    const holder = ev.target.closest("[data-token-id]");
    if (holder) openTokenDetail(holder.dataset.tokenId);
  });
  $("#tokenTableBody").addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    const row = ev.target.closest("[data-token-id]");
    if (row) openTokenDetail(row.dataset.tokenId);
  });

  // Modals: close buttons, backdrop click, Escape.
  $("#modalClose").addEventListener("click", closeTokenDetail);
  $("#tokenModal").addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) closeTokenDetail();
  });
  $("#apiKeyBtn").addEventListener("click", openApiKeyModal);
  $("#apiKeyClose").addEventListener("click", closeApiKeyModal);
  $("#apiKeyModal").addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) closeApiKeyModal();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (!$("#tokenModal").hidden) closeTokenDetail();
    if (!$("#apiKeyModal").hidden) closeApiKeyModal();
  });
  $("#apiKeySave").addEventListener("click", () => {
    const value = $("#apiKeyInput").value.trim();
    try {
      if (value) localStorage.setItem(CACHE_PREFIX + "api-key", value);
      else localStorage.removeItem(CACHE_PREFIX + "api-key");
    } catch (e) { /* storage unavailable */ }
    updateApiKeyDot();
    closeApiKeyModal();
    toast(value ? "Demo API key saved in this browser" : "API key removed");
    loadData(true);
  });
  $("#apiKeyClear").addEventListener("click", () => {
    try { localStorage.removeItem(CACHE_PREFIX + "api-key"); } catch (e) { /* ignore */ }
    $("#apiKeyInput").value = "";
    updateApiKeyDot();
    $("#apiKeyStatus").textContent = "Key removed — using the keyless public API.";
    toast("API key removed");
  });

  // Contract lookup.
  $("#lookupForm").addEventListener("submit", (ev) => {
    ev.preventDefault();
    lookupContract($("#lookupInput").value.trim());
  });

  loadData(false);

  // Gentle auto-refresh while the tab is visible (cache keeps this cheap).
  setInterval(() => {
    if (document.visibilityState === "visible") loadData(false);
  }, 5 * 60e3);
}

document.addEventListener("DOMContentLoaded", init);
