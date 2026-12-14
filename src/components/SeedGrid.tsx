import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

export function SeedGrid({ words }: { words: string[] }) {
  return (
    <View style={s.grid}>
      {words.map((w, i) => (
        <View key={i} style={s.cell}>
          <Text style={s.num}>{i + 1}</Text>
          <Text style={s.word}>{w}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  cell: { width: '48%', flexDirection: 'row', alignItems: 'center', backgroundColor: colors.cardAlt, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, gap: 10 },
  num: { color: colors.muted, width: 20, textAlign: 'right', fontSize: 13 },
  word: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
