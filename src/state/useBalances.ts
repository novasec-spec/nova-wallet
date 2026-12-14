import { useCallback, useEffect, useState } from 'react';
import { useWallet } from './WalletContext';
import { fetchBalances, getMintInfo, TokenHolding, friendlyError } from '../lib/solana';
import { lookupTokenMeta, shortAddress, SOL_INFO, TokenInfo } from '../lib/tokens';

export interface TokenRow extends TokenInfo {
  amount: bigint;
  holding?: TokenHolding; // missing for SOL and for added tokens you don't hold yet
  custom?: boolean;
}

const cache = new Map<string, TokenRow[]>();

export function useBalances() {
  const { connection, publicKey, settings, refreshTick } = useWallet();
  const key = `${settings.network}:${publicKey?.toBase58()}`;
  const [rows, setRows] = useState<TokenRow[] | null>(cache.get(key) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!publicKey) return;
    setLoading(true);
    setError(null);
    try {
      const b = await fetchBalances(connection, publicKey);
      const list: TokenRow[] = [{ ...SOL_INFO, amount: b.lamports }];
      const metas = await Promise.all(b.tokens.map((t) => lookupTokenMeta(connection, settings.network, t.mint, t.programId)));
      b.tokens.forEach((t, i) => {
        const m = metas[i];
        list.push({
          mint: t.mint,
          symbol: m.symbol || shortAddress(t.mint),
          name: m.name || 'Unknown token',
          decimals: t.decimals,
          icon: m.icon,
          amount: t.amount,
          holding: t,
        });
      });
      for (const mint of settings.customTokens[settings.network] ?? []) {
        if (list.some((r) => r.mint === mint)) continue;
        const [info, m] = await Promise.all([getMintInfo(connection, mint), lookupTokenMeta(connection, settings.network, mint)]);
        if (!info) continue;
        list.push({
          mint,
          symbol: m.symbol || shortAddress(mint),
          name: m.name || 'Added token',
          decimals: info.decimals,
          icon: m.icon,
          amount: 0n,
          custom: true,
        });
      }
      cache.set(key, list);
      setRows(list);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [connection, publicKey, settings.network, settings.customTokens, key]);

  useEffect(() => {
    setRows(cache.get(key) ?? null);
    load();
  }, [load, refreshTick, key]);

  return { rows, loading, error, reload: load };
}
