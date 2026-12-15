import { useCallback, useEffect, useState } from 'react';
import { useWallet } from './WalletContext';
import { fetchBalances, getMintInfo, TokenHolding, friendlyError } from '../lib/solana';
import { featuredTokens, lookupTokenMeta, shortAddress, SOL_INFO, TokenInfo } from '../lib/tokens';

export interface TokenRow extends TokenInfo {
  amount: bigint;
  holding?: TokenHolding; // missing for SOL and for added tokens you don't hold yet
  custom?: boolean;
  featured?: boolean; // one of your own tokens (KILE, JESUS), always shown on Mainnet
}

const cache = new Map<string, TokenRow[]>();

export function useBalances() {
  const { connection, publicKey, settings, refreshTick, watchTokenAccounts } = useWallet();
  const key = `${settings.network}:${publicKey?.toBase58()}`;
  const [rows, setRows] = useState<TokenRow[] | null>(cache.get(key) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // silent: a background refresh (live update or timer) that shouldn't show a spinner.
  const load = useCallback(async (silent = false) => {
    if (!publicKey) return;
    if (!silent) setLoading(true);
    if (!silent) setError(null);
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
      const featured = featuredTokens(settings.network);
      for (const f of featured) {
        const have = list.find((r) => r.mint === f.mint);
        if (have) {
          have.featured = true;
          continue;
        }
        const info = await getMintInfo(connection, f.mint);
        if (!info) continue;
        const m = await lookupTokenMeta(connection, settings.network, f.mint, info.programId);
        list.push({
          mint: f.mint,
          symbol: m.symbol || f.symbol,
          name: m.name || f.name,
          decimals: info.decimals,
          icon: m.icon,
          amount: 0n,
          featured: true,
        });
      }
      // SOL first, then your own tokens in the order above, then everything else as it came.
      const rank = (r: TokenRow) => (r.mint === SOL_INFO.mint ? -1 : r.featured ? featured.findIndex((f) => f.mint === r.mint) : featured.length);
      list.sort((a, b) => rank(a) - rank(b));
      cache.set(key, list);
      setRows(list);
      watchTokenAccounts(list.flatMap((r) => (r.holding ? [r.holding.tokenAccount] : [])));
      setError(null);
    } catch (e) {
      if (!silent || !cache.get(key)) setError(friendlyError(e));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [connection, publicKey, settings.network, settings.customTokens, key, watchTokenAccounts]);

  useEffect(() => {
    setRows(cache.get(key) ?? null);
    load(cache.has(key));
  }, [load, refreshTick, key]);

  const reload = useCallback(() => load(false), [load]);
  return { rows, loading, error, reload };
}
