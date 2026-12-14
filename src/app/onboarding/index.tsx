import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Screen, Title } from '../../components/ui';
import { colors } from '../../components/theme';
import { clearDraft } from '../../state/stores';

export default function Welcome() {
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', marginTop: 60, marginBottom: 30, gap: 14 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="wallet" size={48} color="#fff" />
        </View>
        <Title>NovaWallet</Title>
        <Body muted center>
          Your own Solana wallet. Your keys stay on this phone, locked by your PIN. Nobody else, not even the app maker, can move your coins.
        </Body>
      </View>
      <Button
        title="Create a new wallet"
        icon="add-circle"
        onPress={() => {
          clearDraft();
          router.push('/onboarding/create');
        }}
      />
      <Button
        title="I already have a wallet"
        icon="download"
        variant="secondary"
        onPress={() => {
          clearDraft();
          router.push('/onboarding/import');
        }}
      />
      <Body muted center style={{ marginTop: 16, fontSize: 13 }}>
        The app starts on Devnet, where coins are free test coins. You can switch to Mainnet in Settings.
      </Body>
    </Screen>
  );
}
