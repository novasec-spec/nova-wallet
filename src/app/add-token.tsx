import React, { useState } from 'react';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Banner, Body, Button, IconButton, Input, Screen } from '../components/ui';
import { useWallet } from '../state/WalletContext';
import { getMintInfo, parseAddress } from '../lib/solana';
import { lookupTokenMeta } from '../lib/tokens';

export default function AddToken() {
  const { connection, settings, updateSettings, network } = useWallet();
  const [mint, setMint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    const key = parseAddress(mint);
    if (!key) return setError("That isn't a valid token address.");
    setBusy(true);
    setError(null);
    const info = await getMintInfo(connection, key.toBase58());
    if (!info) {
      setBusy(false);
      return setError(`No token with that address exists on ${network.id}. Check the address and the network.`);
    }
    await lookupTokenMeta(connection, settings.network, key.toBase58(), info.programId);
    const list = new Set(settings.customTokens[settings.network] ?? []);
    list.add(key.toBase58());
    await updateSettings({ customTokens: { ...settings.customTokens, [settings.network]: [...list] } });
    setBusy(false);
    router.back();
  };

  return (
    <Screen>
      <Body muted>
        Paste the token's mint address (for example your own token). It will show in your list on {network.id}, even before you hold any.
      </Body>
      <Input
        value={mint}
        onChangeText={(t) => setMint(t.trim())}
        placeholder="Token mint address"
        right={<IconButton icon="clipboard-outline" label="Paste" onPress={async () => setMint((await Clipboard.getStringAsync()).trim())} />}
      />
      {error && <Banner kind="danger">{error}</Banner>}
      <Banner kind="warn">Anyone can make a token with any name. Only add tokens whose address you got from a source you trust.</Banner>
      <Button title="Add token" loading={busy} disabled={!mint} onPress={add} />
    </Screen>
  );
}
