import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors } from './theme';
import { PIN_LENGTH } from '../lib/pin';

export function PinPad({
  title,
  subtitle,
  error,
  busy,
  onComplete,
  onBiometric,
  resetKey,
}: {
  title: string;
  subtitle?: string;
  error?: string | null;
  busy?: boolean;
  onComplete: (pin: string) => void;
  onBiometric?: () => void;
  /** Change this to clear the entered digits (e.g. after a wrong PIN). */
  resetKey?: number;
}) {
  const [pin, setPin] = useState('');
  useEffect(() => setPin(''), [resetKey]);

  const press = (d: string) => {
    if (busy) return;
    Haptics.selectionAsync().catch(() => {});
    const next = (pin + d).slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) onComplete(next);
  };
  const del = () => !busy && setPin((p) => p.slice(0, -1));

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <View style={s.wrap}>
      <Ionicons name="lock-closed" size={36} color={colors.primary} />
      <Text style={s.title}>{title}</Text>
      {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
      <View style={s.dots}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <View key={i} style={[s.dot, i < pin.length && s.dotOn]} />
        ))}
      </View>
      <Text style={s.error}>{error ?? ' '}</Text>
      <View style={s.grid}>
        {keys.map((k) => (
          <Key key={k} label={k} onPress={() => press(k)} />
        ))}
        {onBiometric ? <Key icon="finger-print" onPress={onBiometric} /> : <View style={s.key} />}
        <Key label="0" onPress={() => press('0')} />
        <Key icon="backspace-outline" onPress={del} />
      </View>
    </View>
  );
}

function Key({ label, icon, onPress }: { label?: string; icon?: React.ComponentProps<typeof Ionicons>['name']; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.key, pressed && { backgroundColor: colors.cardAlt }]} accessibilityLabel={label ?? icon}>
      {icon ? <Ionicons name={icon} size={28} color={colors.text} /> : <Text style={s.keyText}>{label}</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 10, paddingVertical: 12 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 6 },
  subtitle: { color: colors.muted, fontSize: 14, textAlign: 'center', paddingHorizontal: 24 },
  dots: { flexDirection: 'row', gap: 14, marginTop: 14 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.muted },
  dotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  error: { color: colors.danger, minHeight: 20, fontSize: 14, textAlign: 'center', paddingHorizontal: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 300, justifyContent: 'space-between', rowGap: 12 },
  key: { width: 88, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  keyText: { color: colors.text, fontSize: 28, fontWeight: '600' },
});
