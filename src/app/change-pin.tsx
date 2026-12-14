import React, { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Screen } from '../components/ui';
import { PinPad } from '../components/PinPad';
import { useWallet } from '../state/WalletContext';
import { isWeakPin } from '../lib/pin';

export default function ChangePin() {
  const { confirmIdentity, changePin } = useWallet();
  const [allowed, setAllowed] = useState(false);
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    confirmIdentity('Change your PIN').then((ok) => (ok ? setAllowed(true) : router.back()));
  }, [confirmIdentity]);

  if (!allowed) return <Screen>{null}</Screen>;

  const onPin = async (p: string) => {
    setResetKey((k) => k + 1);
    if (!first) {
      if (isWeakPin(p)) return setError('That PIN is too easy to guess. Pick another.');
      setError(null);
      return setFirst(p);
    }
    if (p !== first) {
      setFirst(null);
      return setError("The PINs didn't match. Start again.");
    }
    await changePin(p);
    router.back();
  };

  return (
    <Screen>
      <PinPad title={first ? 'Type the new PIN again' : 'Choose a new 6-digit PIN'} error={error} resetKey={resetKey} onComplete={onPin} />
    </Screen>
  );
}
