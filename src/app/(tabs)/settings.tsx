import React, { useEffect, useState } from 'react';
import { Alert, Switch, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { Banner, Body, Button, Card, Chip, Input, Label, Screen } from '../../components/ui';
import { colors } from '../../components/theme';
import { useWallet } from '../../state/WalletContext';
import { NETWORKS, NetworkId, isValidRpcUrl } from '../../lib/networks';

export default function SettingsScreen() {
  const w = useWallet();
  const { settings, updateSettings, network } = w;
  const [rpc, setRpc] = useState(settings.customRpc[settings.network] ?? '');
  const [jupKey, setJupKey] = useState('');
  const [canBio, setCanBio] = useState(false);

  useEffect(() => setRpc(settings.customRpc[settings.network] ?? ''), [settings.network, settings.customRpc]);
  useEffect(() => {
    w.biometricsAvailable().then(setCanBio);
  }, [w]);

  const pickNetwork = (id: NetworkId) => {
    if (id === settings.network) return;
    if (NETWORKS[id].isMainnet) {
      Alert.alert(
        'Switch to Mainnet?',
        'On Mainnet your coins are real money. Every send and swap is final and cannot be reversed. Double-check addresses before you send.',
        [
          { text: 'Stay on test network', style: 'cancel' },
          { text: 'Use Mainnet', style: 'destructive', onPress: () => updateSettings({ network: id }) },
        ],
      );
    } else updateSettings({ network: id });
  };

  const saveRpc = async () => {
    const url = rpc.trim();
    if (url && !isValidRpcUrl(url)) {
      Alert.alert('Not a valid link', 'Use an https:// link from your RPC provider (for example Helius or QuickNode).');
      return;
    }
    await updateSettings({ customRpc: { ...settings.customRpc, [settings.network]: url || undefined } });
    Alert.alert('Saved', url ? 'Using your own RPC link on this network.' : 'Back to the public RPC link.');
  };

  const toggleBio = async (on: boolean) => {
    if (on && !(await w.promptBiometrics('Turn on fingerprint unlock'))) return;
    await updateSettings({ biometrics: on });
  };

  const wipe = () => {
    Alert.alert(
      'Remove the wallet from this phone?',
      'Your coins stay on the blockchain, but this phone will no longer hold the key. Without your recovery phrase you cannot get them back.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            if (await w.confirmIdentity('Remove the wallet from this phone')) {
              await w.wipe();
              router.replace('/onboarding');
            }
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <Card>
        <Label>Network</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(NETWORKS) as NetworkId[]).map((id) => (
            <Chip key={id} label={NETWORKS[id].label} selected={settings.network === id} onPress={() => pickNetwork(id)} />
          ))}
        </View>
        {network.isMainnet && <Banner kind="danger">You are on Mainnet. Coins here are real money.</Banner>}
        <Label>Your own RPC link (optional)</Label>
        <Input value={rpc} onChangeText={setRpc} placeholder={network.defaultRpc} keyboardType="url" />
        <Body muted style={{ fontSize: 13 }}>The free public link is slow and limited. A free key from an RPC provider makes balances and sends more reliable.</Body>
        <Button title="Save RPC link" variant="secondary" onPress={saveRpc} />
      </Card>

      <Card>
        <Label>Security</Label>
        <Row label="Unlock with fingerprint" value={settings.biometrics} disabled={!canBio} onChange={toggleBio} />
        <Label>Lock the wallet after</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[
            [0, 'Right away'],
            [1, '1 min'],
            [5, '5 min'],
            [15, '15 min'],
          ].map(([m, l]) => (
            <Chip key={m} label={String(l)} selected={settings.autoLockMinutes === m} onPress={() => updateSettings({ autoLockMinutes: Number(m) })} />
          ))}
        </View>
        <Button title="Lock now" icon="lock-closed" variant="secondary" onPress={w.lock} />
        <Button title="Change PIN" icon="keypad" variant="secondary" onPress={() => router.push('/change-pin')} />
        <Button title="Show recovery phrase" icon="key" variant="secondary" onPress={() => router.push('/backup')} />
      </Card>

      <Card>
        <Label>Swaps</Label>
        <Label>Max price slippage</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[10, 50, 100, 300].map((bps) => (
            <Chip key={bps} label={`${bps / 100}%`} selected={settings.slippageBps === bps} onPress={() => updateSettings({ slippageBps: bps })} />
          ))}
        </View>
        <Label>Jupiter API key (optional)</Label>
        <Input value={jupKey} onChangeText={setJupKey} placeholder={w.jupiterKey ? 'Saved. Type to replace' : 'Paste your free key'} secureTextEntry />
        <Body muted style={{ fontSize: 13 }}>
          Without a key the app uses Jupiter's older free link, which Jupiter is phasing out. A free key from developers.jup.ag/portal keeps swaps working.
        </Body>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title="Save key"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={!jupKey.trim()}
            onPress={async () => {
              await w.setJupiterKey(jupKey);
              setJupKey('');
              Alert.alert('Saved');
            }}
          />
          {w.jupiterKey && <Button title="Remove key" variant="secondary" style={{ flex: 1 }} onPress={() => w.setJupiterKey('')} />}
        </View>
      </Card>

      <Card>
        <Label>Display</Label>
        <Row label="Hide tokens with zero balance" value={settings.hideZeroBalances} onChange={(v) => updateSettings({ hideZeroBalances: v })} />
        <Row label="Hide amounts on the wallet screen" value={settings.hideBalances} onChange={(v) => updateSettings({ hideBalances: v })} />
      </Card>

      <Card>
        <Label>Address book</Label>
        <Body muted style={{ fontSize: 13 }}>
          {(settings.contacts ?? []).length === 0
            ? 'Save the addresses you send to often, so you never paste a wrong one.'
            : `${settings.contacts.length} saved ${settings.contacts.length === 1 ? 'contact' : 'contacts'}.`}
        </Body>
        <Button title="Open address book" icon="people" variant="secondary" onPress={() => router.push('/contacts')} />
      </Card>

      <Card>
        <Label>About</Label>
        <Body muted style={{ fontSize: 13 }}>
          NovaWallet {Constants.expoConfig?.version ?? ''}. Your keys are kept in this phone's secure storage and are never sent anywhere. Only signed transactions leave the phone.
        </Body>
        <Button title="Remove wallet from this phone" icon="trash" variant="danger" onPress={wipe} />
      </Card>
    </Screen>
  );
}

function Row({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Body>{label}</Body>
      <Switch value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: colors.primary }} />
    </View>
  );
}
