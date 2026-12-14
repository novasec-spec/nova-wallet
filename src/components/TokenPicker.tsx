import React from 'react';
import { FlatList, Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TokenRowView } from './TokenRow';
import { colors } from './theme';
import type { TokenRow } from '../state/useBalances';
import { TokenAvatar } from './ui';
import { formatAmount } from '../lib/amount';

export function TokenSelect({ row, onPress }: { row?: TokenRow; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.cardAlt, borderRadius: 14, padding: 12 }}>
      {row ? <TokenAvatar symbol={row.symbol} size={32} /> : <Ionicons name="help-circle" size={32} color={colors.muted} />}
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{row?.symbol ?? 'Pick a token'}</Text>
        {row && <Text style={{ color: colors.muted, fontSize: 12 }}>Balance {formatAmount(row.amount, row.decimals, 6)}</Text>}
      </View>
      <Ionicons name="chevron-down" size={20} color={colors.muted} />
    </Pressable>
  );
}

export function TokenPicker({
  visible,
  rows,
  onPick,
  onClose,
  title = 'Pick a token',
}: {
  visible: boolean;
  rows: TokenRow[];
  onPick: (row: TokenRow) => void;
  onClose: () => void;
  title?: string;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '75%', padding: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          <FlatList
            data={rows}
            keyExtractor={(r) => r.mint}
            renderItem={({ item }) => (
              <TokenRowView
                row={item}
                onPress={() => {
                  onPick(item);
                  onClose();
                }}
              />
            )}
          />
        </View>
      </View>
    </Modal>
  );
}
