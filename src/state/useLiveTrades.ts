import { useEffect, useRef, useState } from 'react';
import { Connection, PublicKey, VersionedTransactionResponse } from '@solana/web3.js';
import { decodeSwap, SwapTx, TokenBal, toTrade } from '../lib/live';
import type { Trade } from '../lib/market';
import { WSOL_MINT } from '../lib/tokens';

const MAX_QUEUE = 24; // on a busy token, keep the newest and skip the rest
const WORKERS = 2; // how many transactions are read at once, to stay inside public RPC limits

function toSwapTx(signature: string, r: VersionedTransactionResponse): SwapTx | null {
  const meta = r.meta;
  if (!meta) return null;
  const keys = r.transaction.message.staticAccountKeys;
  if (!keys.length) return null;
  const bal = (list: typeof meta.preTokenBalances): TokenBal[] =>
    (list ?? []).map((b) => ({ mint: b.mint, owner: b.owner, amount: b.uiTokenAmount.amount, decimals: b.uiTokenAmount.decimals }));
  return {
    signature,
    blockTime: r.blockTime ?? null,
    failed: meta.err != null,
    fee: meta.fee,
    signer: keys[0].toBase58(),
    preLamports: meta.preBalances[0] ?? 0,
    postLamports: meta.postBalances[0] ?? 0,
    pre: bal(meta.preTokenBalances),
    post: bal(meta.postTokenBalances),
  };
}

/**
 * Streams buys and sells of a token the moment Solana confirms them, by listening to its pool.
 * Only reads public chain data; nothing about this wallet is sent.
 */
export function useLiveTrades(opts: {
  connection: Connection;
  enabled: boolean;
  mint: string;
  pool: string | null;
  quoteMint?: string | null;
  quoteUsd: number | null;
  marketPrice: number | null;
  onTrade: (t: Trade) => void;
}) {
  const { connection, enabled, mint, pool } = opts;
  const quoteMint = opts.quoteMint || WSOL_MINT;
  const [streaming, setStreaming] = useState(false);
  // The latest values, read by the listener without restarting it.
  const latest = useRef(opts);
  latest.current = opts;

  useEffect(() => {
    if (!enabled || !pool) return;
    let poolKey: PublicKey;
    try {
      poolKey = new PublicKey(pool);
    } catch {
      return;
    }
    let alive = true;
    const queue: string[] = [];
    const seen = new Set<string>();
    let running = 0;

    const pump = () => {
      while (alive && running < WORKERS && queue.length) {
        const sig = queue.shift()!;
        running++;
        connection
          .getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
          .then((r) => {
            if (!alive || !r) return;
            const tx = toSwapTx(sig, r);
            if (!tx) return;
            const swap = decodeSwap(tx, mint, quoteMint);
            if (!swap) return;
            const o = latest.current;
            o.onTrade(toTrade(tx, swap, o.quoteUsd, o.marketPrice));
          })
          .catch(() => {})
          .finally(() => {
            running--;
            pump();
          });
      }
    };

    let id: number | null = null;
    try {
      id = connection.onLogs(
        poolKey,
        (logs) => {
          if (logs.err || seen.has(logs.signature)) return;
          seen.add(logs.signature);
          if (seen.size > 500) seen.clear();
          queue.push(logs.signature);
          if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
          pump();
        },
        'confirmed',
      );
      setStreaming(true);
    } catch {
      setStreaming(false);
    }
    return () => {
      alive = false;
      setStreaming(false);
      if (id != null) connection.removeOnLogsListener(id).catch(() => {});
    };
  }, [connection, enabled, mint, pool, quoteMint]);

  return { streaming };
}
