import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, verifyPin, needsUpgrade, ITERATIONS } from '../src/lib/pin';
import { parsePriceResponse, usdValue, formatUsd, formatChange } from '../src/lib/prices';

test('PIN hashing is fast now and old records still unlock, then ask for an upgrade', async () => {
  assert.equal(ITERATIONS, 2000);
  const t0 = Date.now();
  const fresh = await hashPin('482913');
  assert.ok(Date.now() - t0 < 500, 'new PIN hash should be quick');
  assert.equal(needsUpgrade(fresh), false);
  assert.equal(await verifyPin('482913', fresh), true);
  assert.equal(await verifyPin('482914', fresh), false);

  const legacy = await hashPin('482913', undefined, 60_000);
  assert.equal(await verifyPin('482913', legacy), true);
  assert.equal(await verifyPin('000000', legacy), false);
  assert.equal(needsUpgrade(legacy), true);
});

test('price parsing, USD values and formatting', () => {
  const p = parsePriceResponse({
    So11111111111111111111111111111111111111112: { usdPrice: 150.5, priceChange24h: -1.284, decimals: 9 },
    EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { usdPrice: 1, decimals: 6 },
    bad: { usdPrice: 'nope' },
  });
  assert.equal(p.size, 2);
  const sol = p.get('So11111111111111111111111111111111111111112')!;
  assert.equal(sol.usd, 150.5);
  assert.equal(sol.change24h, -1.284);
  assert.equal(p.get('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')!.change24h, null);
  assert.equal(parsePriceResponse(null).size, 0);

  assert.equal(usdValue(2_000_000_000n, 9, sol), 301);
  assert.equal(usdValue(1n, 9, undefined), null);
  assert.equal(formatUsd(1234.5), '$1,234.50');
  assert.equal(formatUsd(0.001), '<$0.01');
  assert.equal(formatUsd(null), '');
  assert.equal(formatChange(-1.284), '-1.28%');
  assert.equal(formatChange(3), '+3.00%');
});
