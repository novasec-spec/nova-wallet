import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { TokenAvatar } from './ui';
import { colors } from './theme';
import { formatAmount } from '../lib/amount';
import type { TokenRow as Row } from '../state/useBalances';

export function TokenRowView({ row, onPress }: { row: Row; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      {row.icon ? <Image source={{ uri: row.icon }} style={s.icon} /> : <TokenAvatar symbol={row.symbol} />}
      <View style={{ flex: 1 }}>
        <Text style={s.symbol}>{row.symbol}</Text>
        <Text style={s.name} numberOfLines={1}>{row.name}</Text>
      </View>
      <Text style={s.amount}>{formatAmount(row.amount, row.decimals, 6)}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.cardAlt },
  symbol: { color: colors.text, fontSize: 16, fontWeight: '700' },
  name: { color: colors.muted, fontSize: 13 },
  amount: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
