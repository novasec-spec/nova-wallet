import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, RefreshControl, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Body } from '../../components/ui';
import { colors } from '../../components/theme';
import { GlassBackground } from '../../components/glass';
import { useWallet } from '../../state/WalletContext';
import { fetchHistory, friendlyError, HistoryItem } from '../../lib/solana';
import { formatAmount } from '../../lib/amount';
import { explorerTxUrl } from '../../lib/networks';
import { knownToken, shortAddress } from '../../lib/tokens';

function describe(item: HistoryItem, network: Parameters<typeof knownToken>[0]) {
  const parts: string[] = [];
  for (const t of item.tokenChanges) {
    const sym = knownToken(network, t.mint)?.symbol ?? shortAddress(t.mint);
    parts.push(`${t.change > 0n ? '+' : ''}${formatAmount(t.change, t.decimals, 6)} ${sym}`);
  }
  // Leave out a SOL change that is only the network fee when tokens moved.
  const solOnlyFee = item.tokenChanges.length > 0 && item.solChange < 0n && -item.solChange <= item.feeLamports + 3_000_000n;
  if (item.solChange !== 0n && !solOnlyFee) parts.unshift(`${item.solChange > 0n ? '+' : ''}${formatAmount(item.solChange, 9, 6)} SOL`);
  const incoming = item.tokenChanges.some((t) => t.change > 0n) || (item.tokenChanges.length === 0 && item.solChange > 0n);
  const outgoing = item.tokenChanges.some((t) => t.change < 0n) || (item.tokenChanges.length === 0 && item.solChange < 0n);
  const kind = incoming && outgoing ? 'Swap' : incoming ? 'Received' : outgoing ? 'Sent' : 'Other';
  return { kind, text: parts.join('  ') || 'No balance change' };
}

export default function Activity() {
  const { connection, publicKey, settings, refreshTick } = useWallet();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const load = useCallback(
    async (more = false) => {
      if (!publicKey) return;
      setLoading(true);
      setError(null);
      try {
        const before = more && items?.length ? items[items.length - 1].signature : undefined;
        const page = await fetchHistory(connection, publicKey, 15, before);
        setDone(page.length < 15);
        setItems((prev) => (more && prev ? [...prev, ...page] : page));
      } catch (e) {
        setError(friendlyError(e));
      } finally {
        setLoading(false);
      }
    },
    [connection, publicKey, items],
  );

  useEffect(() => {
    setItems(null);
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, publicKey, refreshTick]);

  return (
    <View style={{ flex: 1 }}>
    <GlassBackground />
    <FlatList
      style={{ backgroundColor: 'transparent' }}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      data={items ?? []}
      keyExtractor={(i) => i.signature}
      refreshControl={<RefreshControl refreshing={loading && !!items} onRefresh={() => load(false)} tintColor={colors.primary} />}
      ListHeaderComponent={error ? <Banner kind="danger" title="Could not load activity">{error}</Banner> : undefined}
      ListEmptyComponent={
        loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> : <Body muted center>No transactions on {settings.network} yet.</Body>
      }
      onEndReached={() => !loading && !done && items?.length && load(true)}
      onEndReachedThreshold={0.4}
      renderItem={({ item }) => {
        const d = describe(item, settings.network);
        const icon = d.kind === 'Received' ? 'arrow-down' : d.kind === 'Sent' ? 'arrow-up' : d.kind === 'Swap' ? 'swap-horizontal' : 'ellipsis-horizontal';
        return (
          <Pressable
            onPress={() => Linking.openURL(explorerTxUrl(item.signature, settings.network))}
            style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 18, padding: 14 }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: d.kind === 'Received' ? 'rgba(25,211,162,0.18)' : d.kind === 'Sent' ? 'rgba(155,92,255,0.22)' : 'rgba(59,167,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={icon} size={20} color={item.ok ? colors.text : colors.danger} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{item.ok ? d.kind : `${d.kind} (failed)`}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {item.time ? new Date(item.time * 1000).toLocaleString() : 'Pending'} · {shortAddress(item.signature, 5)}
              </Text>
            </View>
            <Text style={{ color: d.kind === 'Received' ? colors.accent : colors.text, fontWeight: '600', maxWidth: 150, textAlign: 'right' }}>{d.text}</Text>
          </Pressable>
        );
      }}
    />
    </View>
  );
}
