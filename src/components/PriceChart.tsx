import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import type { ChartPoint } from '../lib/market';
import { colors } from './theme';

export type ChartMode = 'line' | 'candles';

/**
 * Line chart with a soft glow under it, or green and red candles. Drag a finger across to read any point.
 * Candles need open, high and low on the points; any point without them is drawn as a flat tick.
 */
export function PriceChart({
  points,
  color,
  height = 200,
  onScrub,
  mode = 'line',
  live = false,
}: {
  points: ChartPoint[];
  color: string;
  height?: number;
  onScrub?: (p: ChartPoint | null) => void;
  mode?: ChartMode;
  /** Shows a pulsing dot on the newest price. */
  live?: boolean;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!live) return;
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1200, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [live, pulse]);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  const pad = 6;

  const geo = useMemo(() => {
    if (points.length < 2 || width === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      min = Math.min(min, p.price);
      max = Math.max(max, p.price);
    }
    if (mode === 'candles') {
      for (const p of points) {
        min = Math.min(min, p.low ?? p.price);
        max = Math.max(max, p.high ?? p.price);
      }
    }
    const span = max - min || max || 1;
    const n = points.length;
    const x = mode === 'candles' ? (i: number) => ((i + 0.5) / n) * width : (i: number) => (i / (n - 1)) * width;
    const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
    let line = '';
    points.forEach((p, i) => (line += `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`));
    const area = `${line}L${width},${height}L0,${height}Z`;
    const slot = width / n;
    const body = Math.max(1, Math.min(14, slot * 0.7));
    const candles =
      mode === 'candles'
        ? points.map((p, i) => {
            const open = p.open ?? p.price;
            const top = y(Math.max(open, p.price));
            const bottom = y(Math.min(open, p.price));
            return {
              cx: x(i),
              wickTop: y(p.high ?? Math.max(open, p.price)),
              wickBottom: y(p.low ?? Math.min(open, p.price)),
              top,
              h: Math.max(1, bottom - top),
              up: p.price >= open,
            };
          })
        : [];
    return { line, area, x, y, candles, body };
  }, [points, width, height, mode]);

  const pick = (px: number) => {
    if (!geo) return;
    const n = points.length;
    const raw = mode === 'candles' ? Math.floor((px / width) * n) : Math.round((px / width) * (n - 1));
    const i = Math.max(0, Math.min(n - 1, raw));
    if (i !== last.current) {
      last.current = i;
      Haptics.selectionAsync().catch(() => {});
      setActive(i);
      onScrub?.(points[i]);
    }
  };
  const end = () => {
    last.current = null;
    setActive(null);
    onScrub?.(null);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => pick(e.nativeEvent.locationX),
        onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
        onPanResponderRelease: end,
        onPanResponderTerminate: end,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, points, width, mode],
  );

  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...responder.panHandlers}>
      {geo && (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.35} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {mode === 'line' && <Path d={geo.area} fill="url(#glow)" />}
          {mode === 'line' && <Path d={geo.line} stroke={color} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />}
          {mode === 'candles' &&
            geo.candles.map((c, i) => {
              const fill = c.up ? colors.accent : colors.danger;
              const dim = active != null && active !== i ? 0.45 : 1;
              return (
                <React.Fragment key={i}>
                  <Line x1={c.cx} x2={c.cx} y1={c.wickTop} y2={c.wickBottom} stroke={fill} strokeWidth={1} opacity={dim} />
                  <Rect x={c.cx - geo.body / 2} y={c.top} width={geo.body} height={c.h} fill={fill} opacity={dim} rx={geo.body > 4 ? 1 : 0} />
                </React.Fragment>
              );
            })}
          {mode === 'candles' && active != null && (
            <Line x1={geo.x(active)} x2={geo.x(active)} y1={0} y2={height} stroke="rgba(255,255,255,0.35)" strokeDasharray="4,4" />
          )}
          {mode === 'line' && active != null && (
            <>
              <Line x1={geo.x(active)} x2={geo.x(active)} y1={0} y2={height} stroke="rgba(255,255,255,0.35)" strokeDasharray="4,4" />
              <Circle cx={geo.x(active)} cy={geo.y(points[active].price)} r={6} fill={color} stroke="#fff" strokeWidth={2} />
            </>
          )}
          {mode === 'line' && active == null && (
            <Circle cx={geo.x(points.length - 1)} cy={geo.y(points[points.length - 1].price)} r={4} fill={color} />
          )}
        </Svg>
      )}
      {geo && live && active == null && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: geo.x(points.length - 1) - 10,
            top: geo.y(points[points.length - 1].price) - 10,
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: color,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.8] }) }],
          }}
        />
      )}
    </View>
  );
}
