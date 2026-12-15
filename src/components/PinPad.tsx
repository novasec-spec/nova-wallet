import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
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
      <View style={s.lockOrb}>
        <LinearGradient colors={['#A46BFF', '#3B7BFF', '#19D3A2']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={s.lockGloss} />
        <Ionicons name={busy ? 'lock-open' : 'lock-closed'} size={30} color="#fff" />
      </View>
      <Text style={s.title}>{title}</Text>
      {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
      <View style={s.dots}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <View key={i} style={[s.dot, i < pin.length && s.dotOn]} />
        ))}
      </View>
      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20 }}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: 14, fontWeight: '600' }}>Unlocking…</Text>
        </View>
      ) : (
        <Text style={s.error}>{error ?? ' '}</Text>
      )}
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
    <Pressable onPress={onPress} style={({ pressed }) => [s.key, s.keyGlass, pressed && { backgroundColor: 'rgba(255,255,255,0.22)', transform: [{ scale: 0.95 }] }]} accessibilityLabel={label ?? icon}>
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
  dotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  error: { color: colors.danger, minHeight: 20, fontSize: 14, textAlign: 'center', paddingHorizontal: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 300, justifyContent: 'space-between', rowGap: 12 },
  key: { width: 84, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  keyGlass: { backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  lockOrb: { width: 68, height: 68, borderRadius: 34, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  lockGloss: { position: 'absolute', top: 6, left: 14, width: 30, height: 14, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.35)' },
  keyText: { color: colors.text, fontSize: 28, fontWeight: '600' },
});
