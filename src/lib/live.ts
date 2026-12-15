/**
 * Second-by-second market data straight from Solana.
 *
 * The app listens (over the RPC websocket, free) for every transaction that touches the token's
 * main pool. Each one is read once and turned into a buy or sell from the trader's own balance
 * changes, so it works for any DEX (Raydium, Orca, Meteora, Pump) without knowing its layout.
 * Pure functions here are tested offline; the hook that uses them is src/state/useLiveTrades.ts.
 */
import type { ChartPoint, Trade } from './market';
import { WSOL_MINT } from './tokens';

/** Rent a new token account costs; a first buy pays it, so it isn't part of the price. */
export const TOKEN_ACCOUNT_RENT = 2_039_280;

export interface TokenBal {
  mint: string;
  owner?: string;
  amount: string; // raw units
  decimals: number;
}

export interface SwapTx {
  signature: string;
  blockTime: number | null; // unix seconds
  failed: boolean;
  fee: number; // lamports
  signer: string;
  preLamports: number;
  postLamports: number;
  pre: TokenBal[];
  post: TokenBal[];
}

function ownedSum(list: TokenBal[], owner: string, mint: string): { raw: bigint; decimals: number; found: boolean } {
  let raw = 0n;
  let decimals = 0;
  let found = false;
  for (const b of list) {
    if (b.owner !== owner || b.mint !== mint) continue;
    try {
      raw += BigInt(b.amount);
      decimals = b.decimals;
      found = true;
    } catch {}
  }
  return { raw, decimals, found };
}

const toUi = (raw: bigint, decimals: number) => Number(raw) / 10 ** decimals;

/**
 * Reads one transaction as a buy or sell of `mint` by its signer, paid in `quoteMint`.
 * Returns null for failed transactions and for ones where the signer's balance of the token
 * didn't change (adding liquidity, bots routing for someone else, and so on).
 */
export function decodeSwap(tx: SwapTx, mint: string, quoteMint: string = WSOL_MINT): { kind: 'buy' | 'sell'; tokenAmount: number; quoteAmount: number } | null {
  if (tx.failed) return null;
  const before = ownedSum(tx.pre, tx.signer, mint);
  const after = ownedSum(tx.post, tx.signer, mint);
  const decimals = after.found ? after.decimals : before.decimals;
  const tokenDelta = after.raw - before.raw;
  if (tokenDelta === 0n) return null;
  const kind = tokenDelta > 0n ? 'buy' : 'sell';

  let quoteDelta: number;
  if (quoteMint === WSOL_MINT) {
    // SOL can move as plain SOL, as wrapped SOL, or both; the fee isn't part of the trade.
    let lamports = BigInt(tx.postLamports - tx.preLamports + tx.fee);
    const wb = ownedSum(tx.pre, tx.signer, WSOL_MINT);
    const wa = ownedSum(tx.post, tx.signer, WSOL_MINT);
    lamports += wa.raw - wb.raw;
    if (kind === 'buy' && !before.found) lamports += BigInt(TOKEN_ACCOUNT_RENT);
    quoteDelta = toUi(lamports, 9);
  } else {
    const qb = ownedSum(tx.pre, tx.signer, quoteMint);
    const qa = ownedSum(tx.post, tx.signer, quoteMint);
    quoteDelta = toUi(qa.raw - qb.raw, qa.found ? qa.decimals : qb.decimals);
  }
  // A buy spends the quote and a sell receives it; anything else isn't a plain swap.
  if (kind === 'buy' ? quoteDelta >= 0 : quoteDelta <= 0) return null;
  const tokenAmount = Math.abs(toUi(tokenDelta, decimals));
  return { kind, tokenAmount, quoteAmount: Math.abs(quoteDelta) };
}

/** Turns a decoded swap into a row for the trade list. Prices that are way off the market are dropped. */
export function toTrade(tx: SwapTx, swap: { kind: 'buy' | 'sell'; tokenAmount: number; quoteAmount: number }, quoteUsd: number | null, marketPrice: number | null): Trade {
  const usd = quoteUsd != null ? swap.quoteAmount * quoteUsd : null;
  let priceUsd = usd != null && swap.tokenAmount > 0 ? usd / swap.tokenAmount : null;
  if (priceUsd != null && marketPrice != null && marketPrice > 0) {
    const ratio = priceUsd / marketPrice;
    if (ratio > 3 || ratio < 1 / 3) priceUsd = null;
  }
  return {
    tx: tx.signature,
    time: (tx.blockTime ?? Date.now() / 1000) * 1000,
    kind: swap.kind,
    usd,
    tokenAmount: swap.tokenAmount,
    priceUsd,
    wallet: tx.signer,
  };
}

/** Adds new trades to the list once each, newest first. */
export function mergeTrades(current: Trade[], incoming: Trade[], limit = 40): Trade[] {
  const seen = new Set<string>();
  const out: Trade[] = [];
  for (const t of [...incoming, ...current].sort((a, b) => b.time - a.time)) {
    const key = `${t.tx}:${t.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Moves the chart with a new price: updates the last candle while we're still inside it,
 * or starts a new one (dropping the oldest so the window stays the same length).
 */
export function applyTick(points: ChartPoint[], price: number, tSec: number, bucketSec: number): ChartPoint[] {
  if (!(price > 0) || points.length === 0) return points;
  const last = points[points.length - 1];
  if (tSec < last.t) return points;
  if (tSec < last.t + bucketSec) {
    const next: ChartPoint = { ...last, price };
    if (last.open != null) {
      next.high = Math.max(last.high ?? price, price);
      next.low = Math.min(last.low ?? price, price);
    }
    return [...points.slice(0, -1), next];
  }
  const start = last.t + Math.floor((tSec - last.t) / bucketSec) * bucketSec;
  const fresh: ChartPoint = { t: start, price, volume: 0 };
  if (last.open != null) {
    fresh.open = last.price;
    fresh.high = Math.max(last.price, price);
    fresh.low = Math.min(last.price, price);
  }
  return [...points.slice(1), fresh];
}

/** Seconds per candle for a chart range. */
export function bucketSeconds(timeframe: 'minute' | 'hour' | 'day', aggregate: number): number {
  return (timeframe === 'minute' ? 60 : timeframe === 'hour' ? 3600 : 86_400) * aggregate;
}
