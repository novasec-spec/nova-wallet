import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAmount, parseAmount, toInputString } from '../src/lib/amount';
import { isWeakPin, isValidPin, hashPin, verifyPin, lockoutMs } from '../src/lib/pin';
import { parseScannedText, parseAddress } from '../src/lib/solana';
import { isValidRpcUrl } from '../src/lib/networks';

test('amount parsing is exact', () => {
  assert.equal(parseAmount('1', 9), 1_000_000_000n);
  assert.equal(parseAmount('0.000000001', 9), 1n);
  assert.equal(parseAmount('1,234.5', 6), 1_234_500_000n);
  assert.equal(parseAmount('.5', 2), 50n);
  assert.equal(parseAmount('0.1234567891', 9), null); // too many decimals
  assert.equal(parseAmount('abc', 9), null);
  assert.equal(parseAmount('-1', 9), null);
  assert.equal(parseAmount('', 9), null);
  assert.equal(parseAmount('3', 0), 3n);
});

test('amount formatting', () => {
  assert.equal(formatAmount(1_500_000_000n, 9), '1.5');
  assert.equal(formatAmount(1_234_567_000_000n, 9), '1,234.567');
  assert.equal(formatAmount(1n, 9), '0.000000001');
  assert.equal(formatAmount(1_234_567n, 6, 2), '1.23');
  assert.equal(formatAmount(-5_000n, 9), '-0.000005');
  assert.equal(toInputString(1_234_567_000_000n, 9), '1234.567');
});

test('PIN rules and hashing', async () => {
  assert.ok(isValidPin('482913'));
  assert.equal(isValidPin('12345'), false);
  assert.ok(isWeakPin('111111'));
  assert.ok(isWeakPin('123456'));
  assert.ok(isWeakPin('654321'));
  assert.equal(isWeakPin('482913'), false);
  const rec = await hashPin('482913', undefined, 1000);
  assert.ok(await verifyPin('482913', rec));
  assert.equal(await verifyPin('482914', rec), false);
  assert.equal(lockoutMs(4), 0);
  assert.equal(lockoutMs(5), 30_000);
  assert.equal(lockoutMs(6), 60_000);
  assert.equal(lockoutMs(50), 3_600_000);
});

test('addresses, QR codes and RPC links', () => {
  const addr = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
  assert.ok(parseAddress(addr));
  assert.equal(parseAddress(addr + 'x'), null);
  assert.equal(parseAddress('0x1234'), null);
  assert.deepEqual(parseScannedText(addr), { address: addr });
  assert.deepEqual(parseScannedText(`solana:${addr}?amount=1.5&label=Shop`), { address: addr, amount: '1.5', splToken: undefined });
  assert.equal(parseScannedText('solana:notanaddress'), null);
  assert.equal(parseScannedText(`solana:${addr}?amount=1e9`)?.amount, undefined);
  assert.ok(isValidRpcUrl('https://my-rpc.example.com/?api-key=abc'));
  assert.equal(isValidRpcUrl('http://insecure.example.com'), false);
});
