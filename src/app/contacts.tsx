import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Body, Button, Card, IconButton, Input, Label, Screen } from '../components/ui';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { parseAddress } from '../lib/solana';
import { shortAddress } from '../lib/tokens';
import { contactPick } from '../state/stores';

export default function Contacts() {
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const { settings, updateSettings, publicKey } = useWallet();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const contacts = settings.contacts ?? [];

  const add = async () => {
    setError(null);
    const key = parseAddress(address);
    if (!name.trim()) return setError('Give this contact a name.');
    if (!key) return setError("That isn't a valid Solana address.");
    if (publicKey && key.equals(publicKey)) return setError("That's your own address.");
    if (contacts.some((c) => c.address === key.toBase58())) return setError('That address is already saved.');
    await updateSettings({ contacts: [...contacts, { name: name.trim().slice(0, 40), address: key.toBase58() }] });
    setName('');
    setAddress('');
  };

  const remove = (addr: string, n: string) =>
    Alert.alert(`Delete ${n}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => updateSettings({ contacts: contacts.filter((c) => c.address !== addr) }) },
    ]);

  return (
    <Screen>
      {pick && <Body muted>Tap a contact to send to them.</Body>}
      <Card>
        <Label>Saved</Label>
        {contacts.length === 0 && <Body muted style={{ fontSize: 14 }}>No contacts yet. Save addresses you send to often.</Body>}
        {contacts.map((c) => (
          <Pressable
            key={c.address}
            onPress={() => {
              if (!pick) return;
              contactPick.value = c.address;
              router.back();
            }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed && pick ? 0.6 : 1 })}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(155,92,255,0.25)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>{c.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{c.name}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>{shortAddress(c.address, 6)}</Text>
            </View>
            {pick ? (
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            ) : (
              <IconButton icon="trash-outline" label={`Delete ${c.name}`} color={colors.muted} onPress={() => remove(c.address, c.name)} />
            )}
          </Pressable>
        ))}
      </Card>
      <Card>
        <Label>Add a contact</Label>
        <Input value={name} onChangeText={setName} placeholder="Name" autoCapitalize="words" />
        <Input
          value={address}
          onChangeText={(t) => setAddress(t.trim())}
          placeholder="Solana address"
          right={<IconButton icon="clipboard-outline" label="Paste" onPress={async () => setAddress((await Clipboard.getStringAsync()).trim())} />}
        />
        {error && <Banner kind="danger">{error}</Banner>}
        <Button title="Save contact" icon="person-add-outline" onPress={add} disabled={!name || !address} />
      </Card>
    </Screen>
  );
}
