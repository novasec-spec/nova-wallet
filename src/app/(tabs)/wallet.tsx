import React, { useState } from 'react';
import { Alert, Pressable, RefreshControl, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { ActionButton, Banner, Body, Button, Card, Label, Screen } from '../../components/ui';
import { NetworkBadge } from '../../components/NetworkBadge';
import { TokenRowView } from '../../components/TokenRow';
import { colors } from '../../components/theme';
import { useWallet } from '../../state/WalletContext';
import { useBalances } from '../../state/useBalances';
import { formatAmount } from '../../lib/amount';
import { shortAddress } from '../../lib/tokens';
import { friendlyError, requestAirdrop } from '../../lib/solana';

export default function WalletHome() {
  const navigation = useNavigation();
  const { publicKey, network, settings, connection, refresh } = useWallet();
  const { rows, loading, error, reload } = useBalances();
  const [airdropping, setAirdropping] = useState(false);
  const [copied, setCopied] = useState(false);

  React.useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <NetworkBadge /> });
  }, [navigation]);

  const address = publicKey?.toBase58() ?? '';
  const sol = rows?.[0];
  const tokens = (rows ?? []).slice(1).filter((r) => !settings.hideZeroBalances || r.amount > 0n || r.custom);

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const airdrop = async () => {
    if (!publicKey) return;
    setAirdropping(true);
    try {
      await requestAirdrop(connection, publicKey, 1);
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

  return (
    <Screen refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={reload} tintColor={colors.primary} />}>
      {network.isMainnet && (
        <Banner kind="danger" title="Mainnet: real money">
          Sends and swaps here move real coins and cannot be undone.
        </Banner>
      )}
      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <Pressable onPress={copy} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: colors.muted, fontSize: 14 }}>{copied ? 'Address copied' : shortAddress(address, 6)}</Text>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={colors.muted} />
        </Pressable>
        <Text style={{ color: colors.text, fontSize: 38, fontWeight: '800', marginTop: 6 }}>
          {sol ? formatAmount(sol.amount, 9, 4) : loading ? '…' : '0'} <Text style={{ fontSize: 22, color: colors.muted }}>SOL</Text>
        </Text>
        {!network.isMainnet && <Text style={{ color: colors.accent, fontSize: 13, marginTop: 4 }}>Test coins on {network.id}. No real value.</Text>}
        <View style={{ flexDirection: 'row', marginTop: 20, alignSelf: 'stretch' }}>
          <ActionButton icon="arrow-down" label="Receive" onPress={() => router.push('/receive')} />
          <ActionButton icon="arrow-up" label="Send" onPress={() => router.push('/send')} />
          <ActionButton icon="swap-horizontal" label="Swap" onPress={() => router.push('/swap')} />
          {network.canAirdrop && <ActionButton icon="water" label={airdropping ? 'Asking…' : 'Airdrop'} disabled={airdropping} onPress={airdrop} />}
        </View>
      </Card>

      {!settings.backedUp && (
        <Banner kind="warn" title="Back up your recovery phrase">
          <Body style={{ fontSize: 14 }}>If you lose this phone without a backup, your coins are lost.</Body>
          <Button title="Back up now" variant="ghost" onPress={() => router.push('/backup')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        </Banner>
      )}
      {error && <Banner kind="danger" title="Could not load balances">{error}</Banner>}

      <Card>
        <Label>Tokens</Label>
        {sol && <TokenRowView row={sol} onPress={() => router.push({ pathname: '/send', params: { mint: 'SOL' } })} />}
        {tokens.map((t) => (
          <TokenRowView key={t.mint} row={t} onPress={() => router.push({ pathname: '/send', params: { mint: t.mint } })} />
        ))}
        {rows && tokens.length === 0 && <Body muted style={{ fontSize: 14 }}>No other tokens yet. Tokens you receive show up here.</Body>}
        <Button title="Add a token by its address" icon="add" variant="ghost" onPress={() => router.push('/add-token')} />
      </Card>
    </Screen>
  );
}
