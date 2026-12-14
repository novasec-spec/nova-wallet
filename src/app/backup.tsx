import React, { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Banner, Body, Button, Card, Screen, Title } from '../components/ui';
import { SeedGrid } from '../components/SeedGrid';
import { useWallet } from '../state/WalletContext';
import type { WalletSecret } from '../lib/keys';
import { Text } from 'react-native';
import { colors } from '../components/theme';

export default function Backup() {
  usePreventScreenCapture('backup');
  const { revealSecret, updateSettings } = useWallet();
  const [secret, setSecret] = useState<WalletSecret | null>(null);

  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    revealSecret().then((s) => (s ? setSecret(s) : router.back()));
    return () => setSecret(null);
  }, [revealSecret]);

  if (!secret) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <Title>{secret.kind === 'mnemonic' ? 'Your recovery phrase' : 'Your private key'}</Title>
      <Banner kind="danger" title="Keep this private">
        Anyone who sees this can take everything in the wallet. Write it on paper. Don't photograph, copy or send it.
      </Banner>
      <Card>
        {secret.kind === 'mnemonic' ? (
          <>
            <SeedGrid words={secret.mnemonic.split(' ')} />
            {secret.account > 0 && <Body muted style={{ fontSize: 13 }}>Account number {secret.account} (set when you imported).</Body>}
          </>
        ) : (
          <Text selectable={false} style={{ color: colors.text, fontFamily: 'monospace', fontSize: 15 }}>
            {secret.secretKey}
          </Text>
        )}
      </Card>
      <Button
        title="I have it written down"
        icon="checkmark-circle"
        onPress={async () => {
          await updateSettings({ backedUp: true });
          router.back();
        }}
      />
    </Screen>
  );
}
