import React, { useMemo, useState } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, IconButton, Input, Label, Screen, TokenAvatar } from '../../components/ui';
import { NetworkBadge } from '../../components/NetworkBadge';
import { colors } from '../../components/theme';
import { useWallet } from '../../state/WalletContext';
import { useBalances, TokenRow } from '../../state/useBalances';
import { usePrices } from '../../state/usePrices';
import { formatChange, formatUsd, Price } from '../../lib/prices';
import { knownTokens, SOL_INFO, WSOL_MINT } from '../../lib/tokens';
import { parseAddress } from '../../lib/solana';

type Item = { mint: string; symbol: string; name: string; icon?: string };

function MarketRow({ item, price, onPress }: { item: Item; price?: Price; onPress: () => void }) {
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
}

export default function Market() {
  const navigation = useNavigation();
  const { network, settings, updateSettings, refresh } = useWallet();
  const { rows, loading } = useBalances();
  const [query, setQuery] = useState('');
  const [queryError, setQueryError] = useState<string | null>(null);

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
    if (!parseAddress(t)) return setQueryError("That isn't a Solana token address.");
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
    <Screen refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={refresh} tintColor={colors.primary} />}>
      <Input
        value={query}
        onChangeText={(v) => {
          setQuery(v);
          setQueryError(null);
        }}
        placeholder="Paste a token address to buy it"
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
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>Prices from Jupiter, refreshed about once a minute. Tap a token to buy or sell.</Text>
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
