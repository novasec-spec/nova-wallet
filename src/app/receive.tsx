import React, { useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Banner, Body, Button, Card, Chip, Input, Label, Screen } from '../components/ui';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { useBalances } from '../state/useBalances';
import { buildPaymentLink } from '../lib/solana';
import { NATIVE_SOL } from '../lib/tokens';

export default function Receive() {
  const { publicKey, network } = useWallet();
  const { rows } = useBalances();
  const address = publicKey?.toBase58() ?? '';
  const [copied, setCopied] = useState(false);
  // Optional: ask for a set amount of one token. The QR then becomes a Solana Pay link that fills in the sender's wallet.
  const [asking, setAsking] = useState(false);
  const [mint, setMint] = useState(NATIVE_SOL);
  const [amount, setAmount] = useState('');

  const choices = useMemo(() => (rows ?? []).filter((r) => r.mint === NATIVE_SOL || r.featured || r.amount > 0n).slice(0, 8), [rows]);
  const token = choices.find((r) => r.mint === mint);
  const validAmount = /^\d*(\.\d*)?$/.test(amount) && Number(amount) > 0;
  const request = asking && (validAmount || mint !== NATIVE_SOL);
  const qrValue = request ? buildPaymentLink(address, validAmount ? amount : undefined, mint !== NATIVE_SOL ? mint : undefined) : address;
  const shareText = request && token ? `Please send ${validAmount ? amount + ' ' : ''}${token.symbol} to my Solana wallet:\n${qrValue}` : address;

  return (
    <Screen>
      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <View style={{ backgroundColor: '#fff', padding: 14, borderRadius: 16 }}>
          {address ? <QRCode value={qrValue} size={220} /> : null}
        </View>
        {request && token && (
          <Text style={{ color: colors.accent, fontSize: 16, fontWeight: '700', marginTop: 14 }}>
            Asking for {validAmount ? `${amount} ` : ''}{token.symbol}
          </Text>
        )}
        <Text selectable style={{ color: colors.text, fontSize: 15, textAlign: 'center', marginTop: 12, fontFamily: 'monospace' }}>
          {address}
        </Text>
      </Card>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          title={copied ? 'Copied' : request ? 'Copy link' : 'Copy address'}
          icon={copied ? 'checkmark' : 'copy-outline'}
          style={{ flex: 1 }}
          onPress={async () => {
            await Clipboard.setStringAsync(request ? qrValue : address);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        />
        <Button title="Share" icon="share-social" variant="secondary" style={{ flex: 1 }} onPress={() => Share.share({ message: shareText })} />
      </View>

      {!asking ? (
        <Button title="Ask for a set amount" icon="cash-outline" variant="ghost" onPress={() => setAsking(true)} />
      ) : (
        <Card>
          <Label>Ask for</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {choices.map((r) => (
              <Chip key={r.mint} label={r.symbol} selected={r.mint === mint} onPress={() => setMint(r.mint)} />
            ))}
          </View>
          <Input value={amount} onChangeText={setAmount} placeholder="Amount (optional)" keyboardType="decimal-pad" />
          <Body muted style={{ fontSize: 13 }}>Most Solana wallets fill in the token and amount when they scan this code.</Body>
          <Button
            title="Just show my address"
            variant="ghost"
            onPress={() => {
              setAsking(false);
              setAmount('');
              setMint(NATIVE_SOL);
            }}
          />
        </Card>
      )}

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
