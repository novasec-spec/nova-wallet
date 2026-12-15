import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAge,
  formatCompact,
  formatCompactUsd,
  formatPrice,
  parseGeckoToken,
  parseJupiterToken,
  parseOhlcv,
  pickBiggestPool,
  rangeChange,
  sortSearch,
  toMarketMint,
} from '../src/lib/market';

const JUP = {
  id: 'AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E',
  name: 'Kilele',
  symbol: 'KILE',
  icon: 'https://example.com/kile.png',
  decimals: 6,
  usdPrice: 0.000123,
  mcap: 123456,
  fdv: 150000,
  liquidity: 8000,
  holderCount: 42,
  circSupply: 1_000_000_000,
  totalSupply: 1_200_000_000,
  isVerified: false,
  organicScore: 12.5,
  organicScoreLabel: 'low',
  audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: false, topHoldersPercentage: 61.2 },
  firstPool: { createdAt: '2026-11-01T00:00:00Z' },
  website: 'javascript:alert(1)',
  twitter: 'https://x.com/kile',
  telegram: 'http://t.me/notsecure',
  tags: ['community', 7, 'pump'],
  stats24h: { priceChange: -4.2, buyVolume: 300, sellVolume: '200', numBuys: 10, numSells: 8, numTraders: 15 },
  stats1h: { priceChange: 1.1 },
};

test('Jupiter token data becomes full stats, and only https links are kept', () => {
  const s = parseJupiterToken(JUP)!;
  assert.equal(s.symbol, 'KILE');
  assert.equal(s.price, 0.000123);
  assert.equal(s.holders, 42);
  assert.equal(s.mintAuthorityDisabled, true);
  assert.equal(s.freezeAuthorityDisabled, false);
  assert.equal(s.topHoldersPercent, 61.2);
  assert.equal(s.website, undefined); // javascript: link dropped
  assert.equal(s.telegram, undefined); // plain http dropped
  assert.equal(s.twitter, 'https://x.com/kile');
  assert.deepEqual(s.tags, ['community', 'pump']);
  assert.equal(s.periods['24h']?.volume, 500);
  assert.equal(s.periods['24h']?.traders, 15);
  assert.equal(s.periods['1h']?.priceChange, 1.1);
  assert.equal(s.periods['6h'], undefined);
  assert.equal(s.source, 'jupiter');
  assert.equal(parseJupiterToken(null), null);
  assert.equal(parseJupiterToken({ name: 'no id' }), null);
});

test('GeckoTerminal token data fills the backup stats', () => {
  const s = parseGeckoToken({
    data: {
      attributes: {
        address: 'So11111111111111111111111111111111111111112',
        name: 'Wrapped SOL',
        symbol: 'SOL',
        decimals: 9,
        price_usd: '187.5',
        market_cap_usd: null,
        fdv_usd: '9000000000',
        total_reserve_in_usd: '1234567.8',
        normalized_total_supply: '48000000',
        volume_usd: { h24: '555000' },
        image_url: 'missing.png',
      },
    },
  })!;
  assert.equal(s.price, 187.5);
  assert.equal(s.marketCap, null);
  assert.equal(s.fdv, 9e9);
  assert.equal(s.liquidity, 1234567.8);
  assert.equal(s.icon, undefined);
  assert.equal(s.periods['24h']?.volume, 555000);
  assert.equal(s.source, 'geckoterminal');
  assert.equal(parseGeckoToken({}), null);
});

test('price history is sorted oldest first and bad rows are skipped', () => {
  const pts = parseOhlcv({
    data: {
      attributes: {
        ohlcv_list: [
          [300, 1, 1, 1, 3, 30],
          [100, 1, 1, 1, 1, 10],
          [200, 1, 1, 1, 0, 20], // zero price dropped
          'junk',
          [150, 1, 1, 1, '2'],
          [250, 1, 1, 1, null, 5],
        ],
      },
    },
  });
  assert.deepEqual(
    pts.map((p) => [p.t, p.price, p.volume]),
    [
      [100, 1, 10],
      [150, 2, 0],
      [300, 3, 30],
    ],
  );
  assert.deepEqual(parseOhlcv({}), []);
  assert.equal(rangeChange(pts), 200);
  assert.equal(rangeChange(pts.slice(0, 1)), null);
});

test('the chart uses the pool with the most money in it', () => {
  const pool = pickBiggestPool({
    data: [
      { attributes: { address: 'small', reserve_in_usd: '10' } },
      { attributes: { address: 'big', reserve_in_usd: '5000' } },
      { attributes: { reserve_in_usd: '99999' } },
    ],
  });
  assert.equal(pool, 'big');
  assert.equal(pickBiggestPool({ data: [] }), null);
});

test('search puts verified tokens first, then the most liquid', () => {
  const a = { ...parseJupiterToken({ ...JUP, id: 'a', isVerified: false, liquidity: 1e9 })! };
  const b = { ...parseJupiterToken({ ...JUP, id: 'b', isVerified: true, liquidity: 10 })! };
  const c = { ...parseJupiterToken({ ...JUP, id: 'c', isVerified: true, liquidity: 1000 })! };
  assert.deepEqual(sortSearch([a, b, c]).map((t) => t.mint), ['c', 'b', 'a']);
});

test('numbers are shown short and readable', () => {
  assert.equal(formatCompactUsd(1_234_567_890), '$1.23B');
  assert.equal(formatCompactUsd(45_600_000), '$45.6M');
  assert.equal(formatCompactUsd(512), '$512.00');
  assert.equal(formatCompactUsd(null), '–');
  assert.equal(formatCompact(250_000), '250K');
  assert.equal(formatCompact(2.5e12), '2.50T');
  assert.equal(formatPrice(187.456), '$187.46');
  assert.equal(formatPrice(0.00001234), '$0.00001234');
  assert.equal(formatPrice(0.5), '$0.5');
  assert.equal(formatPrice(0), '$0');
  assert.equal(formatPrice(undefined), '–');
  const now = Date.parse('2026-12-15T00:00:00Z');
  assert.equal(formatAge('2026-12-14T12:00:00Z', now), 'today');
  assert.equal(formatAge('2026-12-01T00:00:00Z', now), '14 days');
  assert.equal(formatAge('2025-12-15T00:00:00Z', now), '12 months');
  assert.equal(formatAge('2020-01-01T00:00:00Z', now), '6 years');
  assert.equal(formatAge('nope', now), '–');
  assert.equal(toMarketMint('SOL'), 'So11111111111111111111111111111111111111112');
});
