import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { vault, DEFAULT_SETTINGS, Settings } from '../lib/vault';
import { hashPin, lockoutMs, needsUpgrade, verifyPin } from '../lib/pin';
import { keypairFromSecret, WalletSecret } from '../lib/keys';
import { NETWORKS, NetworkInfo } from '../lib/networks';
import { makeConnection } from '../lib/solana';
import { PinPad } from '../components/PinPad';
import { colors } from '../components/theme';
import { GlassBackground } from '../components/glass';

type Status = 'loading' | 'empty' | 'locked' | 'ready';

interface WalletCtx {
  status: Status;
  publicKey: PublicKey | null;
  settings: Settings;
  network: NetworkInfo;
  rpcUrl: string;
  connection: Connection;
  jupiterKey: string | null;
  refreshTick: number;
  refresh: () => void;
  /** True while balances are being watched live (wallet open and unlocked). */
  live: boolean;
  /** When the last live update arrived (ms), or 0. */
  lastLiveUpdate: number;
  /** Token accounts to watch for incoming coins, set by the balances hook. */
  watchTokenAccounts: (addresses: string[]) => void;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  setJupiterKey: (key: string) => Promise<void>;
  setupWallet: (secret: WalletSecret, pin: string, opts: { biometrics: boolean; backedUp: boolean }) => Promise<void>;
  checkPin: (pin: string) => Promise<{ ok: boolean; waitMs: number }>;
  unlock: () => void;
  lock: () => void;
  biometricsAvailable: () => Promise<boolean>;
  promptBiometrics: (reason: string) => Promise<boolean>;
  /** Asks for the fingerprint or PIN. Resolves true only if the person proved it is them. */
  confirmIdentity: (reason: string) => Promise<boolean>;
  /** Asks for fingerprint/PIN, then hands a signer to fn. The key is only in memory for that call. */
  withSigner: <T>(reason: string, fn: (signer: Keypair) => Promise<T>) => Promise<T | null>;
  revealSecret: () => Promise<WalletSecret | null>;
  changePin: (newPin: string) => Promise<void>;
  wipe: () => Promise<void>;
}

const Ctx = createContext<WalletCtx | null>(null);

