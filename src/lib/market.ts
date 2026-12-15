/**
 * Market data for the token page and Market tab, from free public sources (Solana mainnet only):
 * - Jupiter Tokens API v2: price, market cap, FDV, liquidity, holders, supply, 5m/1h/6h/24h stats,
 *   safety checks and links. Also the trending list.
 * - GeckoTerminal (no key, about 30 calls a minute): price history (OHLCV) of the token's biggest pool,
 *   and a fallback for the basic numbers.
 * Everything here is best effort and never throws; a missing number just isn't shown.
 */
import { fetchWithTimeout, NATIVE_SOL, WSOL_MINT } from './tokens';

export const toMarketMint = (mint: string) => (mint === NATIVE_SOL ? WSOL_MINT : mint);

export interface PeriodStats {
  priceChange: number | null; // percent
  volume: number | null; // USD, buys + sells
  buys: number | null;
  sells: number | null;
  traders: number | null;
}

export interface TokenStats {
  mint: string;
  name?: string;
  symbol?: string;
  icon?: string;
  decimals?: number;
  price: number | null;
  marketCap: number | null;
  fdv: number | null;
  liquidity: number | null;
  holders: number | null;
  circSupply: number | null;
  totalSupply: number | null;
  verified: boolean | null;
  organicScore: number | null;
  organicLabel?: string;
  mintAuthorityDisabled: boolean | null;
  freezeAuthorityDisabled: boolean | null;
  topHoldersPercent: number | null;
  createdAt?: string; // first pool
  launchpad?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  tags: string[];
  periods: Partial<Record<'5m' | '1h' | '6h' | '24h', PeriodStats>>;
  source: 'jupiter' | 'geckoterminal';
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
/** Only plain https links are shown, so a token's data can't open anything odd. */
const link = (v: unknown): string | undefined => {
  const s = str(v);
  return s && /^https:\/\/[^\s]+$/i.test(s) ? s : undefined;
};

function period(p: any): PeriodStats | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const buyV = num(p.buyVolume);
  const sellV = num(p.sellVolume);
  return {
    priceChange: num(p.priceChange),
    volume: buyV != null || sellV != null ? (buyV ?? 0) + (sellV ?? 0) : null,
    buys: num(p.numBuys),
    sells: num(p.numSells),
    traders: num(p.numTraders),
  };
}

/** Parses one token from Jupiter's Tokens API v2. Exported for tests. */
export function parseJupiterToken(t: any): TokenStats | null {
  if (!t || typeof t !== 'object' || typeof t.id !== 'string') return null;
  const twitter = link(t.twitter);
  return {
    mint: t.id,
    name: str(t.name),
    symbol: str(t.symbol),
    icon: link(t.icon),
    decimals: num(t.decimals) ?? undefined,
    price: num(t.usdPrice),
    marketCap: num(t.mcap),
    fdv: num(t.fdv),
    liquidity: num(t.liquidity),
    holders: num(t.holderCount),
    circSupply: num(t.circSupply),
    totalSupply: num(t.totalSupply),
    verified: typeof t.isVerified === 'boolean' ? t.isVerified : null,
    organicScore: num(t.organicScore),
    organicLabel: str(t.organicScoreLabel),
    mintAuthorityDisabled: typeof t.audit?.mintAuthorityDisabled === 'boolean' ? t.audit.mintAuthorityDisabled : null,
    freezeAuthorityDisabled: typeof t.audit?.freezeAuthorityDisabled === 'boolean' ? t.audit.freezeAuthorityDisabled : null,
    topHoldersPercent: num(t.audit?.topHoldersPercentage),
    createdAt: str(t.firstPool?.createdAt),
    launchpad: str(t.launchpad),
    website: link(t.website),
    twitter,
    telegram: link(t.telegram),
    tags: Array.isArray(t.tags) ? t.tags.filter((x: unknown) => typeof x === 'string').slice(0, 6) : [],
    periods: { '5m': period(t.stats5m), '1h': period(t.stats1h), '6h': period(t.stats6h), '24h': period(t.stats24h) },
    source: 'jupiter',
  };
}

