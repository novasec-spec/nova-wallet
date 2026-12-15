import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
  StyleProp,
  RefreshControlProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, glass, radius, space } from './theme';
import { GlassBackground, GlassCard } from './glass';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Screen({
  children,
  scroll = true,
  refreshControl,
  edges = ['bottom'],
}: {
  children: React.ReactNode;
  scroll?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
}) {
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      <GlassBackground />
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children, muted, center, style }: { children: React.ReactNode; muted?: boolean; center?: boolean; style?: object }) {
  return <Text style={[styles.body, muted && { color: colors.muted }, center && { textAlign: 'center' }, style]}>{children}</Text>;
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <GlassCard style={style}>{children}</GlassCard>;
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress?: () => void;
  icon?: IconName;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = { primary: colors.primary, secondary: 'rgba(255,255,255,0.10)', danger: colors.danger, ghost: 'transparent' }[variant];
  const fg = variant === 'ghost' ? colors.primary : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        variant === 'ghost' && { paddingVertical: space(2) },
        style,
      ]}
    >
      {variant === 'primary' && !disabled && (
        <LinearGradient
          colors={['#A46BFF', '#7A3EE0', '#3B7BFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius.md }]}
        />
      )}
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color={fg} style={{ marginRight: 8 }} />}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function ActionButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.action, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
      <View style={styles.actionIcon}>
        <Ionicons name={icon} size={22} color="#fff" />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

export function Input(props: TextInputProps & { right?: React.ReactNode }) {
  const { right, style, ...rest } = props;
  return (
    <View style={styles.inputWrap}>
      <TextInput
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        autoCapitalize="none"
        style={[styles.input, style]}
        {...rest}
      />
      {right}
    </View>
  );
}

export function IconButton({ icon, onPress, label, color = colors.primary }: { icon: IconName; onPress: () => void; label: string; color?: string }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} hitSlop={10} style={({ pressed }) => ({ padding: 6, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

export function Banner({ kind = 'info', icon, title, children }: { kind?: 'info' | 'warn' | 'danger'; icon?: IconName; title?: string; children?: React.ReactNode }) {
  const map = {
    info: { bg: colors.infoBg, fg: '#AFC3FF', icon: 'information-circle' as IconName },
    warn: { bg: colors.warnBg, fg: colors.warn, icon: 'warning' as IconName },
    danger: { bg: colors.dangerBg, fg: colors.danger, icon: 'alert-circle' as IconName },
  }[kind];
  return (
    <View style={[styles.banner, { backgroundColor: map.bg }]}>
      <Ionicons name={icon ?? map.icon} size={20} color={map.fg} style={{ marginRight: 10, marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        {title && <Text style={[styles.bannerTitle, { color: map.fg }]}>{title}</Text>}
        {typeof children === 'string' ? <Text style={styles.bannerText}>{children}</Text> : children}
      </View>
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      <Text style={{ color: selected ? '#fff' : colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function KeyValue({ k, v, strong, color }: { k: string; v: string; strong?: boolean; color?: string }) {
  return (
    <View style={styles.kv}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={[styles.kvVal, strong && { fontWeight: '700' }, color ? { color } : null]} selectable>
        {v}
      </Text>
    </View>
  );
}

export function TokenAvatar({ symbol, size = 40 }: { symbol: string; size?: number }) {
  const hue = [...symbol].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `hsl(${hue}, 55%, 38%)`, alignItems: 'center', justifyContent: 'center' }}>
      {symbol === 'SOL' ? (
        <Ionicons name="sunny" size={size * 0.5} color="#fff" />
      ) : (
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.32 }}>{symbol.slice(0, 3).toUpperCase()}</Text>
      )}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: glass.bgTop },
  scroll: { padding: space(4), gap: space(3) },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: space(4), gap: space(2), borderWidth: 1, borderColor: colors.border },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 18, borderRadius: radius.md, overflow: 'hidden' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  action: { alignItems: 'center', gap: 6, flex: 1 },
  actionIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: radius.md, paddingHorizontal: space(3), borderWidth: 1, borderColor: glass.border },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 12 },
  banner: { flexDirection: 'row', padding: space(3), borderRadius: radius.md },
  bannerTitle: { fontWeight: '700', fontSize: 15, marginBottom: 2 },
  bannerText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: glass.border, backgroundColor: 'rgba(255,255,255,0.08)' },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  kvKey: { color: colors.muted, fontSize: 14 },
  kvVal: { color: colors.text, fontSize: 14, flexShrink: 1, textAlign: 'right' },
});
