import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, glass } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Deep gradient with soft coloured blobs. Sits behind every screen. */
export function GlassBackground() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={[glass.bgTop, glass.bgBottom]} style={StyleSheet.absoluteFill} />
      <View style={[s.blob, { top: -120, left: -90, width: 320, height: 320, backgroundColor: glass.blobA }]} />
      <View style={[s.blob, { top: 260, right: -140, width: 340, height: 340, backgroundColor: glass.blobC }]} />
      <View style={[s.blob, { bottom: -160, left: -60, width: 360, height: 360, backgroundColor: glass.blobB }]} />
      {/* A dark veil softens the blobs so they read as light behind frosted glass. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,10,20,0.55)' }]} />
    </View>
  );
}

/** A frosted, translucent panel with a thin bright edge. */
export function GlassCard({ children, style, strong }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; strong?: boolean }) {
  return (
    <View style={[s.card, style]}>
      <LinearGradient
        colors={strong ? glass.fillStrong : glass.fill}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: 24 }]}
      />
      <View style={s.shine} />
      {children}
    </View>
  );
}

/** The big liquid card on the wallet screen. */
export function LiquidCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.liquid, style]}>
      <LinearGradient colors={glass.liquid} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* Soft bubbles for the liquid feel. */}
      <View style={[s.bubble, { width: 220, height: 220, top: -90, right: -60 }]} />
      <View style={[s.bubble, { width: 140, height: 140, bottom: -50, left: -30, opacity: 0.5 }]} />
      <LinearGradient
        colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 0.55 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[s.shine, { backgroundColor: 'rgba(255,255,255,0.5)' }]} />
      {children}
    </View>
  );
}

/** Round glass button with an icon, used for Receive / Send / Swap and friends. */
export function GlassOrb({
  icon,
  label,
  onPress,
  disabled,
  tint = colors.primary,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [s.orbWrap, { opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.93 : 1 }] }]}
    >
      <View style={s.orb}>
        <LinearGradient colors={['rgba(255,255,255,0.30)', 'rgba(255,255,255,0.08)']} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.25 }]} />
        <View style={s.orbGloss} />
        <Ionicons name={icon} size={24} color="#fff" />
      </View>
      <Text style={s.orbLabel}>{label}</Text>
    </Pressable>
  );
}

/** Small translucent pill, e.g. for the address or a percentage. */
export function GlassPill({ children, onPress, style }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const Comp: any = onPress ? Pressable : View;
  return (
    <Comp onPress={onPress} style={[s.pill, style]}>
      {children}
    </Comp>
  );
}

const s = StyleSheet.create({
  blob: { position: 'absolute', borderRadius: 999 },
  card: {
    borderRadius: 24,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: glass.border,
    overflow: 'hidden',
    backgroundColor: 'rgba(20,24,40,0.35)',
  },
  shine: { position: 'absolute', top: 0, left: 24, right: 24, height: 1, backgroundColor: glass.highlight },
  liquid: {
    borderRadius: 28,
    padding: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    elevation: 10,
    shadowColor: '#9B5CFF',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  bubble: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' },
  orbWrap: { alignItems: 'center', gap: 6, flex: 1 },
  orb: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  orbGloss: { position: 'absolute', top: 5, left: 12, width: 26, height: 12, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.35)' },
  orbLabel: { color: '#fff', fontSize: 13, fontWeight: '700' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'flex-start',
  },
});
