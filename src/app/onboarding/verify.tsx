import React, { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Banner, Body, Button, Input, Label, Screen, Title } from '../../components/ui';
import { pickCheckPositions } from '../../lib/keys';
import { onboardingDraft } from '../../state/stores';

export default function VerifyPhrase() {
  usePreventScreenCapture('verify-seed');
  const secret = onboardingDraft.secret;
  const words = secret?.kind === 'mnemonic' ? secret.mnemonic.split(' ') : [];
  const positions = useMemo(() => pickCheckPositions(words.length || 12, 3), [words.length]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);

  if (!secret || secret.kind !== 'mnemonic') {
    return (
      <Screen>
        <Body>Start again from the first screen.</Body>
        <Button title="Back to start" onPress={() => router.replace('/onboarding')} />
      </Screen>
    );
  }

  const check = () => {
    const ok = positions.every((p) => (answers[p] ?? '').trim().toLowerCase() === words[p]);
    if (!ok) {
      setError('Some words do not match. Look at your paper again.');
      return;
    }
    onboardingDraft.backedUp = true;
    router.push('/onboarding/pin');
  };

  return (
    <Screen>
      <Title>Check your paper</Title>
      <Body muted>Type these words from what you wrote down, to be sure the backup is right.</Body>
      {positions.map((p) => (
        <React.Fragment key={p}>
          <Label>Word #{p + 1}</Label>
          <Input
            value={answers[p] ?? ''}
            onChangeText={(t) => setAnswers((a) => ({ ...a, [p]: t }))}
            placeholder={`Word number ${p + 1}`}
            autoComplete="off"
            importantForAutofill="no"
          />
        </React.Fragment>
      ))}
      {error && <Banner kind="danger">{error}</Banner>}
      <Button title="Continue" onPress={check} />
      <Button title="Show the words again" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
