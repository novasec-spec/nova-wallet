import React, { useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Body, Button, Card, Label, Screen } from '../../components/ui';
import { GlassOrb, GlassPill, LiquidCard } from '../../components/glass';
import { NetworkBadge } from '../../components/NetworkBadge';
import { TokenRowView } from '../../components/TokenRow';
import { colors } from '../../components/theme';
import { useWallet } from '../../state/WalletContext';
import { useBalances } from '../../state/useBalances';
import { usePrices } from '../../state/usePrices';
import { formatAmount } from '../../lib/amount';
import { shortAddress } from '../../lib/tokens';
import { friendlyError, requestAirdrop } from '../../lib/solana';
import { formatChange, formatUsd, usdValue } from '../../lib/prices';

export default function WalletHome() {
  const navigation = useNavigation();
  const { publicKey, network, settings, connection, refresh, updateSettings, live } = useWallet();
  const { rows, loading, error, reload } = useBalances();
  const prices = usePrices((rows ?? []).map((r) => r.mint));
  const [airdropping, setAirdropping] = useState(false);
  const [copied, setCopied] = useState(false);
  const hidden = settings.hideBalances;

  React.useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <NetworkBadge /> });
  }, [navigation]);

  const address = publicKey?.toBase58() ?? '';
  const sol = rows?.[0];
  const tokens = (rows ?? []).slice(1).filter((r) => !settings.hideZeroBalances || r.amount > 0n || r.custom || r.featured);

  // Total value and the weighted 24h change, from whatever has a price.
  const totals = useMemo(() => {
    let total = 0;
    let before = 0;
    let priced = 0;
    for (const r of rows ?? []) {
      const p = prices.get(r.mint);
      const v = usdValue(r.amount, r.decimals, p);
      if (v == null || !p) continue;
      priced++;
      total += v;
      before += p.change24h != null ? v / (1 + p.change24h / 100) : v;
    }
    return { total, change: priced && before > 0 ? ((total - before) / before) * 100 : null, priced };
  }, [rows, prices]);

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const airdrop = async () => {
    if (!publicKey) return;
    setAirdropping(true);
    try {
      await requestAirdrop(connection, publicKey, 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      refresh();
      Alert.alert('Test SOL received', `1 free ${network.id} SOL is in your wallet.`);
    } catch (e) {
      Alert.alert(
        'Airdrop did not work',
        `${friendlyError(e)}\n\nThe public ${network.id} faucet often limits requests. You can also get test SOL at faucet.solana.com with your address.`,
      );
    } finally {
      setAirdropping(false);
    }
  };

  const solText = sol ? formatAmount(sol.amount, 9, 4) : loading ? '…' : '0';
  const showUsd = network.isMainnet && totals.priced > 0;

  return (
    <Screen refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={reload} tintColor={colors.primary} />}>
      <LiquidCard>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <GlassPill onPress={copy}>
            <Ionicons name={copied ? 'checkmark-circle' : 'copy-outline'} size={14} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>{copied ? 'Address copied' : shortAddress(address, 5)}</Text>
          </GlassPill>
          <Pressable
            accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
            hitSlop={12}
            onPress={() => updateSettings({ hideBalances: !hidden })}
          >
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={22} color="#fff" />
          </Pressable>
        </View>

        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600', marginTop: 18 }}>
          {showUsd ? 'Total balance' : 'SOL balance'}
        </Text>
        <Text style={{ color: '#fff', fontSize: 40, fontWeight: '800', letterSpacing: -0.5 }}>
          {hidden ? '••••••' : showUsd ? formatUsd(totals.total) : solText}
          {!showUsd && !hidden && <Text style={{ fontSize: 22, color: 'rgba(255,255,255,0.8)' }}> SOL</Text>}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
          {showUsd && !hidden && (
            <GlassPill>
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{solText} SOL</Text>
            </GlassPill>
          )}
          {showUsd && totals.change != null && (
            <GlassPill>
              <Ionicons name={totals.change >= 0 ? 'trending-up' : 'trending-down'} size={14} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{formatChange(totals.change)} today</Text>
            </GlassPill>
          )}
          {live && (
            <GlassPill>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#4ADE80' }} />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Live</Text>
            </GlassPill>
          )}
          {!network.isMainnet && (
            <GlassPill>
              <Ionicons name="flask-outline" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Test coins on {network.id}</Text>
            </GlassPill>
          )}
        </View>

        <View style={{ flexDirection: 'row', marginTop: 22 }}>
          <GlassOrb icon="arrow-down" label="Receive" onPress={() => router.push('/receive')} />
          <GlassOrb icon="arrow-up" label="Send" onPress={() => router.push('/send')} />
          <GlassOrb icon="swap-horizontal" label="Swap" onPress={() => router.push('/swap')} />
          {network.canAirdrop ? (
            <GlassOrb icon="water" label={airdropping ? 'Asking…' : 'Airdrop'} disabled={airdropping} onPress={airdrop} />
          ) : (
            <GlassOrb icon="scan" label="Scan" onPress={() => router.push('/scan')} />
          )}
        </View>
      </LiquidCard>

      {!settings.backedUp && (
        <Banner kind="warn" title="Back up your recovery phrase">
          <Body style={{ fontSize: 14 }}>If you lose this phone without a backup, your coins are lost.</Body>
          <Button title="Back up now" variant="ghost" onPress={() => router.push('/backup')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        </Banner>
      )}
      {error && <Banner kind="danger" title="Could not load balances">{error}</Banner>}

      <Card>
        <Label>Tokens</Label>
        {sol && (
          <TokenRowView row={sol} price={prices.get(sol.mint)} hidden={hidden} onPress={() => router.push({ pathname: '/token', params: { mint: 'SOL' } })} />
        )}
        {tokens.map((t) => (
          <TokenRowView key={t.mint} row={t} price={prices.get(t.mint)} hidden={hidden} onPress={() => router.push({ pathname: '/token', params: { mint: t.mint } })} />
        ))}
        {rows && tokens.length === 0 && <Body muted style={{ fontSize: 14 }}>No other tokens yet. Tokens you receive show up here.</Body>}
        <Button title="Add a token by its address" icon="add" variant="ghost" onPress={() => router.push('/add-token')} />
      </Card>
    </Screen>
  );
}
