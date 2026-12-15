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

export type ChartRange = '1H' | '1D' | '1W' | '1M' | '1Y';
export const CHART_RANGES: ChartRange[] = ['1H', '1D', '1W', '1M', '1Y'];

/** GeckoTerminal candle size and count for each range. */
export const RANGE_QUERY: Record<ChartRange, { timeframe: 'minute' | 'hour' | 'day'; aggregate: number; limit: number }> = {
  '1H': { timeframe: 'minute', aggregate: 1, limit: 60 },
  '1D': { timeframe: 'minute', aggregate: 15, limit: 96 },
  '1W': { timeframe: 'hour', aggregate: 1, limit: 168 },
  '1M': { timeframe: 'hour', aggregate: 4, limit: 180 },
  '1Y': { timeframe: 'day', aggregate: 1, limit: 365 },
};

export interface ChartPoint {
  t: number; // unix seconds
  price: number; // close, USD
  volume: number;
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
    out.push({ t, price: close, volume: num(row[5]) ?? 0 });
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

export async function fetchChart(mint: string, range: ChartRange, force = false): Promise<ChartPoint[]> {
  const id = toMarketMint(mint);
  const key = `${id}:${range}`;
  const hit = chartCache.get(key);
  const ttl = range === '1H' ? 30_000 : 60_000;
  if (!force && hit && Date.now() - hit.at < ttl) return hit.points;
  try {
    let pool = poolCache.get(id);
    if (pool === undefined) {
      const res = await fetchWithTimeout(`${GECKO}/tokens/${id}/pools?page=1`, 8000, geckoInit);
      pool = res.ok ? pickBiggestPool(await res.json()) : null;
      if (pool) poolCache.set(id, pool);
    }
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
