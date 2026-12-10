// Design tokens. Two palettes over one shape, so every component can be written
// against `Theme` and get light/dark for free. Nothing here imports React —
// the provider and the `useTheme` / `makeStyles` hooks live in
// `src/context/ThemeContext.tsx`.

import { Platform, type TextStyle } from 'react-native';

export type ThemeName = 'light' | 'dark';

export type Colors = {
  /** Page background, behind everything. */
  bg: string;
  /** Raised container: cards, sheets, the tab bar. */
  surface: string;
  /** Inset wells inside a surface: progress tracks, code blocks, chips. */
  well: string;
  /** Pressed / hovered state for interactive surfaces. */
  surfacePressed: string;

  border: string;
  borderStrong: string;

  text: string;
  muted: string;
  faint: string;

  accent: string;
  accentSoft: string;
  accentBorder: string;
  /** Text/icons sitting directly on `accent`. */
  onAccent: string;

  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  warn: string;
  warnSoft: string;
  info: string;
  infoSoft: string;

  /** Text/icons on top of the hero gradient. */
  onBrand: string;
  onBrandMuted: string;

  shadow: string;
  /** Scrim behind modals and sheets. */
  scrim: string;
};

export type Theme = {
  name: ThemeName;
  dark: boolean;
  colors: Colors;
  /** Diagonal gradient stops for the balance hero. */
  brandGradient: readonly [string, string, string];
  /** Categorical series colours for charts, ordered by visual priority. */
  chart: readonly string[];
};

const light: Colors = {
  bg: '#F3F4F8',
  surface: '#FFFFFF',
  well: '#F1F2F6',
  surfacePressed: '#EDEEF3',

  border: '#E5E6EC',
  borderStrong: '#D3D5DE',

  text: '#15161C',
  muted: '#5E6373',
  faint: '#8C91A2',

  accent: '#6246CE',
  accentSoft: '#EFEBFC',
  accentBorder: '#DCD3F8',
  onAccent: '#FFFFFF',

  income: '#0B8F62',
  incomeSoft: '#E2F5EC',
  expense: '#D22D3A',
  expenseSoft: '#FCEAEC',
  warn: '#A96A08',
  warnSoft: '#FBF0DD',
  info: '#0A6FB8',
  infoSoft: '#E3F0FA',

  onBrand: '#FFFFFF',
  onBrandMuted: 'rgba(255,255,255,0.72)',

  shadow: '#0B1020',
  scrim: 'rgba(14,15,22,0.42)',
};

const dark: Colors = {
  bg: '#0A0A0F',
  surface: '#15161C',
  well: '#1E1F27',
  surfacePressed: '#22232C',

  border: '#26272F',
  borderStrong: '#35363F',

  text: '#ECEDF1',
  muted: '#9A9EAC',
  faint: '#6A6E7D',

  accent: '#A18CFF',
  accentSoft: '#211B3A',
  accentBorder: '#362B5F',
  onAccent: '#14102A',

  income: '#3FD69B',
  incomeSoft: '#0E2A20',
  expense: '#FF6B72',
  expenseSoft: '#2E1417',
  warn: '#F5B14C',
  warnSoft: '#2C2009',
  info: '#5CACFF',
  infoSoft: '#0E2135',

  onBrand: '#FFFFFF',
  onBrandMuted: 'rgba(255,255,255,0.68)',

  shadow: '#000000',
  scrim: 'rgba(0,0,0,0.62)',
};

export const themes: Record<ThemeName, Theme> = {
  light: {
    name: 'light',
    dark: false,
    colors: light,
    brandGradient: ['#7C5CE6', '#5B3FC4', '#3E2C93'],
    chart: ['#6246CE', '#0B8F62', '#D9822B', '#0A6FB8', '#C2379B', '#0F9DA8', '#D22D3A', '#7A8194'],
  },
  dark: {
    name: 'dark',
    dark: true,
    colors: dark,
    brandGradient: ['#6E52DE', '#4B37AA', '#2A1F6B'],
    chart: ['#A18CFF', '#3FD69B', '#F5B14C', '#5CACFF', '#F887C6', '#4ED6DF', '#FF6B72', '#8B93A6'],
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 40,
} as const;

export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;

/** Animation durations, in ms. Kept short — this is a utility app. */
export const duration = {
  fast: 140,
  base: 240,
  slow: 420,
  count: 700,
} as const;

/**
 * Numerals line up in columns only with tabular figures. `fontVariant` is a
 * no-op on Android, where the default Roboto digits are already monospaced.
 */
export const tabularNums: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * Type scale. Sizes and weights only — colour is applied at the call site so
 * one scale serves both palettes.
 */
export const type = {
  display: { fontSize: 40, fontWeight: '700', letterSpacing: -1.2, lineHeight: 46 },
  h1: { fontSize: 28, fontWeight: '700', letterSpacing: -0.6, lineHeight: 34 },
  h2: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3, lineHeight: 27 },
  h3: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2, lineHeight: 23 },
  body: { fontSize: 15, fontWeight: '400', lineHeight: 21 },
  bodyMed: { fontSize: 15, fontWeight: '500', lineHeight: 21 },
  small: { fontSize: 13, fontWeight: '400', lineHeight: 18 },
  smallMed: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  tiny: { fontSize: 11, fontWeight: '500', lineHeight: 15 },
  /** All-caps section eyebrow. */
  overline: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, lineHeight: 14 },
} satisfies Record<string, TextStyle>;

/**
 * Shadows read as dirt on dark backgrounds, so dark mode leans on borders and
 * near-black surfaces for depth instead of spreading a glow.
 */
export function elevation(theme: Theme, level: 1 | 2 | 3) {
  if (theme.dark) {
    return Platform.select({
      android: { elevation: level },
      default: {
        shadowColor: theme.colors.shadow,
        shadowOpacity: 0.5,
        shadowRadius: [8, 16, 28][level - 1],
        shadowOffset: { width: 0, height: [2, 6, 12][level - 1] },
      },
    })!;
  }
  return Platform.select({
    android: { elevation: level * 2 },
    default: {
      shadowColor: theme.colors.shadow,
      shadowOpacity: [0.05, 0.08, 0.12][level - 1],
      shadowRadius: [10, 20, 34][level - 1],
      shadowOffset: { width: 0, height: [3, 8, 16][level - 1] },
    },
  })!;
}

/** `StyleSheet.absoluteFillObject` is not in the RN 0.86 type surface. */
export const fillParent = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
} as const;

/** Colour for a signed delta: green up, red down, neutral at zero. */
export function amountColor(theme: Theme, value: number): string {
  if (value > 0) return theme.colors.income;
  if (value < 0) return theme.colors.expense;
  return theme.colors.muted;
}