export function useWallet(): WalletCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWallet outside WalletProvider');
  return v;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [publicKey, setPublicKey] = useState<PublicKey | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [jupiterKey, setJupiterKeyState] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [watched, setWatched] = useState('');
  const [appActive, setAppActive] = useState(true);
  const [lastLiveUpdate, setLastLiveUpdate] = useState(0);
  const [authReq, setAuthReq] = useState<{ reason: string; resolve: (ok: boolean) => void } | null>(null);
  const backgroundAt = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    (async () => {
      const [pk, s, jk] = await Promise.all([vault.getPublicKey(), vault.getSettings(), vault.getJupiterKey()]);
      setSettings(s);
      setJupiterKeyState(jk);
      if (pk) {
        setPublicKey(new PublicKey(pk));
        setStatus('locked');
      } else setStatus('empty');
    })().catch(() => setStatus('empty'));
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  // Auto-lock when the app has been in the background long enough.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        backgroundAt.current = Date.now();
        if (settingsRef.current.autoLockMinutes === 0) setStatus((s) => (s === 'ready' ? 'locked' : s));
      } else if (state === 'active' && backgroundAt.current) {
        const away = Date.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (away >= settingsRef.current.autoLockMinutes * 60_000) setStatus((s) => (s === 'ready' ? 'locked' : s));
      }
    });
    return () => sub.remove();
  }, []);

  const network = NETWORKS[settings.network];
  const rpcUrl = settings.customRpc[settings.network] || network.defaultRpc;
  const connection = useMemo(() => makeConnection(rpcUrl), [rpcUrl]);

  const live = status === 'ready' && !!publicKey && appActive;

  const watchTokenAccounts = useCallback((addresses: string[]) => {
    const next = [...new Set(addresses)].sort().join(',');
    setWatched((cur) => (cur === next ? cur : next));
  }, []);

  // Live balances: listen for changes on the wallet and its token accounts, and refresh
  // every 30 seconds as a fallback, only while the app is open and unlocked.
  useEffect(() => {
    if (!live || !publicKey) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setLastLiveUpdate(Date.now());
        setRefreshTick((t) => t + 1);
      }, 1200);
    };
    const ids: number[] = [];
    const accounts = [publicKey, ...watched.split(',').filter(Boolean).map((a) => new PublicKey(a))];
    for (const acc of accounts) {
      try {
        ids.push(connection.onAccountChange(acc, bump, { commitment: 'confirmed' }));
      } catch {
        // Some RPCs have no live updates; the 30 second refresh still runs.
      }
    }
    const poll = setInterval(() => setRefreshTick((t) => t + 1), 30_000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      for (const id of ids) connection.removeAccountChangeListener(id).catch(() => {});
    };
  }, [live, publicKey, connection, watched]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    await vault.setSettings(next);
  }, []);

  const checkPin = useCallback(async (pin: string) => {
    const record = await vault.getPin();
    const attempts = await vault.getAttempts();
    const wait = lockoutMs(attempts.count) - (Date.now() - attempts.last);
    if (wait > 0) return { ok: false, waitMs: wait };
    if (!record) return { ok: false, waitMs: 0 };
    const ok = await verifyPin(pin, record);
    if (ok) {
      await vault.setAttempts({ count: 0, last: 0 });
      // One-time move from the old slow PIN hash to the fast one.
      if (needsUpgrade(record)) await vault.setPin(await hashPin(pin));
      return { ok: true, waitMs: 0 };
    }
    const next = { count: attempts.count + 1, last: Date.now() };
    await vault.setAttempts(next);
    return { ok: false, waitMs: lockoutMs(next.count) };
  }, []);

  const biometricsAvailable = useCallback(async () => {
    try {
      return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
    } catch {
      return false;
    }
  }, []);

  const promptBiometrics = useCallback(async (reason: string) => {
    try {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Use PIN', disableDeviceFallback: true });
      return r.success;
    } catch {
      return false;
    }
  }, []);

  const confirmIdentity = useCallback(
    (reason: string) =>
      new Promise<boolean>((resolve) => {
        setAuthReq({ reason, resolve });
      }),
    [],
  );

  const withSigner = useCallback(
    async <T,>(reason: string, fn: (signer: Keypair) => Promise<T>): Promise<T | null> => {
      if (!(await confirmIdentity(reason))) return null;
      let signer: Keypair | null = null;
      const cached = await vault.loadSigner();
      if (cached) {
        try {
          const kp = Keypair.fromSecretKey(bs58.decode(cached));
          if (!publicKey || kp.publicKey.equals(publicKey)) signer = kp;
        } catch {
          signer = null;
        }
      }
      if (!signer) {
        // Deriving from the phrase is slow in pure JS, so do it once and keep the result in secure storage.
        const secret = await vault.loadSecret();
        if (!secret) throw new Error('No wallet key found on this phone.');
        signer = keypairFromSecret(secret);
        if (publicKey && !signer.publicKey.equals(publicKey)) throw new Error('Stored key does not match this wallet. Stopped.');
        await vault.saveSigner(bs58.encode(signer.secretKey));
      }
      // The key lives only in this call's memory; it is never stored or sent anywhere.
      return fn(signer);
    },
    [confirmIdentity, publicKey],
  );

  const revealSecret = useCallback(async () => {
    if (!(await confirmIdentity('Show your recovery phrase'))) return null;
    return vault.loadSecret();
  }, [confirmIdentity]);

  const setupWallet = useCallback(
    async (secret: WalletSecret, pin: string, opts: { biometrics: boolean; backedUp: boolean }) => {
      const kp = keypairFromSecret(secret);
      const pk = kp.publicKey;
      await vault.saveWallet(secret, pk.toBase58());
      await vault.saveSigner(bs58.encode(kp.secretKey));
      await vault.setPin(await hashPin(pin));
      await vault.setAttempts({ count: 0, last: 0 });
      await updateSettings({ biometrics: opts.biometrics, backedUp: opts.backedUp });
      setPublicKey(pk);
      setStatus('ready');
    },
    [updateSettings],
  );

  const changePin = useCallback(async (newPin: string) => {
    await vault.setPin(await hashPin(newPin));
  }, []);

  const wipe = useCallback(async () => {
    await vault.wipe();
    setPublicKey(null);
    setSettings(DEFAULT_SETTINGS);
    setJupiterKeyState(null);
    setStatus('empty');
  }, []);

  const setJupiterKey = useCallback(async (key: string) => {
    await vault.setJupiterKey(key);
    setJupiterKeyState(key.trim() || null);
  }, []);

  const value: WalletCtx = {
    status,
    publicKey,
    settings,
    network,
    rpcUrl,
    connection,
    jupiterKey,
    refreshTick,
    refresh: () => setRefreshTick((t) => t + 1),
    live,
    lastLiveUpdate,
    watchTokenAccounts,
    updateSettings,
    setJupiterKey,
    setupWallet,
    checkPin,
    unlock: () => setStatus('ready'),
    lock: () => setStatus((s) => (s === 'ready' ? 'locked' : s)),
    biometricsAvailable,
    promptBiometrics,
    confirmIdentity,
    withSigner,
    revealSecret,
    changePin,
    wipe,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <AuthModal
        request={authReq}
        biometrics={settings.biometrics}
        checkPin={checkPin}
        promptBiometrics={promptBiometrics}
        onDone={(ok) => {
          authReq?.resolve(ok);
          setAuthReq(null);
        }}
      />
    </Ctx.Provider>
  );
}

