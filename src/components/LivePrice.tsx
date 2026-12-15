import React, { useEffect, useRef, useState } from 'react';
import { Animated, TextStyle } from 'react-native';

/**
 * A price that rolls smoothly to each new value and flashes green or red when it moves,
 * like an exchange ticker.
 */
export function LivePrice({ value, format, style }: { value: number | null; format: (v: number | null) => string; style?: TextStyle }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const frame = useRef<number | null>(null);
  const flash = useRef(new Animated.Value(0)).current;
  const [dir, setDir] = useState<'up' | 'down'>('up');

  useEffect(() => {
    const start = from.current;
    if (value == null || start == null || start === value) {
      from.current = value;
      setShown(value);
      return;
    }
    setDir(value > start ? 'up' : 'down');
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 700, useNativeDriver: false }).start();
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / 350);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = start + (value - start) * eased;
      from.current = v;
      setShown(v);
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    if (frame.current != null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
    };
  }, [value, flash]);

  const base = (style?.color as string) ?? '#fff';
  const color = flash.interpolate({ inputRange: [0, 1], outputRange: [base, dir === 'up' ? '#3DFFB0' : '#FF7A8A'] });
  return <Animated.Text style={[style as object, { color }]}>{format(shown)}</Animated.Text>;
}

