import React, { useCallback, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWallet, usePinEntry } from '../state/WalletContext';
import { PinPad } from './PinPad';
import { colors } from './theme';
import { GlassBackground } from './glass';

/** Covers the whole app until the PIN or fingerprint is given. */
export function LockScreen() {
  const { checkPin, unlock, settings, promptBiometrics } = useWallet();
  const pin = usePinEntry(checkPin, unlock);
  const tryBio = useCallback(async () => {
    if (await promptBiometrics('Unlock your wallet')) unlock();
  }, [promptBiometrics, unlock]);

  useEffect(() => {
    if (settings.biometrics) tryBio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, zIndex: 100 }]}>
      <GlassBackground />
      <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}>
        <PinPad
          title="Wallet locked"
          subtitle="Enter your PIN"
          error={pin.error}
          busy={pin.busy}
          resetKey={pin.resetKey}
          onComplete={pin.submit}
          onBiometric={settings.biometrics ? tryBio : undefined}
        />
      </SafeAreaView>
    </View>
  );
}
