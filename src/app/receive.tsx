import React, { useState } from 'react';
import { Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Banner, Body, Button, Card, Screen } from '../components/ui';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';

export default function Receive() {
  const { publicKey, network } = useWallet();
  const address = publicKey?.toBase58() ?? '';
  const [copied, setCopied] = useState(false);

  return (
    <Screen>
      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <View style={{ backgroundColor: '#fff', padding: 14, borderRadius: 16 }}>
          {address ? <QRCode value={address} size={220} /> : null}
        </View>
        <Text selectable style={{ color: colors.text, fontSize: 15, textAlign: 'center', marginTop: 16, fontFamily: 'monospace' }}>
          {address}
        </Text>
      </Card>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          title={copied ? 'Copied' : 'Copy address'}
          icon={copied ? 'checkmark' : 'copy-outline'}
          style={{ flex: 1 }}
          onPress={async () => {
            await Clipboard.setStringAsync(address);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        />
        <Button title="Share" icon="share-social" variant="secondary" style={{ flex: 1 }} onPress={() => Share.share({ message: address })} />
      </View>
      <Banner kind="info" title="Solana only">
        Send only SOL and Solana tokens to this address. When withdrawing from an exchange, pick the Solana (SOL) network. Coins sent on another network, like Ethereum or BNB Chain, can be lost.
      </Banner>
      {!network.isMainnet && (
        <Body muted style={{ fontSize: 13 }}>
          You are on {network.id}. Exchanges send real coins on Mainnet, so switch to Mainnet in Settings to see them arrive. Your address is the same on every network.
        </Body>
      )}
    </Screen>
  );
}
