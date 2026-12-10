import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './Icon';
import { Button, Chip, IconButton, PressableScale, Sheet } from './ui';
import { makeStyles, useTheme } from '../context/ThemeContext';
import { radius, spacing, tabularNums, type } from '../lib/theme';
import {
  addDays,
  addMonths,
  formatDate,
  formatMonth,
  monthGrid,
  monthOf,
  relativeDay,
  today,
  WEEKDAY_LABELS,
} from '../lib/money';
import * as haptics from '../lib/haptics';

/**
 * Date entry without typing "YYYY-MM-DD". Two shortcut chips cover almost every
 * real entry, and the field itself opens a calendar for the rest.
 */
export function DateField({
  value,
  onChange,
  /** Allows an empty value, for things like an optional due date. */
  clearable = false,
  /** Shortcut chips shown under the field. */
  shortcuts = 'past',
}: {
  value: string;
  onChange: (next: string) => void;
  clearable?: boolean;
  shortcuts?: 'past' | 'future';
}) {
  const s = useStyles();
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  const quick =
    shortcuts === 'past'
      ? [
          { label: 'Today', date: today() },
          { label: 'Yesterday', date: addDays(today(), -1) },
        ]
      : [
          { label: 'Today', date: today() },
          { label: 'In a week', date: addDays(today(), 7) },
          { label: 'In a month', date: addMonths(today(), 1) },
        ];

  return (
    <View style={s.wrap}>
      <PressableScale onPress={() => setOpen(true)} style={s.field} scaleTo={0.985}>
        <Icon name="calendar" size={18} color={theme.colors.faint} />
        <Text style={[s.value, !value && s.placeholder]}>
          {value ? relativeDay(value) : 'Pick a date'}
        </Text>
        {value && relativeDay(value) !== formatDate(value) ? (
          <Text style={s.hint}>{formatDate(value)}</Text>
        ) : null}
        <Icon name="chevronDown" size={16} color={theme.colors.faint} />
      </PressableScale>

      <View style={s.chips}>
        {quick.map((q) => (
          <Chip
            key={q.label}
            label={q.label}
            active={value === q.date}
            onPress={() => onChange(q.date)}
          />
        ))}
        {clearable && value ? <Chip label="No date" onPress={() => onChange('')} /> : null}
      </View>

      <CalendarSheet
        visible={open}
        value={value}
        onClose={() => setOpen(false)}
        onPick={(date) => {
          onChange(date);
          setOpen(false);
        }}
      />
    </View>
  );
}

function CalendarSheet({
  visible,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  value: string;
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const s = useStyles();
  const theme = useTheme();
  const [month, setMonth] = useState(() => monthOf(value || today()));
  const cells = monthGrid(month);
  const now = today();

  // Re-open on the month the current value is in, not wherever it was left.
  useEffect(() => {
    if (visible) setMonth(monthOf(value || today()));
  }, [visible, value]);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={s.calHeader}>
        <IconButton
          name="chevronLeft"
          label="Previous month"
          onPress={() => setMonth(monthOf(addMonths(`${month}-01`, -1)))}
        />
        <Text style={s.calTitle}>{formatMonth(month)}</Text>
        <IconButton
          name="chevronRight"
          label="Next month"
          onPress={() => setMonth(monthOf(addMonths(`${month}-01`, 1)))}
        />
      </View>

      <View style={s.weekdays}>
        {WEEKDAY_LABELS.map((d, i) => (
          <Text key={i} style={s.weekday}>
            {d}
          </Text>
        ))}
      </View>

      <View style={s.grid}>
        {cells.map((date, i) => {
          if (!date) return <View key={`blank-${i}`} style={s.cell} />;
          const selected = date === value;
          const isToday = date === now;
          return (
            <Pressable
              key={date}
              style={s.cell}
              onPress={() => {
                haptics.tapped();
                onPick(date);
              }}
            >
              <View style={[s.day, selected && s.daySelected, !selected && isToday && s.dayToday]}>
                <Text
                  style={[
                    s.dayText,
                    selected && { color: theme.colors.onAccent, fontWeight: '700' },
                    !selected && isToday && { color: theme.colors.accent, fontWeight: '700' },
                  ]}
                >
                  {Number(date.slice(8))}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Button title="Today" variant="subtle" onPress={() => onPick(now)} />
    </Sheet>
  );
}

const useStyles = makeStyles((t) => ({
  wrap: { gap: spacing.sm },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: t.colors.well,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    height: 50,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
  value: { ...type.bodyMed, color: t.colors.text, flex: 1 },
  placeholder: { color: t.colors.faint, fontWeight: '400' },
  hint: { ...type.small, color: t.colors.faint },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },

  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calTitle: { ...type.h3, color: t.colors.text },

  weekdays: { flexDirection: 'row' },
  weekday: {
    ...type.tiny,
    color: t.colors.faint,
    width: `${100 / 7}%`,
    textAlign: 'center',
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  day: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { backgroundColor: t.colors.accent },
  dayToday: { borderWidth: 1.5, borderColor: t.colors.accentBorder },
  dayText: { ...type.body, color: t.colors.text, ...tabularNums },
}));