function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`;
}

export function usePinEntry(checkPin: WalletCtx['checkPin'], onOk: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const submit = async (pin: string) => {
    setBusy(true);
    // Let the spinner draw before the hash work starts.
    await new Promise((r) => setTimeout(r, 16));
    const r = await checkPin(pin);
    setBusy(false);
    if (r.ok) {
      setError(null);
      onOk();
    } else {
      setError(r.waitMs > 0 ? `Too many wrong tries. Wait ${formatWait(r.waitMs)}.` : 'Wrong PIN.');
      setResetKey((k) => k + 1);
    }
  };
  return { error, busy, resetKey, submit };
}

function AuthModal({
  request,
  biometrics,
  checkPin,
  promptBiometrics,
  onDone,
}: {
  request: { reason: string } | null;
  biometrics: boolean;
  checkPin: WalletCtx['checkPin'];
  promptBiometrics: WalletCtx['promptBiometrics'];
  onDone: (ok: boolean) => void;
}) {
  const pin = usePinEntry(checkPin, () => onDone(true));
  const tryBio = useCallback(async () => {
    if (request && (await promptBiometrics(request.reason))) onDone(true);
  }, [request, promptBiometrics, onDone]);

  useEffect(() => {
    if (request && biometrics) tryBio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  return (
    <Modal visible={!!request} animationType="slide" onRequestClose={() => onDone(false)}>
      <View style={st.modal}>
        <GlassBackground />
        <PinPad
          title="Confirm it's you"
          subtitle={request?.reason}
          error={pin.error}
          busy={pin.busy}
          resetKey={pin.resetKey}
          onComplete={pin.submit}
          onBiometric={biometrics ? tryBio : undefined}
        />
        <Pressable onPress={() => onDone(false)} style={{ padding: 16 }}>
          <Text style={{ color: colors.muted, fontSize: 16, fontWeight: '600' }}>Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  modal: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
});
