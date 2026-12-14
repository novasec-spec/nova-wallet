import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import bs58 from 'bs58';
import { Banner, Body, Button, Card, Chip, Input, KeyValue, Label, Screen, Title } from '../../components/ui';
import { isValidMnemonic, keypairFromMnemonic, keypairFromPrivateKey, normalizeMnemonic, parsePrivateKey } from '../../lib/keys';
import { onboardingDraft } from '../../state/stores';

export default function ImportWallet() {
  usePreventScreenCapture('import-seed');
  const [mode, setMode] = useState<'phrase' | 'key'>('phrase');
  const [text, setText] = useState('');
  const [account, setAccount] = useState('0');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const preview = useMemo(() => {
    try {
      if (mode === 'phrase') {
        if (!isValidMnemonic(text)) return null;
        const acc = Math.max(0, parseInt(account || '0', 10) || 0);
        return { address: keypairFromMnemonic(text, acc).publicKey.toBase58(), acc };
      }
      const bytes = parsePrivateKey(text);
      if (!bytes) return null;
      return { address: keypairFromPrivateKey(bytes).publicKey.toBase58(), acc: 0 };
    } catch {
      return null;
    }
  }, [mode, text, account]);

  const words = normalizeMnemonic(text).split(' ').filter(Boolean).length;

  const next = () => {
    if (!preview) return;
    if (mode === 'phrase') {
      onboardingDraft.secret = { kind: 'mnemonic', mnemonic: normalizeMnemonic(text), account: preview.acc };
    } else {
      onboardingDraft.secret = { kind: 'privateKey', secretKey: bs58.encode(parsePrivateKey(text)!) };
    }
    onboardingDraft.backedUp = true; // they already have it written somewhere
    setText('');
    router.push('/onboarding/pin');
  };

  return (
    <Screen>
      <Title>Bring in your wallet</Title>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Recovery phrase" selected={mode === 'phrase'} onPress={() => { setMode('phrase'); setText(''); }} />
        <Chip label="Private key" selected={mode === 'key'} onPress={() => { setMode('key'); setText(''); }} />
      </View>
      <Body muted>
        {mode === 'phrase'
          ? 'Type your 12 or 24 words with spaces between them. Works with phrases from Phantom, Solflare and the Solana CLI.'
          : 'Paste a private key exported from Phantom or Solflare, or the number list from a Solana CLI id.json file.'}
      </Body>
      <Input
        value={text}
        onChangeText={setText}
        multiline
        secureTextEntry={false}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
        placeholder={mode === 'phrase' ? 'word1 word2 word3 ...' : 'Private key'}
        autoComplete="off"
        importantForAutofill="no"
      />
      {mode === 'phrase' && text.length > 0 && !preview && (
        <Body muted style={{ fontSize: 13 }}>{words} words so far. {words >= 12 ? 'The words or their order do not form a valid phrase yet.' : ''}</Body>
      )}
      {mode === 'phrase' && (
        <>
          <Button title={showAdvanced ? 'Hide advanced' : 'Advanced: account number'} variant="ghost" onPress={() => setShowAdvanced((v) => !v)} />
          {showAdvanced && (
            <>
              <Label>Account number</Label>
              <Input value={account} onChangeText={(t) => setAccount(t.replace(/\D/g, ''))} keyboardType="number-pad" />
              <Body muted style={{ fontSize: 13 }}>Leave this at 0 unless you used a second account in another wallet (Phantom's "Account 2" is 1).</Body>
            </>
          )}
        </>
      )}
      {preview && (
        <Card>
          <Label>This is the wallet you are bringing in</Label>
          <KeyValue k="Address" v={preview.address} />
          <Body muted style={{ fontSize: 13 }}>Check it matches the address in your other wallet app.</Body>
        </Card>
      )}
      <Banner kind="warn">Only type your phrase into this app on your own phone. Never paste it into a website or send it to anyone.</Banner>
      <Button title="Continue" disabled={!preview} onPress={next} />
    </Screen>
  );
}
