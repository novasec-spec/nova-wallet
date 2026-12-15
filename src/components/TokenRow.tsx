import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { TokenAvatar } from './ui';
import { colors } from './theme';
import { formatAmount } from '../lib/amount';
import { formatChange, formatUsd, Price, usdValue } from '../lib/prices';
import type { TokenRow as Row } from '../state/useBalances';

function TokenRowViewInner({ row, onPress, price, hidden }: { row: Row; onPress?: () => void; price?: Price; hidden?: boolean }) {
  const value = usdValue(row.amount, row.decimals, price);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      {row.icon ? <Image source={{ uri: row.icon }} style={s.icon} /> : <TokenAvatar symbol={row.symbol} />}
      <View style={{ flex: 1 }}>
        <Text style={s.symbol}>{row.symbol}</Text>
        <Text style={s.name} numberOfLines={1}>
          {price ? `${formatUsd(price.usd)}  ` : ''}
          {price?.change24h != null ? (
            <Text style={{ color: price.change24h >= 0 ? colors.accent : colors.danger }}>{formatChange(price.change24h)}</Text>
          ) : (
            !price && row.name
          )}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={s.amount}>{hidden ? '••••' : formatAmount(row.amount, row.decimals, 6)}</Text>
        {value != null && <Text style={s.name}>{hidden ? '••••' : formatUsd(value)}</Text>}
      </View>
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

/** Memoised so the wallet list doesn't redraw every row when one balance or price changes. */
export const TokenRowView = React.memo(TokenRowViewInner);
