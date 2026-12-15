import React from 'react';
import { Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { useWallet } from '../state/WalletContext';
import { colors } from './theme';

export function NetworkBadge() {
  const { network } = useWallet();
  const color = network.isMainnet ? colors.primary : colors.accent;
  return (
    <Pressable onPress={() => router.navigate('/settings')} style={{ borderWidth: 1, borderColor: color, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginRight: 12 }}>
      <Text style={{ color, fontWeight: '700', fontSize: 12 }}>{network.isMainnet ? 'MAINNET' : network.id.toUpperCase()}</Text>
    </Pressable>
  );
}