/** Parses GeckoTerminal's /networks/solana/tokens/{mint}. Exported for tests. */
export function parseGeckoToken(json: any): TokenStats | null {
  const a = json?.data?.attributes;
  if (!a || typeof a.address !== 'string') return null;
  return {
    mint: a.address,
    name: str(a.name),
    symbol: str(a.symbol),
    icon: link(a.image_url),
    decimals: num(a.decimals) ?? undefined,
    price: num(a.price_usd),
    marketCap: num(a.market_cap_usd),
    fdv: num(a.fdv_usd),
    liquidity: num(a.total_reserve_in_usd),
    holders: null,
    circSupply: null,
    totalSupply: num(a.normalized_total_supply),
    verified: null,
    organicScore: null,
    mintAuthorityDisabled: null,
    freezeAuthorityDisabled: null,
    topHoldersPercent: null,
    tags: [],
    periods: { '24h': { priceChange: null, volume: num(a.volume_usd?.h24), buys: null, sells: null, traders: null } },
    source: 'geckoterminal',
  };
}

const jupBase = (apiKey?: string | null) => (apiKey ? 'https://api.jup.ag/tokens/v2' : 'https://lite-api.jup.ag/tokens/v2');
const jupInit = (apiKey?: string | null) => (apiKey ? { headers: { 'x-api-key': apiKey } } : undefined);
const GECKO = 'https://api.geckoterminal.com/api/v2/networks/solana';
const geckoInit = { headers: { Accept: 'application/json;version=20230302' } };

const statsCache = new Map<string, { at: number; stats: TokenStats | null }>();
const STATS_TTL = 20_000;

/** All the numbers for one token. Jupiter first, GeckoTerminal if Jupiter has nothing. */
export async function fetchTokenStats(mint: string, apiKey?: string | null, force = false): Promise<TokenStats | null> {
  const id = toMarketMint(mint);
  const hit = statsCache.get(id);
  if (!force && hit && Date.now() - hit.at < STATS_TTL) return hit.stats;
  let stats: TokenStats | null = null;
  try {
    const res = await fetchWithTimeout(`${jupBase(apiKey)}/search?query=${id}`, 8000, jupInit(apiKey));
    if (res.ok) {
      const list = await res.json();
      const t = Array.isArray(list) ? list.find((x: any) => x?.id === id) : null;
      stats = parseJupiterToken(t);
    }
  } catch {}
  if (!stats) {
    try {
      const res = await fetchWithTimeout(`${GECKO}/tokens/${id}`, 8000, geckoInit);
      if (res.ok) stats = parseGeckoToken(await res.json());
    } catch {}
  }
  statsCache.set(id, { at: Date.now(), stats });
  return stats;
}

/** Finds tokens by name, symbol or address, per Jupiter. Verified tokens come first. */
export async function searchTokens(query: string, apiKey?: string | null, limit = 12): Promise<TokenStats[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const res = await fetchWithTimeout(`${jupBase(apiKey)}/search?query=${encodeURIComponent(q)}`, 8000, jupInit(apiKey));
    if (!res.ok) return [];
    const list = await res.json();
    if (!Array.isArray(list)) return [];
    return sortSearch(list.map(parseJupiterToken).filter(Boolean) as TokenStats[]).slice(0, limit);
  } catch {
    return [];
  }
}

/** Verified first, then by liquidity. Exported for tests. */
export function sortSearch(list: TokenStats[]): TokenStats[] {
  return [...list].sort((a, b) => Number(!!b.verified) - Number(!!a.verified) || (b.liquidity ?? 0) - (a.liquidity ?? 0));
}

/** Tokens trading most right now on Solana, per Jupiter. */
export async function fetchTrending(interval: '5m' | '1h' | '6h' | '24h' = '24h', limit = 20, apiKey?: string | null): Promise<TokenStats[]> {
  try {
    const res = await fetchWithTimeout(`${jupBase(apiKey)}/toptrending/${interval}?limit=${limit}`, 8000, jupInit(apiKey));
    if (!res.ok) return [];
    const list = await res.json();
    return Array.isArray(list) ? (list.map(parseJupiterToken).filter(Boolean) as TokenStats[]) : [];
  } catch {
    return [];
  }
}

// ---------- Price history ----------

export type ChartRange = '1H' | '4H' | '1D' | '1W' | '1M' | '1Y';
export const CHART_RANGES: ChartRange[] = ['1H', '4H', '1D', '1W', '1M', '1Y'];

