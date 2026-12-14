import React, { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { Banner, Body, Button, Card, Screen } from '../../components/ui';
import { PinPad } from '../../components/PinPad';
import { colors } from '../../components/theme';
import { isWeakPin } from '../../lib/pin';
import { useWallet } from '../../state/WalletContext';
import { clearDraft, onboardingDraft } from '../../state/stores';
import { friendlyError } from '../../lib/solana';

export default function SetPin() {
  const { setupWallet, biometricsAvailable } = useWallet();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [canBio, setCanBio] = useState(false);
  const [useBio, setUseBio] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    biometricsAvailable().then(setCanBio);
  }, [biometricsAvailable]);

  if (!onboardingDraft.secret) {
    return (
      <Screen>
        <Body>Start again from the first screen.</Body>
        <Button title="Back to start" onPress={() => router.replace('/onboarding')} />
      </Screen>
    );
  }

  const onPin = (p: string) => {
    if (!first) {
      if (isWeakPin(p)) {
        setError('That PIN is too easy to guess. Pick another.');
        setResetKey((k) => k + 1);
        return;
      }
      setError(null);
      setFirst(p);
      setResetKey((k) => k + 1);
      return;
    }
    if (p !== first) {
      setError("The PINs didn't match. Start again.");
      setFirst(null);
      setResetKey((k) => k + 1);
      return;
    }
    setPin(p);
  };

  const finish = async () => {
    if (!pin || !onboardingDraft.secret) return;
    setSaving(true);
    try {
      await setupWallet(onboardingDraft.secret, pin, { biometrics: canBio && useBio, backedUp: onboardingDraft.backedUp });
      clearDraft();
      router.replace('/wallet');
    } catch (e) {
      setError(friendlyError(e));
      setSaving(false);
    }
  };

  if (!pin) {
    return (
      <Screen>
        <PinPad
          title={first ? 'Type the PIN again' : 'Choose a 6-digit PIN'}
          subtitle="You'll use it to open the wallet and approve every send and swap."
          error={error}
          resetKey={resetKey}
          onComplete={onPin}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Body>Unlock with fingerprint</Body>
          <Switch value={canBio && useBio} disabled={!canBio} onValueChange={setUseBio} trackColor={{ true: colors.primary }} />
        </View>
        <Body muted style={{ fontSize: 13 }}>
          {canBio ? 'Your PIN still works as a backup.' : 'No fingerprint or face unlock is set up on this phone, so the PIN is used.'}
        </Body>
      </Card>
      {error && <Banner kind="danger">{error}</Banner>}
      <Button title="Open my wallet" icon="lock-open" loading={saving} onPress={finish} />
    </Screen>
  );
}
