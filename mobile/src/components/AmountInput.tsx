import React from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { makeStyles, useTheme } from '../context/ThemeContext';
import { radius, spacing, tabularNums, type } from '../lib/theme';
import { CURRENCY_SYMBOL } from '../lib/money';

/** Drops anything that isn't a number, keeps one dot, caps at two decimals. */
export function sanitizeAmount(text: string): string {
  let out = text.replace(/[^0-9.]/g, '');
  const dot = out.indexOf('.');
  if (dot !== -1) {
    out = out.slice(0, dot + 1) + out.slice(dot + 1).replace(/\./g, '');
  }
  const [whole, decimals] = out.split('.');
  const trimmed = whole.length > 1 ? whole.replace(/^0+(?=\d)/, '') : whole;
  return decimals !== undefined ? `${trimmed}.${decimals.slice(0, 2)}` : trimmed;
}

/** "1234.5" -> "1,234.5", preserving a trailing dot while it's being typed. */
function group(raw: string): string {
  if (!raw) return '';
  const [whole, decimals] = raw.split('.');
  const grouped = Number(whole || '0').toLocaleString(undefined, { maximumFractionDigits: 0 });
  return decimals !== undefined ? `${grouped}.${decimals}` : grouped;
}

/** Amount entry as a headline figure, typed with the system decimal keyboard. */
export function AmountInput({
  value,
  onChange,
  tone,
  autoFocus = false,
}: {
  /** Raw digits as typed, e.g. "12.5". Not minor units. */
  value: string;
  onChange: (next: string) => void;
  /** Colours the figure — expense red, income green, accent otherwise. */
  tone?: 'income' | 'expense';
  autoFocus?: boolean;
}) {
  const s = useStyles();
  const theme = useTheme();

  const color =
    tone === 'income'
      ? theme.colors.income
      : tone === 'expense'
        ? theme.colors.expense
        : theme.colors.text;

  return (
    <View style={s.display}>
      <Text style={[s.symbol, { color }]}>{CURRENCY_SYMBOL}</Text>
      <TextInput
        value={group(value)}
        onChangeText={(t) => onChange(sanitizeAmount(t))}
        placeholder="0"
        placeholderTextColor={theme.colors.faint}
        keyboardType="decimal-pad"
        inputMode="decimal"
        autoFocus={autoFocus}
        style={[s.figure, { color }]}
      />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  display: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  symbol: { ...type.h2, opacity: 0.55 },
  figure: {
    ...type.display,
    fontSize: 46,
    lineHeight: 54,
    minWidth: 60,
    textAlign: 'center',
    ...tabularNums,
    ...Platform.select({ web: { outlineStyle: 'none' as any }, default: {} }),
  },
}));

/** Compact single-line amount field, for forms where the pad would be overkill. */
export function AmountField({
  value,
  onChange,
  placeholder = '0.00',
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}) {
  const s = useFieldStyles();
  const theme = useTheme();
  return (
    <View style={s.wrap}>
      <Text style={s.symbol}>{CURRENCY_SYMBOL}</Text>
      <TextInput
        value={value}
        onChangeText={(t) => onChange(sanitizeAmount(t))}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.faint}
        keyboardType="decimal-pad"
        inputMode="decimal"
        style={s.input}
      />
    </View>
  );
}

const useFieldStyles = makeStyles((t) => ({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: t.colors.well,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    height: 56,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
  symbol: { ...type.h3, color: t.colors.muted },
  input: {
    flex: 1,
    ...type.h2,
    color: t.colors.text,
    ...tabularNums,
    ...Platform.select({ web: { outlineStyle: 'none' as any }, default: {} }),
  },
}));
