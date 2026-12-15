import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, Chip, IconButton, Input, Label, Screen, TokenAvatar } from '../../components/ui';
import { NetworkBadge } from '../../components/NetworkBadge';
import { colors } from '../../components/theme';
import { useWallet } from '../../state/WalletContext';
import { useBalances, TokenRow } from '../../state/useBalances';
import { usePrices } from '../../state/usePrices';
import { formatChange, formatUsd, Price } from '../../lib/prices';
import { knownTokens, SOL_INFO, WSOL_MINT } from '../../lib/tokens';
import { parseAddress } from '../../lib/solana';
import { fetchTokenStats, fetchTrending, formatCompactUsd, formatPrice, searchTokens, TokenStats } from '../../lib/market';

type Interval = '1h' | '6h' | '24h';

/** A row for a token we have full market stats for (trending, search, watchlist). */
const StatsRow = React.memo(function StatsRow({ t, interval = '24h', onPress }: { t: TokenStats; interval?: Interval; onPress: () => void }) {
  const change = t.periods[interval]?.priceChange ?? null;
  const up = (change ?? 0) >= 0;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      {t.icon ? <Image source={{ uri: t.icon }} style={s.icon} /> : <TokenAvatar symbol={t.symbol ?? '?'} />}
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={s.symbol} numberOfLines={1}>
            {t.symbol ?? 'Token'}
          </Text>
          {t.verified && <Ionicons name="checkmark-circle" size={14} color={colors.primary} />}
        </View>
        <Text style={s.name} numberOfLines={1}>
          {t.marketCap != null ? `MC ${formatCompactUsd(t.marketCap)}` : t.name ?? ''}
          {t.periods['24h']?.volume != null ? ` · Vol ${formatCompactUsd(t.periods['24h']?.volume)}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={s.price}>{t.price != null ? formatPrice(t.price) : 'No price'}</Text>
        {change != null && (
          <View style={[s.change, { backgroundColor: up ? 'rgba(25,211,162,0.15)' : 'rgba(255,90,110,0.15)' }]}>
            <Ionicons name={up ? 'caret-up' : 'caret-down'} size={11} color={up ? colors.accent : colors.danger} />
            <Text style={{ color: up ? colors.accent : colors.danger, fontSize: 12, fontWeight: '700' }}>{formatChange(change)}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
});

type Item = { mint: string; symbol: string; name: string; icon?: string };

const MarketRow = React.memo(function MarketRow({ item, price, onPress }: { item: Item; price?: Price; onPress: () => void }) {
  const up = (price?.change24h ?? 0) >= 0;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      {item.icon ? <Image source={{ uri: item.icon }} style={s.icon} /> : <TokenAvatar symbol={item.symbol} />}
      <View style={{ flex: 1 }}>
        <Text style={s.symbol}>{item.symbol}</Text>
        <Text style={s.name} numberOfLines={1}>
          {item.name}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={s.price}>{price ? formatUsd(price.usd) : 'No price yet'}</Text>
        {price?.change24h != null && (
          <View style={[s.change, { backgroundColor: up ? 'rgba(25,211,162,0.15)' : 'rgba(255,90,110,0.15)' }]}>
            <Ionicons name={up ? 'caret-up' : 'caret-down'} size={11} color={up ? colors.accent : colors.danger} />
            <Text style={{ color: up ? colors.accent : colors.danger, fontSize: 12, fontWeight: '700' }}>{formatChange(price.change24h)}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
});

export default function Market() {
  const navigation = useNavigation();
  const { network, settings, updateSettings, refresh, jupiterKey } = useWallet();
  const [query, setQuery] = useState('');
  const [queryError, setQueryError] = useState<string | null>(null);
  const [interval, setInterval_] = useState<Interval>('24h');
  const [trending, setTrending] = useState<TokenStats[] | null>(null);
  const [watch, setWatch] = useState<TokenStats[]>([]);
  const [results, setResults] = useState<TokenStats[] | null>(null);
  const [searching, setSearching] = useState(false);
  const watchlist = settings.watchlist ?? [];
  const watchKey = watchlist.join(',');

  // Trending and watchlist refresh every minute while this tab is open.
  const loadMarket = useCallback(
    async (force = false) => {
      if (!network.isMainnet) return;
      const [tr, ws] = await Promise.all([
        fetchTrending(interval, 20, jupiterKey),
        Promise.all(watchKey.split(',').filter(Boolean).map((m) => fetchTokenStats(m, jupiterKey, force))),
      ]);
      setTrending(tr);
      setWatch(ws.filter(Boolean) as TokenStats[]);
    },
    [network.isMainnet, interval, jupiterKey, watchKey],
  );
  useFocusEffect(
    useCallback(() => {
      loadMarket();
      const id = setInterval(() => loadMarket(true), 60_000);
      return () => clearInterval(id);
    }, [loadMarket]),
  );

  // Typing a name or symbol searches all Solana tokens; an address still opens directly.
  useEffect(() => {
    const q = query.trim();
    if (!network.isMainnet || q.length < 2 || parseAddress(q)) {
      setResults(null);
      return;
    }
    setSearching(true);
    const id = setTimeout(async () => {
      const r = await searchTokens(q, jupiterKey);
      setResults(r);
      setSearching(false);
    }, 400);
    return () => {
      clearTimeout(id);
      setSearching(false);
    };
  }, [query, network.isMainnet, jupiterKey]);
  const { rows, loading } = useBalances();

  React.useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <NetworkBadge /> });
  }, [navigation]);

  const yours: Item[] = useMemo(() => (rows ?? []).filter((r: TokenRow) => r.featured), [rows]);
  const popular: Item[] = useMemo(() => {
    const icons = new Map((rows ?? []).map((r) => [r.mint, r.icon]));
    return [SOL_INFO, ...knownTokens(settings.network).filter((t) => t.mint !== WSOL_MINT)].map((t) => ({ ...t, icon: icons.get(t.mint) ?? t.icon }));
  }, [rows, settings.network]);
  const prices = usePrices([...yours, ...popular].map((t) => t.mint));

  if (!network.isMainnet) {
    return (
      <Screen>
        <Card>
          <Label>Market</Label>
          <Body>Prices, and buying and selling, work on Mainnet. You're on {network.label}, where coins are only for testing.</Body>
          <Button title="Switch to Mainnet" icon="globe-outline" onPress={() => updateSettings({ network: 'mainnet-beta' })} />
        </Card>
      </Screen>
    );
  }

  const open = (mint: string) => router.push({ pathname: '/token', params: { mint } });

  // Paste any token address to open it; unknown ones are added to your list so they get a page.
  const go = async (text = query) => {
    const t = text.trim();
    if (!t) return;
    if (!parseAddress(t)) {
      if (results && results.length > 0) return open(results[0].mint);
      return setQueryError(t.length < 2 ? 'Type at least two letters.' : 'No token found with that name or address.');
    }
    setQueryError(null);
    const inList = (rows ?? []).some((r) => r.mint === t) || popular.some((p) => p.mint === t);
    if (!inList) {
      const list = new Set(settings.customTokens[settings.network] ?? []);
      list.add(t);
      await updateSettings({ customTokens: { ...settings.customTokens, [settings.network]: [...list] } });
    }
    setQuery('');
    open(t);
  };

  return (
    <Screen refreshControl={<RefreshControl
          refreshing={loading && !!rows}
          onRefresh={() => {
            refresh();
            loadMarket(true);
          }}
          tintColor={colors.primary}
        />}>
      <Input
        value={query}
        onChangeText={(v) => {
          setQuery(v);
          setQueryError(null);
        }}
        placeholder="Search a token name, or paste an address"
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={() => go()}
        right={
          <View style={{ flexDirection: 'row' }}>
            <IconButton
              icon="clipboard-outline"
              label="Paste"
              onPress={async () => {
                const v = (await Clipboard.getStringAsync()).trim();
                setQuery(v);
                go(v);
              }}
            />
            <IconButton icon="arrow-forward-circle" label="Open" onPress={() => go()} />
          </View>
        }
      />
      {queryError && <Body style={{ color: colors.danger, fontSize: 13 }}>{queryError}</Body>}

      {(results || searching) && (
        <Card>
          <Label>{searching ? 'Searching…' : results && results.length ? 'Results' : 'No tokens found'}</Label>
          {(results ?? []).map((t) => (
            <StatsRow key={t.mint} t={t} onPress={() => open(t.mint)} />
          ))}
          {results && results.some((r) => !r.verified) && (
            <Text style={{ color: colors.muted, fontSize: 12 }}>Anyone can make a token with any name. The tick means Jupiter has verified it.</Text>
          )}
        </Card>
      )}

      {watch.length > 0 && (
        <Card>
          <Label>Watchlist</Label>
          {watch.map((t) => (
            <StatsRow key={t.mint} t={t} onPress={() => open(t.mint)} />
          ))}
        </Card>
      )}

      {yours.length > 0 && (
        <Card>
          <Label>Your tokens</Label>
          {yours.map((t) => (
            <MarketRow key={t.mint} item={t} price={prices.get(t.mint)} onPress={() => open(t.mint)} />
          ))}
        </Card>
      )}

      <Card>
        <Label>Popular on Solana</Label>
        {popular.map((t) => (
          <MarketRow key={t.mint} item={t} price={prices.get(t.mint)} onPress={() => open(t.mint)} />
        ))}
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>Trending now</Label>
          <Ionicons name="flame" size={18} color={colors.warn} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['1h', '6h', '24h'] as Interval[]).map((i) => (
            <Chip key={i} label={i} selected={interval === i} onPress={() => setInterval_(i)} />
          ))}
        </View>
        {trending === null ? (
          <Body style={{ color: colors.muted }}>Loading…</Body>
        ) : trending.length === 0 ? (
          <Body style={{ color: colors.muted }}>Couldn't load trending tokens right now. Pull down to try again.</Body>
        ) : (
          trending.map((t, i) => (
            <View key={t.mint} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: colors.muted, width: 18, fontSize: 12, fontWeight: '700' }}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <StatsRow t={t} interval={interval} onPress={() => open(t.mint)} />
              </View>
            </View>
          ))
        )}
        <Text style={{ color: colors.muted, fontSize: 12 }}>Trending isn't advice. New tokens can lose all their value fast, so check the safety section on a token's page.</Text>
      </Card>
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>Prices from Jupiter, refreshed about once a minute. Tap a token for its chart, stats, and to buy or sell. Star a token to add it to your watchlist.</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.cardAlt },
  symbol: { color: colors.text, fontSize: 16, fontWeight: '700' },
  name: { color: colors.muted, fontSize: 13 },
  price: { color: colors.text, fontSize: 15, fontWeight: '700' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, marginTop: 3 },
});
