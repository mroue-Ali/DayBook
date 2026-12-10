import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import { makeStyles, useTheme } from '../context/ThemeContext';
import { duration, fillParent, radius, spacing, tabularNums, type } from '../lib/theme';

export type Slice = { label: string; value: number; color: string };

/**
 * Ring chart for the category breakdown. Segments are drawn as dashed arcs on
 * stacked circles — one `Circle` per slice, rotated so the ring starts at 12
 * o'clock rather than 3.
 */
export function Donut({
  data,
  size = 168,
  thickness = 20,
  centerLabel,
  centerValue,
}: {
  data: Slice[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const theme = useTheme();
  const s = useDonutStyles();

  const r = (size - thickness) / 2;
  const circumference = 2 * Math.PI * r;
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0);

  let offset = 0;
  const segments = total > 0
    ? data
        .filter((d) => d.value > 0)
        .map((d) => {
          const length = (d.value / total) * circumference;
          const seg = { ...d, length, offset };
          offset += length;
          return seg;
        })
    : [];

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <G rotation={-90} originX={size / 2} originY={size / 2}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={theme.colors.well}
            strokeWidth={thickness}
            fill="none"
          />
          {segments.map((seg) => (
            <Circle
              key={seg.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={seg.color}
              strokeWidth={thickness}
              strokeLinecap="butt"
              fill="none"
              strokeDasharray={`${Math.max(0, seg.length - 2)} ${circumference}`}
              strokeDashoffset={-seg.offset}
            />
          ))}
        </G>
      </Svg>

      {centerValue ? (
        <View style={[fillParent, s.center]}>
          <Text style={s.centerValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {centerValue}
          </Text>
          {centerLabel ? <Text style={s.centerLabel}>{centerLabel}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const useDonutStyles = makeStyles((t) => ({
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl },
  centerValue: { ...type.h2, color: t.colors.text, ...tabularNums },
  centerLabel: { ...type.tiny, color: t.colors.faint, marginTop: 2 },
}));

export function Legend({ data, total }: { data: Slice[]; total: number }) {
  const s = useLegendStyles();
  return (
    <View style={s.wrap}>
      {data.map((d) => (
        <View key={d.label} style={s.item}>
          <View style={[s.dot, { backgroundColor: d.color }]} />
          <Text style={s.label} numberOfLines={1}>
            {d.label}
          </Text>
          <Text style={s.pct}>{total > 0 ? Math.round((d.value / total) * 100) : 0}%</Text>
        </View>
      ))}
    </View>
  );
}

const useLegendStyles = makeStyles((t) => ({
  wrap: { gap: spacing.sm, flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 9, height: 9, borderRadius: 3 },
  label: { ...type.small, color: t.colors.text, flex: 1 },
  pct: { ...type.smallMed, color: t.colors.muted, ...tabularNums },
}));

export type Bar = { label: string; value: number; highlight?: boolean };

/**
 * Compact column chart for short series — the last seven days of spending on
 * the home screen. Bars grow on mount so the shape reads as a change over time.
 */
export function MiniBars({
  data,
  height = 64,
  color,
}: {
  data: Bar[];
  height?: number;
  color?: string;
}) {
  const theme = useTheme();
  const s = useBarStyles();
  const grow = useRef(new Animated.Value(0)).current;
  const max = Math.max(...data.map((d) => d.value), 1);

  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, {
      toValue: 1,
      duration: duration.slow,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [grow, data]);

  return (
    <View style={s.wrap}>
      <View style={[s.plot, { height }]}>
        {data.map((d, i) => {
          // Anything non-zero keeps a visible stub so empty days stay legible.
          const ratio = d.value > 0 ? Math.max(0.06, d.value / max) : 0.03;
          return (
            <View key={`${d.label}-${i}`} style={s.column}>
              <Animated.View
                style={[
                  s.bar,
                  {
                    backgroundColor: d.value > 0 ? (color ?? theme.colors.accent) : theme.colors.well,
                    height: grow.interpolate({
                      inputRange: [0, 1],
                      outputRange: [2, Math.round(height * ratio)],
                    }),
                    opacity: d.highlight ? 1 : 0.82,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>

      <View style={s.labels}>
        {data.map((d, i) => (
          <Text key={`${d.label}-${i}`} style={[s.label, d.highlight && s.labelActive]}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const useBarStyles = makeStyles((t) => ({
  wrap: { gap: spacing.sm },
  plot: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  column: { flex: 1, justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: radius.xs, minHeight: 2 },
  labels: { flexDirection: 'row', gap: spacing.sm },
  label: { ...type.tiny, color: t.colors.faint, flex: 1, textAlign: 'center' },
  labelActive: { color: t.colors.text, fontWeight: '700' },
}));
