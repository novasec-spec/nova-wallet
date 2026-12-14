/**
 * Key handling: seed phrases, SLIP-0010 ed25519 derivation and private-key import.
 *
 * Security rules for this file (and the whole app):
 *  - Never log, print, send or persist a seed phrase or secret key outside the vault (secure store).
 *  - Keys are derived in memory only when needed (signing, showing the backup) and dropped after.
 */
import { generateMnemonic as bip39Generate, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

const HARDENED = 0x80000000;
const ED25519_SEED = new TextEncoder().encode('ed25519 seed');

/** The same derivation path Phantom, Solflare and the Solana CLI use: m/44'/501'/<account>'/0' */
export function derivationPath(account = 0): string {
  return `m/44'/501'/${account}'/0'`;
}

export function generateMnemonic(words: 12 | 24 = 12): string {
  return bip39Generate(wordlist, words === 24 ? 256 : 128);
}

/** Lower-cases, trims and collapses spaces so pasted phrases still validate. */
export function normalizeMnemonic(input: string): string {
  return input.trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ');
}

export function isValidMnemonic(input: string): boolean {
  const m = normalizeMnemonic(input);
  const count = m.split(' ').length;
  if (![12, 15, 18, 21, 24].includes(count)) return false;
  return validateMnemonic(m, wordlist);
}

function ser32(i: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, i >>> 0, false);
  return b;
}

/** SLIP-0010 ed25519 derivation (hardened only). Returns the 32-byte private seed. */
export function slip10DeriveEd25519(seed: Uint8Array, path: string): Uint8Array {
  if (!/^m(\/\d+')*$/.test(path)) throw new Error('Only hardened paths like m/44\'/501\'/0\'/0\' are supported');
  let I = hmac(sha512, ED25519_SEED, seed);
  let key = I.slice(0, 32);
  let chain = I.slice(32);
  const segments = path.split('/').slice(1);
  for (const seg of segments) {
    const index = (parseInt(seg.slice(0, -1), 10) + HARDENED) >>> 0;
    const data = new Uint8Array(1 + 32 + 4);
    data.set([0], 0);
    data.set(key, 1);
    data.set(ser32(index), 33);
    I = hmac(sha512, chain, data);
    key = I.slice(0, 32);
    chain = I.slice(32);
  }
  return key;
}

export function keypairFromMnemonic(mnemonic: string, account = 0, passphrase = ''): Keypair {
  const seed = mnemonicToSeedSync(normalizeMnemonic(mnemonic), passphrase);
  const priv = slip10DeriveEd25519(seed, derivationPath(account));
  return Keypair.fromSeed(priv);
}

/**
 * Accepts a private key as exported by Phantom/Solflare (base58, 64 bytes)
 * or as a Solana CLI id.json array ([12, 34, ...], 64 numbers).
 */
export function parsePrivateKey(input: string): Uint8Array | null {
  const text = input.trim();
  try {
    if (text.startsWith('[')) {
      const arr = JSON.parse(text);
      if (!Array.isArray(arr) || arr.length !== 64 || arr.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
      return Uint8Array.from(arr);
    }
    const bytes = bs58.decode(text);
    return bytes.length === 64 ? bytes : null;
  } catch {
    return null;
  }
}

export function keypairFromPrivateKey(secret: Uint8Array): Keypair {
  // fromSecretKey checks that the public half matches the private half.
  return Keypair.fromSecretKey(secret);
}

/** What the vault stores. Only ever lives in the secure store and in memory. */
export type WalletSecret =
  | { kind: 'mnemonic'; mnemonic: string; account: number }
  | { kind: 'privateKey'; secretKey: string /* base58 */ };

export function keypairFromSecret(secret: WalletSecret): Keypair {
  if (secret.kind === 'mnemonic') return keypairFromMnemonic(secret.mnemonic, secret.account);
  const bytes = bs58.decode(secret.secretKey);
  return keypairFromPrivateKey(bytes);
}

/** Picks a few word positions for the "check your backup" step. */
export function pickCheckPositions(wordCount: number, howMany = 3, rand: () => number = Math.random): number[] {
  const all = Array.from({ length: wordCount }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, howMany).sort((a, b) => a - b);
}

export { wordlist };
