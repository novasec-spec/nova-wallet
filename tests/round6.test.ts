import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTick, bucketSeconds, decodeSwap, mergeTrades, SwapTx, TOKEN_ACCOUNT_RENT, toTrade } from '../src/lib/live';
import { parseDexPairs, Trade } from '../src/lib/market';

const KILE = 'AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E';
const WSOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const ME = 'trader1111111111111111111111111111111111111';
const POOL = 'pool11111111111111111111111111111111111111';

const base = (o: Partial<SwapTx>): SwapTx => ({
  signature: 'sig',
  blockTime: 1_765_800_000,
  failed: false,
  fee: 5000,
  signer: ME,
  preLamports: 1_000_000_000,
  postLamports: 1_000_000_000,
  pre: [],
  post: [],
  ...o,
});

test('a first buy paid in plain SOL: rent for the new token account is not counted', () => {
  const tx = base({
    // Spent 0.1 SOL on the trade, plus the fee and the new account's rent.
    postLamports: 1_000_000_000 - 100_000_000 - 5000 - TOKEN_ACCOUNT_RENT,
    pre: [{ mint: KILE, owner: POOL, amount: '9000000000000', decimals: 6 }],
    post: [
      { mint: KILE, owner: POOL, amount: '8000000000000', decimals: 6 },
      { mint: KILE, owner: ME, amount: '1000000000000', decimals: 6 },
    ],
  });
  assert.deepEqual(decodeSwap(tx, KILE), { kind: 'buy', tokenAmount: 1_000_000, quoteAmount: 0.1 });
});

test('a sell paid out in wrapped SOL', () => {
  const tx = base({
    postLamports: 1_000_000_000 - 5000,
    pre: [
      { mint: KILE, owner: ME, amount: '500000000', decimals: 6 },
      { mint: WSOL, owner: ME, amount: '0', decimals: 9 },
    ],
    post: [
      { mint: KILE, owner: ME, amount: '0', decimals: 6 },
      { mint: WSOL, owner: ME, amount: '25000000', decimals: 9 },
    ],
  });
  assert.deepEqual(decodeSwap(tx, KILE), { kind: 'sell', tokenAmount: 500, quoteAmount: 0.025 });
});

test('a buy paid in USDC', () => {
  const tx = base({
    pre: [
      { mint: KILE, owner: ME, amount: '0', decimals: 6 },
      { mint: USDC, owner: ME, amount: '50000000', decimals: 6 },
    ],
    post: [
      { mint: KILE, owner: ME, amount: '2000000', decimals: 6 },
      { mint: USDC, owner: ME, amount: '30000000', decimals: 6 },
    ],
  });
  assert.deepEqual(decodeSwap(tx, KILE, USDC), { kind: 'buy', tokenAmount: 2, quoteAmount: 20 });
});

test('failed, unrelated and odd transactions are skipped', () => {
  const moved = {
    pre: [{ mint: KILE, owner: ME, amount: '0', decimals: 6 }],
    post: [{ mint: KILE, owner: ME, amount: '1000000', decimals: 6 }],
  };
  assert.equal(decodeSwap(base({ ...moved, failed: true, postLamports: 900_000_000 }), KILE), null);
  assert.equal(decodeSwap(base({ pre: [], post: [] }), KILE), null); // signer's token didn't move
  // Got tokens and also gained SOL: not a plain buy (e.g. removing liquidity).
  assert.equal(decodeSwap(base({ ...moved, postLamports: 1_100_000_000 }), KILE), null);
});

test('trade rows get a USD value, and silly prices are dropped', () => {
  const tx = base({ signature: 'abc' });
  const swap = { kind: 'buy' as const, tokenAmount: 1_000_000, quoteAmount: 0.1 };
  const t = toTrade(tx, swap, 200, 0.00002);
  assert.equal(t.usd, 20);
  assert.equal(t.priceUsd, 0.00002);
  assert.equal(t.time, 1_765_800_000_000);
  assert.equal(t.wallet, ME);
  assert.equal(toTrade(tx, swap, 200, 0.001).priceUsd, null); // 50x off the market
  assert.equal(toTrade(tx, swap, null, 0.00002).usd, null);
});

test('streamed and fetched trades merge once each, newest first', () => {
  const mk = (tx: string, time: number): Trade => ({ tx, time, kind: 'buy', usd: 1, tokenAmount: 1, priceUsd: 1 });
  const merged = mergeTrades([mk('a', 1), mk('b', 3)], [mk('b', 3), mk('c', 2), mk('d', 5)], 3);
  assert.deepEqual(merged.map((t) => t.tx), ['d', 'b', 'c']);
});

test('the chart moves every second: same candle updates, a new minute starts a new one', () => {
  const pts = [
    { t: 0, price: 1, volume: 1, open: 1, high: 1, low: 1 },
    { t: 60, price: 2, volume: 1, open: 1.5, high: 2, low: 1.5 },
  ];
  const a = applyTick(pts, 2.4, 90, 60);
  assert.equal(a.length, 2);
  assert.deepEqual(a[1], { t: 60, price: 2.4, volume: 1, open: 1.5, high: 2.4, low: 1.5 });
  const b = applyTick(a, 1.2, 95, 60);
  assert.deepEqual([b[1].price, b[1].high, b[1].low], [1.2, 2.4, 1.2]);
  const c = applyTick(b, 1.3, 185, 60);
  assert.equal(c.length, 2); // window keeps its length
  assert.deepEqual(c[1], { t: 180, price: 1.3, volume: 0, open: 1.2, high: 1.3, low: 1.2 });
  assert.equal(applyTick(c, 5, 10, 60), c); // older than the chart: ignored
  assert.equal(applyTick([], 5, 10, 60).length, 0);
  assert.equal(bucketSeconds('minute', 5), 300);
  assert.equal(bucketSeconds('hour', 4), 14_400);
  assert.equal(bucketSeconds('day', 1), 86_400);
});

test('the pair says which token it trades against, for decoding trades', () => {
  const d = parseDexPairs(
    [{ chainId: 'solana', pairAddress: 'p', baseToken: { address: KILE }, quoteToken: { address: WSOL, symbol: 'SOL' }, liquidity: { usd: 1 } }],
    KILE,
  )!;
  assert.equal(d.otherMint, WSOL);
});
