import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import type { ChartPoint } from '../lib/market';

/** Line chart with a soft glow under it. Drag a finger across to read any point. */
export function PriceChart({
  points,
  color,
  height = 200,
  onScrub,
}: {
  points: ChartPoint[];
  color: string;
  height?: number;
  onScrub?: (p: ChartPoint | null) => void;
}) {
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
    const span = max - min || max || 1;
    const x = (i: number) => (i / (points.length - 1)) * width;
    const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
    let line = '';
    points.forEach((p, i) => (line += `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`));
    const area = `${line}L${width},${height}L0,${height}Z`;
    return { line, area, x, y };
  }, [points, width, height]);

  const pick = (px: number) => {
    if (!geo) return;
    const i = Math.max(0, Math.min(points.length - 1, Math.round((px / width) * (points.length - 1))));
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
    [geo, points, width],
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
          <Path d={geo.area} fill="url(#glow)" />
          <Path d={geo.line} stroke={color} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {active != null && (
            <>
              <Line x1={geo.x(active)} x2={geo.x(active)} y1={0} y2={height} stroke="rgba(255,255,255,0.35)" strokeDasharray="4,4" />
              <Circle cx={geo.x(active)} cy={geo.y(points[active].price)} r={6} fill={color} stroke="#fff" strokeWidth={2} />
            </>
          )}
          {active == null && (
            <Circle cx={geo.x(points.length - 1)} cy={geo.y(points[points.length - 1].price)} r={4} fill={color} />
          )}
        </Svg>
      )}
    </View>
  );
}
