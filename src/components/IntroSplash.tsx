import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';
import { colors } from './theme';

const orb = require('../../assets/splash-icon.png');

/** The same glowing orb the native splash shows, so the start-up looks like one smooth motion. */
export function SplashOrb({ size = 160 }: { size?: number }) {
  return <Animated.Image source={orb} style={{ width: size, height: size }} resizeMode="contain" />;
}

/**
 * Plays once at start-up, on top of the app: the orb gently grows, the name fades in,
 * then everything fades away. It never blocks touches.
 */
export function IntroSplash({ ready }: { ready: boolean }) {
  const [done, setDone] = useState(false);
  const scale = useRef(new Animated.Value(0.92)).current;
  const word = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!ready) return;
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
        Animated.timing(word, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.delay(220),
      Animated.parallel([
        Animated.timing(fade, { toValue: 0, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1.12, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    ]).start(() => setDone(true));
  }, [ready, scale, word, fade]);

  if (done) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.wrap, { opacity: fade }]}>
      <Animated.View style={{ transform: [{ scale }] }}>
        {/* 220 of 1024 px matches the native splash's image width, so there is no jump. */}
        <SplashOrb size={220} />
      </Animated.View>
      <Animated.View style={{ opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
        <Text style={s.name}>NovaWallet</Text>
        <Text style={s.tag}>Your keys. Your coins.</Text>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: '#0B0E14', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  name: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: 0.3, textAlign: 'center', marginTop: 4 },
  tag: { color: colors.muted, fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 4 },
});
