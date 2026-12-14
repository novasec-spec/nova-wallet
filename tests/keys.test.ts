import { test } from 'node:test';
import assert from 'node:assert/strict';
import { derivePath } from 'ed25519-hd-key';
import { mnemonicToSeedSync } from '@scure/bip39';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import {
  generateMnemonic,
  isValidMnemonic,
  keypairFromMnemonic,
  keypairFromSecret,
  normalizeMnemonic,
  parsePrivateKey,
  pickCheckPositions,
  slip10DeriveEd25519,
} from '../src/lib/keys';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

test('SLIP-0010 ed25519 official test vector 1', () => {
  const seed = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex');
  assert.equal(hex(slip10DeriveEd25519(seed, 'm')), '2b4be7f19ee27bbf30c667b642d5f4aa69fd169872f8fc3059c08ebae2eb19e7');
  assert.equal(hex(slip10DeriveEd25519(seed, "m/0'")), '68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3');
});

test('derivation matches ed25519-hd-key (the library Phantom-style wallets use) for several phrases and accounts', () => {
  for (let i = 0; i < 5; i++) {
    const m = generateMnemonic(i % 2 ? 24 : 12);
    const seed = mnemonicToSeedSync(m);
    for (const account of [0, 1, 7]) {
      const path = `m/44'/501'/${account}'/0'`;
      const expected = Keypair.fromSeed(derivePath(path, Buffer.from(seed).toString('hex')).key);
      const ours = keypairFromMnemonic(m, account);
      assert.equal(ours.publicKey.toBase58(), expected.publicKey.toBase58());
    }
  }
});

test('mnemonic validation and normalising', () => {
  const m = generateMnemonic();
  assert.equal(m.split(' ').length, 12);
  assert.ok(isValidMnemonic(m));
  assert.ok(isValidMnemonic('  ' + m.toUpperCase().replace(/ /g, '   ') + '\n'));
  assert.equal(normalizeMnemonic(' A  b\nC '), 'a b c');
  assert.equal(isValidMnemonic('hello world'), false);
  assert.equal(isValidMnemonic(m.split(' ').slice(0, 11).join(' ')), false);
});

test('private key import: base58 and id.json array, and bad input', () => {
  const kp = Keypair.generate();
  const b58 = bs58.encode(kp.secretKey);
  assert.deepEqual(parsePrivateKey(b58), kp.secretKey);
  assert.deepEqual(parsePrivateKey(JSON.stringify(Array.from(kp.secretKey))), kp.secretKey);
  assert.equal(parsePrivateKey('not a key'), null);
  assert.equal(parsePrivateKey('[1,2,3]'), null);
  assert.equal(keypairFromSecret({ kind: 'privateKey', secretKey: b58 }).publicKey.toBase58(), kp.publicKey.toBase58());
  // A secret key whose public half was tampered with must be refused.
  const bad = Uint8Array.from(kp.secretKey);
  bad[40] ^= 1;
  assert.throws(() => keypairFromSecret({ kind: 'privateKey', secretKey: bs58.encode(bad) }));
});

test('backup check picks distinct sorted positions', () => {
  const p = pickCheckPositions(12, 3);
  assert.equal(new Set(p).size, 3);
  assert.deepEqual([...p].sort((a, b) => a - b), p);
  assert.ok(p.every((x) => x >= 0 && x < 12));
});
