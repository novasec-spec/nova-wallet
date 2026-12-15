/**
 * Everything the app keeps on the phone goes through expo-secure-store,
 * which encrypts with a key held in the Android Keystore (iOS: Keychain).
 * Nothing here is ever logged or sent over the network.
 */
import * as SecureStore from 'expo-secure-store';
import type { WalletSecret } from './keys';
import type { PinRecord } from './pin';
import type { NetworkId } from './networks';

const OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

const K = {
  secret: 'nw.secret.v1',
  pubkey: 'nw.pubkey.v1',
  pin: 'nw.pin.v1',
  attempts: 'nw.pinAttempts.v1',
  settings: 'nw.settings.v1',
  jupiterKey: 'nw.jupiterKey.v1',
  /** The derived signing key (base58). Same protection as the phrase; saves re-deriving it on every send. */
  signer: 'nw.signer.v1',
};

export interface Settings {
  network: NetworkId;
  customRpc: Partial<Record<NetworkId, string>>;
  biometrics: boolean;
  autoLockMinutes: number; // 0 = lock as soon as the app leaves the screen
  customTokens: Partial<Record<NetworkId, string[]>>;
  slippageBps: number;
  hideZeroBalances: boolean;
  backedUp: boolean;
  /** Hide amounts on the wallet screen (tap the eye to show them). */
  hideBalances: boolean;
  /** Saved people and places to send to. Addresses are the same on every network. */
  contacts: Contact[];
  /** Tokens you starred to follow in Market (mainnet mint addresses). */
  watchlist: string[];
  chartMode?: 'line' | 'candles';
}

export interface Contact {
  name: string;
  address: string;
}

export const DEFAULT_SETTINGS: Settings = {
  network: 'devnet',
  customRpc: {},
  biometrics: false,
  autoLockMinutes: 1,
  customTokens: {},
  slippageBps: 50,
  hideZeroBalances: false,
  backedUp: false,
  hideBalances: false,
  contacts: [],
  watchlist: [],
};

async function getJson<T>(key: string): Promise<T | null> {
  const raw = await SecureStore.getItemAsync(key, OPTS);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function setJson(key: string, value: unknown): Promise<void> {
  await SecureStore.setItemAsync(key, JSON.stringify(value), OPTS);
}

export const vault = {
  async hasWallet(): Promise<boolean> {
    return !!(await SecureStore.getItemAsync(K.pubkey, OPTS));
  },
  getPublicKey: () => SecureStore.getItemAsync(K.pubkey, OPTS),
  async saveWallet(secret: WalletSecret, publicKey: string): Promise<void> {
    await setJson(K.secret, secret);
    await SecureStore.setItemAsync(K.pubkey, publicKey, OPTS);
  },
  /** Only call right before signing or showing the backup, after the PIN/fingerprint check. */
  loadSecret: () => getJson<WalletSecret>(K.secret),

  /** Only call right before signing, after the PIN/fingerprint check. */
  loadSigner: () => SecureStore.getItemAsync(K.signer, OPTS),
  saveSigner: (secretKeyBase58: string) => SecureStore.setItemAsync(K.signer, secretKeyBase58, OPTS),

  getPin: () => getJson<PinRecord>(K.pin),
  setPin: (record: PinRecord) => setJson(K.pin, record),
  async getAttempts(): Promise<{ count: number; last: number }> {
    return (await getJson<{ count: number; last: number }>(K.attempts)) ?? { count: 0, last: 0 };
  },
  setAttempts: (v: { count: number; last: number }) => setJson(K.attempts, v),

  async getSettings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...((await getJson<Partial<Settings>>(K.settings)) ?? {}) };
  },
  setSettings: (s: Settings) => setJson(K.settings, s),

  getJupiterKey: () => SecureStore.getItemAsync(K.jupiterKey, OPTS),
  async setJupiterKey(value: string): Promise<void> {
    if (value.trim()) await SecureStore.setItemAsync(K.jupiterKey, value.trim(), OPTS);
    else await SecureStore.deleteItemAsync(K.jupiterKey, OPTS);
  },

  /** Removes the wallet from this phone. Coins stay on the blockchain; the seed phrase restores them. */
  async wipe(): Promise<void> {
    for (const key of Object.values(K)) await SecureStore.deleteItemAsync(key, OPTS);
  },
};
