import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHART_RANGES, formatAgo, parseDexPairs, parseOhlcv, parseTrades, RANGE_QUERY } from '../src/lib/market';

const KILE = 'AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E';
const WSOL = 'So11111111111111111111111111111111111111112';

const pair = (o: any) => ({
  chainId: 'solana',
  dexId: 'raydium',
  url: 'https://dexscreener.com/solana/poolbig',
  pairAddress: 'poolbig',
  baseToken: { address: KILE, symbol: 'KILE' },
  quoteToken: { address: WSOL, symbol: 'SOL' },
  priceNative: '0.0000005',
  priceUsd: '0.0001',
  txns: { m5: { buys: 2, sells: 1 }, h24: { buys: 120, sells: 80 } },
  volume: { m5: 10, h1: 50, h6: 300, h24: 1200 },
  priceChange: { m5: 0.5, h1: -1.2, h6: 3, h24: 12.5 },
  liquidity: { usd: 5000, base: 25_000_000, quote: 13.3 },
  fdv: 120000,
  marketCap: 100000,
  pairCreatedAt: 1764547200000,
  ...o,
});

test('DexScreener: the most liquid pair is used, with token and SOL in the pool', () => {
  const d = parseDexPairs(
    [
      pair({ pairAddress: 'poolsmall', liquidity: { usd: 10, base: 1, quote: 1 } }),
      pair({}),
      pair({ chainId: 'ethereum', pairAddress: 'eth', liquidity: { usd: 1e9 } }),
      pair({ pairAddress: 'other', baseToken: { address: 'x' }, quoteToken: { address: 'y' } }),
    ],
    KILE,
  )!;
  assert.equal(d.pairAddress, 'poolbig');
  assert.equal(d.pairCount, 2);
  assert.equal(d.priceUsd, 0.0001);
  assert.equal(d.priceInOther, 0.0000005);
  assert.equal(d.liquidityToken, 25_000_000);
  assert.equal(d.liquidityOther, 13.3);
  assert.equal(d.otherSymbol, 'SOL');
  assert.equal(d.change.h24, 12.5);
  assert.equal(d.volume.h24, 1200);
  assert.deepEqual(d.txns.h24, { buys: 120, sells: 80 });
  assert.equal(d.marketCap, 100000);
  assert.equal(d.url, 'https://dexscreener.com/solana/poolbig');
  assert.equal(parseDexPairs([], KILE), null);
  assert.equal(parseDexPairs(null, KILE), null);
});

test('DexScreener: a token on the quote side gets its price and pool sides flipped', () => {
  const d = parseDexPairs(
    [
      pair({
        baseToken: { address: WSOL, symbol: 'SOL' },
        quoteToken: { address: KILE, symbol: 'KILE' },
        priceUsd: '200',
        priceNative: '2000000', // 1 SOL = 2,000,000 KILE
        liquidity: { usd: 5000, base: 13.3, quote: 25_000_000 },
        url: 'https://evil.example/phish',
      }),
    ],
    KILE,
  )!;
  assert.equal(d.symbol, 'KILE');
  assert.equal(d.priceUsd, 0.0001);
  assert.equal(d.priceInOther, 0.0000005);
  assert.equal(d.liquidityToken, 25_000_000);
  assert.equal(d.liquidityOther, 13.3);
  assert.deepEqual(d.txns.h24, { buys: 80, sells: 120 });
  assert.equal(d.marketCap, null); // DexScreener's market cap is for the other token here
  assert.deepEqual(d.change, {});
  assert.equal(d.url, undefined); // only dexscreener.com links are kept
});

test('trades: buys and sells of this token, newest first, bad rows skipped', () => {
  const t = (o: any) => ({ attributes: { tx_hash: 'sig', block_timestamp: '2026-12-15T10:00:00Z', volume_in_usd: '12.5', tx_from_address: 'wallet1', ...o } });
  const list = parseTrades(
    {
      data: [
        t({ tx_hash: 'a', to_token_address: KILE, to_token_amount: '1000', price_to_in_usd: '0.0001', from_token_address: WSOL }),
        t({ tx_hash: 'b', block_timestamp: '2026-12-15T10:05:00Z', from_token_address: KILE, from_token_amount: '500', price_from_in_usd: '0.00011', to_token_address: WSOL }),
        t({ tx_hash: 'c', block_timestamp: '2026-12-15T09:00:00Z', kind: 'buy', from_token_address: 'x', to_token_address: 'y' }),
        t({ tx_hash: 'd', from_token_address: 'x', to_token_address: 'y' }), // not ours, no kind
        t({ tx_hash: undefined }),
        t({ tx_hash: 'e', block_timestamp: 'nope', to_token_address: KILE }),
        null,
      ],
    },
    KILE,
  );
  assert.deepEqual(
    list.map((x) => [x.tx, x.kind, x.tokenAmount, x.priceUsd]),
    [
      ['b', 'sell', 500, 0.00011],
      ['a', 'buy', 1000, 0.0001],
      ['c', 'buy', null, null],
    ],
  );
  assert.equal(list[0].usd, 12.5);
  assert.equal(list[0].wallet, 'wallet1');
  assert.deepEqual(parseTrades({}, KILE), []);
});

test('candles keep open, high and low; a broken candle still gives a line point', () => {
  const pts = parseOhlcv({
    data: { attributes: { ohlcv_list: [[200, 2, 3, 1.5, 2.5, 9], [100, 1, 0.5, 2, 1.2, 4]] } },
  });
  assert.deepEqual(pts[1], { t: 200, price: 2.5, volume: 9, open: 2, high: 3, low: 1.5 });
  assert.deepEqual(pts[0], { t: 100, price: 1.2, volume: 4 }); // high below low: no candle
});

test('the 4H range and short time labels', () => {
  assert.deepEqual(CHART_RANGES, ['1H', '4H', '1D', '1W', '1M', '1Y']);
  const q = RANGE_QUERY['4H'];
  assert.equal(q.aggregate * q.limit, 240); // 4 hours of 5-minute candles
  const now = 1_000_000_000;
  assert.equal(formatAgo(now - 12_000, now), '12s');
  assert.equal(formatAgo(now - 4 * 60_000, now), '4m');
  assert.equal(formatAgo(now - 3 * 3_600_000, now), '3h');
  assert.equal(formatAgo(now - 2 * 86_400_000, now), '2d');
  assert.equal(formatAgo(now + 5000, now), '0s');
});
