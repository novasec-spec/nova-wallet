import { pbkdf2, pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';

export const PIN_LENGTH = 6;
/**
 * PIN hash cost. The hash sits in the same Keystore-encrypted storage as the recovery phrase,
 * so anyone able to read it could read the phrase directly; what actually stops PIN guessing
 * is the lockout below. 60,000 rounds of pure-JS PBKDF2 took several seconds on a phone,
 * so new PINs use 2,000 rounds, and older records are upgraded after the next correct entry.
 */
export const ITERATIONS = 2_000;

export interface PinRecord {
  salt: string;
  hash: string;
  iterations: number;
}

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/** Rejects PINs like 000000 or 123456 that anyone would try first. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const up = '0123456789012345';
  const down = '9876543210987654';
  return up.includes(pin) || down.includes(pin);
}

export async function hashPin(pin: string, salt?: Uint8Array, iterations = ITERATIONS): Promise<PinRecord> {
  const s = salt ?? randomBytes(16);
  const data = new TextEncoder().encode(pin);
  // Cheap enough to run in one go; only the old, expensive records still go through the async version.
  const hash =
    iterations <= 10_000
      ? pbkdf2(sha256, data, s, { c: iterations, dkLen: 32 })
      : await pbkdf2Async(sha256, data, s, { c: iterations, dkLen: 32, asyncTick: 250 });
  return { salt: bytesToHex(s), hash: bytesToHex(hash), iterations };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPin(pin: string, record: PinRecord): Promise<boolean> {
  const check = await hashPin(pin, hexToBytes(record.salt), record.iterations);
  return constantTimeEqual(check.hash, record.hash);
}

/** True for records made with the old, slow settings. Re-hash them after a correct PIN. */
export function needsUpgrade(record: PinRecord): boolean {
  return record.iterations !== ITERATIONS;
}

/** Wait time after wrong tries: none for the first 4, then 30 s, 1, 2, 4 ... minutes, capped at 1 hour. */
export function lockoutMs(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  return Math.min(30_000 * 2 ** (failedAttempts - 5), 60 * 60_000);
}