/** GeckoTerminal candle size and count for each range. */
export const RANGE_QUERY: Record<ChartRange, { timeframe: 'minute' | 'hour' | 'day'; aggregate: number; limit: number }> = {
  '1H': { timeframe: 'minute', aggregate: 1, limit: 60 },
  '4H': { timeframe: 'minute', aggregate: 5, limit: 48 },
  '1D': { timeframe: 'minute', aggregate: 15, limit: 96 },
  '1W': { timeframe: 'hour', aggregate: 1, limit: 168 },
  '1M': { timeframe: 'hour', aggregate: 4, limit: 180 },
  '1Y': { timeframe: 'day', aggregate: 1, limit: 365 },
};

export interface ChartPoint {
  t: number; // unix seconds
  price: number; // close, USD
  volume: number;
  open?: number; // candle open, high and low, when the source has them
  high?: number;
  low?: number;
}

/** Turns GeckoTerminal's ohlcv_list (newest first) into points, oldest first. Exported for tests. */
export function parseOhlcv(json: any): ChartPoint[] {
  const list = json?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  const out: ChartPoint[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const t = num(row[0]);
    const close = num(row[4]);
    if (t == null || close == null || close <= 0) continue;
    const point: ChartPoint = { t, price: close, volume: num(row[5]) ?? 0 };
    const o = num(row[1]);
    const h = num(row[2]);
    const l = num(row[3]);
    if (o != null && h != null && l != null && o > 0 && l > 0 && h >= l) {
      point.open = o;
      point.high = Math.max(h, o, close);
      point.low = Math.min(l, o, close);
    }
    out.push(point);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Picks the pool with the most money in it. Exported for tests. */
export function pickBiggestPool(json: any): string | null {
  const list = json?.data;
  if (!Array.isArray(list)) return null;
  let best: { address: string; reserve: number } | null = null;
  for (const p of list) {
    const address = str(p?.attributes?.address);
    const reserve = num(p?.attributes?.reserve_in_usd) ?? 0;
    if (address && (!best || reserve > best.reserve)) best = { address, reserve };
  }
  return best?.address ?? null;
}

const poolCache = new Map<string, string | null>();
const chartCache = new Map<string, { at: number; points: ChartPoint[] }>();

/** The token's main pool: the one DexScreener names, else GeckoTerminal's biggest. */
export async function findPool(mint: string, hint?: string | null): Promise<string | null> {
  const id = toMarketMint(mint);
  if (hint) {
    poolCache.set(id, hint);
    return hint;
  }
  let pool = poolCache.get(id);
  if (pool === undefined) {
    try {
      const res = await fetchWithTimeout(`${GECKO}/tokens/${id}/pools?page=1`, 8000, geckoInit);
      pool = res.ok ? pickBiggestPool(await res.json()) : null;
    } catch {
      pool = null;
    }
    if (pool) poolCache.set(id, pool);
  }
  return pool ?? null;
}

export async function fetchChart(mint: string, range: ChartRange, force = false, poolHint?: string | null): Promise<ChartPoint[]> {
  const id = toMarketMint(mint);
  const key = `${id}:${range}`;
  const hit = chartCache.get(key);
  const ttl = range === '1H' || range === '4H' ? 30_000 : 60_000;
  if (!force && hit && Date.now() - hit.at < ttl) return hit.points;
  try {
    const pool = await findPool(id, poolHint);
    if (!pool) return [];
    const q = RANGE_QUERY[range];
    const url = `${GECKO}/pools/${pool}/ohlcv/${q.timeframe}?aggregate=${q.aggregate}&limit=${q.limit}&currency=usd&token=${id}`;
    const res = await fetchWithTimeout(url, 10_000, geckoInit);
    if (!res.ok) return hit?.points ?? [];
    const points = parseOhlcv(await res.json());
    chartCache.set(key, { at: Date.now(), points });
    return points;
  } catch {
    return hit?.points ?? [];
  }
}

// ---------- DexScreener: the token's main trading pair ----------

const DEX = 'https://api.dexscreener.com';
type Window = 'm5' | 'h1' | 'h6' | 'h24';
export const DEX_WINDOWS: Window[] = ['m5', 'h1', 'h6', 'h24'];

export interface DexPair {
  pairAddress: string;
  dexId: string;
  url?: string; // dexscreener.com page
  symbol?: string; // the token's symbol
  otherSymbol?: string; // what it trades against, usually SOL
  otherMint?: string; // that token's mint (wrapped SOL for SOL)
  priceUsd: number | null;
  priceInOther: number | null; // price in SOL (or the other side)
  change: Partial<Record<Window, number | null>>;
  volume: Partial<Record<Window, number | null>>;
  txns: Partial<Record<Window, { buys: number; sells: number }>>;
  liquidityUsd: number | null;
  liquidityToken: number | null; // amount of the token in the pool
  liquidityOther: number | null; // amount of SOL (or the other side) in the pool
  marketCap: number | null;
  fdv: number | null;
  createdAt: number | null; // ms
  pairCount: number; // how many pools DexScreener knows for this token
}

/**
 * Picks the token's pair with the most liquidity from DexScreener's /token-pairs reply.
 * Works when the token is either side of the pair. Exported for tests.
 */
export function parseDexPairs(json: any, mint: string): DexPair | null {
  const list = Array.isArray(json) ? json : Array.isArray(json?.pairs) ? json.pairs : [];
  const id = toMarketMint(mint);
  let best: { p: any; flipped: boolean; liq: number } | null = null;
  let count = 0;
  for (const p of list) {
    if (!p || p.chainId !== 'solana' || typeof p.pairAddress !== 'string') continue;
    const flipped = p.quoteToken?.address === id;
    if (!flipped && p.baseToken?.address !== id) continue;
    count++;
    const liq = num(p.liquidity?.usd) ?? 0;
    if (!best || liq > best.liq) best = { p, flipped, liq };
  }
  if (!best) return null;
  const { p, flipped } = best;
  const base = num(p.priceUsd);
  const native = num(p.priceNative);
  const win = (o: any) => {
    const out: Partial<Record<Window, number | null>> = {};
    for (const w of DEX_WINDOWS) if (o && w in o) out[w] = num(o[w]);
    return out;
  };
  const txns: Partial<Record<Window, { buys: number; sells: number }>> = {};
  for (const w of DEX_WINDOWS) {
    const t = p.txns?.[w];
    if (t) {
      const b = num(t.buys) ?? 0;
      const s = num(t.sells) ?? 0;
      // When the token is the quote side, someone buying the base is selling our token.
      txns[w] = flipped ? { buys: s, sells: b } : { buys: b, sells: s };
    }
  }
  const url = str(p.url);
  return {
    pairAddress: p.pairAddress,
    dexId: str(p.dexId) ?? 'dex',
    url: url && /^https:\/\/(www\.)?dexscreener\.com\//i.test(url) ? url : undefined,
    symbol: str(flipped ? p.quoteToken?.symbol : p.baseToken?.symbol),
    otherSymbol: str(flipped ? p.baseToken?.symbol : p.quoteToken?.symbol),
    otherMint: str(flipped ? p.baseToken?.address : p.quoteToken?.address),
    priceUsd: flipped ? (base != null && native ? base / native : null) : base,
    priceInOther: flipped ? (native ? 1 / native : null) : native,
    // DexScreener's % change and market cap are for the base token, so they only apply when it's ours.
    change: flipped ? {} : win(p.priceChange),
    volume: win(p.volume),
    txns,
    liquidityUsd: num(p.liquidity?.usd),
    liquidityToken: num(flipped ? p.liquidity?.quote : p.liquidity?.base),
    liquidityOther: num(flipped ? p.liquidity?.base : p.liquidity?.quote),
    marketCap: flipped ? null : num(p.marketCap),
    fdv: flipped ? null : num(p.fdv),
    createdAt: num(p.pairCreatedAt),
    pairCount: count,
  };
}

const dexCache = new Map<string, { at: number; pair: DexPair | null }>();

/** Live pair data from DexScreener's free API (about 300 calls a minute, no key). */
export async function fetchDexPair(mint: string, force = false): Promise<DexPair | null> {
  const id = toMarketMint(mint);
  const hit = dexCache.get(id);
  if (!force && hit && Date.now() - hit.at < 1_500) return hit.pair;
  try {
    const res = await fetchWithTimeout(`${DEX}/token-pairs/v1/solana/${id}`, 8000);
    if (!res.ok) return hit?.pair ?? null;
    const pair = parseDexPairs(await res.json(), id);
    dexCache.set(id, { at: Date.now(), pair });
    return pair;
  } catch {
    return hit?.pair ?? null;
  }
}

// ---------- Recent trades (GeckoTerminal) ----------

export interface Trade {
  tx: string;
  time: number; // ms
  kind: 'buy' | 'sell';
  usd: number | null;
  tokenAmount: number | null;
  priceUsd: number | null;
  wallet?: string;
}

/** Parses GeckoTerminal's /pools/{pool}/trades, newest first, as buys and sells of this token. Exported for tests. */
export function parseTrades(json: any, mint: string, limit = 30): Trade[] {
  const list = json?.data;
  if (!Array.isArray(list)) return [];
  const id = toMarketMint(mint);
  const out: Trade[] = [];
  for (const item of list) {
    const a = item?.attributes;
    const tx = str(a?.tx_hash);
    const time = a ? Date.parse(a.block_timestamp) : NaN;
    if (!a || !tx || !Number.isFinite(time)) continue;
    let kind: 'buy' | 'sell' | null = null;
    let tokenAmount: number | null = null;
    let priceUsd: number | null = null;
    if (a.to_token_address === id) {
      kind = 'buy';
      tokenAmount = num(a.to_token_amount);
      priceUsd = num(a.price_to_in_usd);
    } else if (a.from_token_address === id) {
      kind = 'sell';
      tokenAmount = num(a.from_token_amount);
      priceUsd = num(a.price_from_in_usd);
    } else if (a.kind === 'buy' || a.kind === 'sell') {
      kind = a.kind;
    }
    if (!kind) continue;
    out.push({ tx, time, kind, usd: num(a.volume_in_usd), tokenAmount, priceUsd, wallet: str(a.tx_from_address) });
  }
  return out.sort((x, y) => y.time - x.time).slice(0, limit);
}

const tradeCache = new Map<string, { at: number; trades: Trade[] }>();

export async function fetchTrades(mint: string, force = false, poolHint?: string | null): Promise<Trade[]> {
  const id = toMarketMint(mint);
  const hit = tradeCache.get(id);
  if (!force && hit && Date.now() - hit.at < 10_000) return hit.trades;
  try {
    const pool = await findPool(id, poolHint);
    if (!pool) return [];
    const res = await fetchWithTimeout(`${GECKO}/pools/${pool}/trades`, 8000, geckoInit);
    if (!res.ok) return hit?.trades ?? [];
    const trades = parseTrades(await res.json(), id);
    tradeCache.set(id, { at: Date.now(), trades });
    return trades;
  } catch {
    return hit?.trades ?? [];
  }
}

/** "12s", "4m", "3h", "2d" */
export function formatAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}

/** Percent change from the first to the last point. */
export function rangeChange(points: ChartPoint[]): number | null {
  if (points.length < 2) return null;
  const first = points[0].price;
  return first > 0 ? ((points[points.length - 1].price - first) / first) * 100 : null;
}

// ---------- Formatting ----------

/** $1.23B, $45.6M, $7.8K, $512.00 */
export function formatCompactUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '–';
  return '$' + formatCompact(v);
}

export function formatCompact(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  const f = (n: number, s: string) => `${n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)}${s}`;
  if (a >= 1e12) return f(v / 1e12, 'T');
  if (a >= 1e9) return f(v / 1e9, 'B');
  if (a >= 1e6) return f(v / 1e6, 'M');
  if (a >= 1e3) return f(v / 1e3, 'K');
  return v.toFixed(a >= 1 || a === 0 ? 2 : 4);
}

/** Prices of tiny tokens need more digits: $0.00001234 */
export function formatPrice(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (v >= 1) return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (v === 0) return '$0';
  const digits = Math.min(12, Math.max(4, -Math.floor(Math.log10(v)) + 3));
  return '$' + v.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatAge(iso?: string, now = Date.now()): string {
  if (!iso) return '–';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '–';
  const days = Math.floor((now - t) / 86_400_000);
  if (days < 1) return 'today';
  if (days < 60) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 730) return `${Math.floor(days / 30)} months`;
  return `${Math.floor(days / 365)} years`;
}
