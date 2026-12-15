/**
 * USD prices from Jupiter's Price API v3 (mainnet tokens only).
 * Keyless use is limited to about one request every two seconds, so results are cached for a minute.
 * If you saved a Jupiter API key in Settings it is sent too, which raises that limit.
 */
import { fetchWithTimeout, NATIVE_SOL, WSOL_MINT } from './tokens';

export interface Price {
  usd: number;
  change24h: number | null; // percent, e.g. -1.28 means -1.28%
}

const URL = 'https://api.jup.ag/price/v3';
const TTL = 60_000;
const cache = new Map<string, { at: number; price: Price | null }>();

const toPriceMint = (mint: string) => (mint === NATIVE_SOL ? WSOL_MINT : mint);

/** Parses one Price API v3 response. Tokens without a reliable price are simply missing. */
export function parsePriceResponse(data: unknown): Map<string, Price> {
  const out = new Map<string, Price>();
  if (!data || typeof data !== 'object') return out;
  for (const [mint, v] of Object.entries(data as Record<string, any>)) {
    const usd = Number(v?.usdPrice);
    if (!Number.isFinite(usd) || usd < 0) continue;
    const ch = Number(v?.priceChange24h);
    out.set(mint, { usd, change24h: Number.isFinite(ch) ? ch : null });
  }
  return out;
}

/** Returns prices keyed by the app's own mint ids ('SOL' for native SOL). Never throws. */
export async function fetchPrices(mints: string[], apiKey?: string | null): Promise<Map<string, Price>> {
  const result = new Map<string, Price>();
  const now = Date.now();
  const missing: string[] = [];
  for (const m of new Set(mints)) {
    const hit = cache.get(toPriceMint(m));
    if (hit && now - hit.at < TTL) {
      if (hit.price) result.set(m, hit.price);
    } else missing.push(m);
  }
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const ids = chunk.map(toPriceMint).join(',');
      const res = await fetchWithTimeout(`${URL}?ids=${ids}`, 10_000, apiKey ? { headers: { 'x-api-key': apiKey } } : undefined);
      if (!res.ok) continue;
      const parsed = parsePriceResponse(await res.json());
      for (const m of chunk) {
        const p = parsed.get(toPriceMint(m)) ?? null;
        cache.set(toPriceMint(m), { at: now, price: p });
        if (p) result.set(m, p);
      }
    } catch {
      // Prices are a nice extra; the wallet works without them.
    }
  }
  return result;
}

/** USD value of a token amount in base units. */
export function usdValue(amount: bigint, decimals: number, price: Price | undefined): number | null {
  if (!price) return null;
  const units = Number(amount) / 10 ** decimals;
  return units * price.usd;
}

export function formatUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '';
  if (v > 0 && v < 0.01) return '<$0.01';
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatChange(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '';
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
}
