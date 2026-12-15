import React, { useState } from 'react';
import { Alert, Image, Linking, Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, KeyValue, Screen, TokenAvatar } from '../components/ui';
import { GlassOrb, GlassPill, LiquidCard } from '../components/glass';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { useBalances } from '../state/useBalances';
import { usePrices } from '../state/usePrices';
import { formatAmount } from '../lib/amount';
import { formatChange, formatUsd, usdValue } from '../lib/prices';
import { explorerAddressUrl } from '../lib/networks';
import { NATIVE_SOL, shortAddress } from '../lib/tokens';

export default function TokenDetail() {
  const { mint = NATIVE_SOL } = useLocalSearchParams<{ mint?: string }>();
  const navigation = useNavigation();
  const { network, settings, updateSettings, publicKey } = useWallet();
  const { rows } = useBalances();
  const row = (rows ?? []).find((r) => r.mint === mint);
  const prices = usePrices(row ? [row.mint] : []);
  const price = row ? prices.get(row.mint) : undefined;
  const [copied, setCopied] = useState(false);
  const hidden = settings.hideBalances;

  React.useLayoutEffect(() => {
    if (row) navigation.setOptions({ title: row.symbol });
  }, [navigation, row?.symbol]);

  if (!row) {
    return (
      <Screen>
        <Body muted>This token isn't in your wallet on {network.label}.</Body>
      </Screen>
    );
  }

  const isSol = row.mint === NATIVE_SOL;
  const value = usdValue(row.amount, row.decimals, price);
  const copyMint = async () => {
    await Clipboard.setStringAsync(row.mint);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const remove = () =>
    Alert.alert(`Remove ${row.symbol} from your list?`, 'This only hides it in the app. It does not touch any coins.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const list = (settings.customTokens[settings.network] ?? []).filter((m) => m !== row.mint);
          await updateSettings({ customTokens: { ...settings.customTokens, [settings.network]: list } });
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <LiquidCard style={{ alignItems: 'center' }}>
        {row.icon ? <Image source={{ uri: row.icon }} style={{ width: 64, height: 64, borderRadius: 32 }} /> : <TokenAvatar symbol={row.symbol} size={64} />}
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600', marginTop: 10 }}>{row.name}</Text>
        <Text style={{ color: '#fff', fontSize: 34, fontWeight: '800' }}>
          {hidden ? '••••' : formatAmount(row.amount, row.decimals, 6)} <Text style={{ fontSize: 20 }}>{row.symbol}</Text>
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          {value != null && (
            <GlassPill>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{hidden ? '••••' : formatUsd(value)}</Text>
            </GlassPill>
          )}
          {price?.change24h != null && (
            <GlassPill>
              <Ionicons name={price.change24h >= 0 ? 'trending-up' : 'trending-down'} size={14} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{formatChange(price.change24h)} 24h</Text>
            </GlassPill>
          )}
        </View>
        <View style={{ flexDirection: 'row', marginTop: 20, alignSelf: 'stretch' }}>
          <GlassOrb icon="arrow-up" label="Send" disabled={row.amount === 0n} onPress={() => router.push({ pathname: '/send', params: { mint: row.mint } })} />
          <GlassOrb icon="arrow-down" label="Receive" onPress={() => router.push('/receive')} />
          {network.canSwap && <GlassOrb icon="swap-horizontal" label="Swap" onPress={() => router.push('/swap')} />}
        </View>
      </LiquidCard>

      <Card>
        {price && <KeyValue k="Price" v={formatUsd(price.usd)} />}
        <KeyValue k="Decimals" v={String(row.decimals)} />
        {!isSol && <KeyValue k="Token address" v={shortAddress(row.mint, 6)} />}
        {row.holding && <KeyValue k="Token program" v={row.holding.programId.startsWith('TokenzQd') ? 'Token-2022' : 'SPL Token'} />}
        {!isSol && <Button title={copied ? 'Copied' : 'Copy token address'} icon={copied ? 'checkmark' : 'copy-outline'} variant="secondary" onPress={copyMint} />}
        <Button
          title="View on Solana Explorer"
          icon="open-outline"
          variant="ghost"
          onPress={() => Linking.openURL(explorerAddressUrl(isSol ? publicKey?.toBase58() ?? '' : row.mint, network.id))}
        />
        {row.custom && row.amount === 0n && <Button title="Remove from my list" icon="trash-outline" variant="ghost" onPress={remove} />}
      </Card>
      {!network.isMainnet && <Body muted style={{ fontSize: 13 }}>Prices show on Mainnet only. Coins on {network.id} are for testing.</Body>}
      <View style={{ height: 12 }} />
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>Prices from Jupiter. They can lag the market.</Text>
    </Screen>
  );
}
