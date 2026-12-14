import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Banner, Body, Button, Card, Chip, Screen, Title } from '../../components/ui';
import { SeedGrid } from '../../components/SeedGrid';
import { generateMnemonic } from '../../lib/keys';
import { onboardingDraft } from '../../state/stores';

export default function CreateWallet() {
  usePreventScreenCapture('create-seed');
  const [words, setWords] = useState<12 | 24>(12);
  const [mnemonic, setMnemonic] = useState(() => generateMnemonic(12));

  const switchLength = (n: 12 | 24) => {
    setWords(n);
    setMnemonic(generateMnemonic(n));
  };

  return (
    <Screen>
      <Title>Your recovery phrase</Title>
      <Body muted>
        These words are the master key to your coins. Write them on paper, in order, and keep the paper somewhere safe and private.
      </Body>
      <Banner kind="danger" title="Never share these words">
        Anyone who sees them can take everything in this wallet. No real support team will ever ask for them. If you lose them and lose this phone, your coins are gone for good.
      </Banner>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="12 words" selected={words === 12} onPress={() => switchLength(12)} />
        <Chip label="24 words" selected={words === 24} onPress={() => switchLength(24)} />
      </View>
      <Card>
        <SeedGrid words={mnemonic.split(' ')} />
      </Card>
      <Body muted style={{ fontSize: 13 }}>
        Screenshots are blocked on this screen on purpose. Don't store the words in photos, notes apps, email or cloud drives.
      </Body>
      <Button
        title="I wrote them down"
        icon="checkmark-circle"
        onPress={() => {
          onboardingDraft.secret = { kind: 'mnemonic', mnemonic, account: 0 };
          onboardingDraft.backedUp = false;
          router.push('/onboarding/verify');
        }}
      />
    </Screen>
  );
}
