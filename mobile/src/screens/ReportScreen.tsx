import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { getMonthlySpendByCategory, type CategoryTotal } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  AppHeader,
  Badge,
  Card,
  Empty,
  ErrorNote,
  FadeIn,
  Icon,
  IconButton,
  ProgressBar,
  Screen,
  SectionHeader,
  Skeleton,
} from '../components/ui';
import { Donut, Legend, type Slice } from '../components/charts';
import { radius, spacing, tabularNums, type } from '../lib/theme';
import { addMonths, formatMoney, formatMonth, monthOf, today } from '../lib/money';

/** Slices past this point are folded into a single "Other" wedge. */
const MAX_SLICES = 6;

export default function ReportScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const s = useStyles();
  const theme = useTheme();

  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<CategoryTotal[]>([]);
  const [prevTotal, setPrevTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const month = useMemo(() => monthOf(addMonths(today(), offset)), [offset]);

  const load = useCallback(async () => {
    if (!household) return;
    setLoading(true);
    setError(null);
    const previous = monthOf(addMonths(`${month}-01`, -1));
    try {
      const [current, prior] = await Promise.all([
        getMonthlySpendByCategory(household.id, month),
        getMonthlySpendByCategory(household.id, previous),
      ]);
      setRows(current);
      setPrevTotal(prior.reduce((sum, r) => sum + r.total, 0));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [household, month]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const total = useMemo(() => rows.reduce((sum, r) => sum + r.total, 0), [rows]);

  const slices: Slice[] = useMemo(() => {
    const head = rows.slice(0, MAX_SLICES).map((r, i) => ({
      label: r.name,
      value: r.total,
      color: theme.chart[i % theme.chart.length],
    }));
    const restTotal = rows.slice(MAX_SLICES).reduce((sum, r) => sum + r.total, 0);
    if (restTotal > 0) {
      head.push({ label: 'Everything else', value: restTotal, color: theme.colors.faint });
    }
    return head;
  }, [rows, theme]);

  const delta = prevTotal > 0 ? (total - prevTotal) / prevTotal : null;
  const max = rows[0]?.total ?? 1;

  const header = (
    <AppHeader
      title="Monthly report"
      subtitle="Where the money went"
      onBack={() => navigation.goBack()}
    />
  );

  return (
    <Screen header={header}>
      {/* Month picker */}
      <View style={s.monthNav}>
        <IconButton
          name="chevronLeft"
          label="Previous month"
          onPress={() => setOffset((o) => o - 1)}
        />
        <Text style={s.monthText}>{formatMonth(month)}</Text>
        <View style={offset >= 0 ? s.navDisabled : undefined}>
          <IconButton
            name="chevronRight"
            label="Next month"
            onPress={() => setOffset((o) => Math.min(0, o + 1))}
          />
        </View>
      </View>

      <ErrorNote>{error}</ErrorNote>

      {loading ? (
        <>
          <Skeleton height={220} style={{ borderRadius: radius.lg }} />
          <Skeleton height={200} style={{ borderRadius: radius.lg }} />
        </>
      ) : rows.length === 0 ? (
        <Card>
          <Empty
            icon="pie"
            title="Nothing spent this month"
            body="Once expenses are recorded with a category, the breakdown shows up here."
          />
        </Card>
      ) : (
        <>
          <FadeIn>
            <Card>
              <View style={s.summary}>
                <Donut
                  data={slices}
                  centerValue={formatMoney(total)}
                  centerLabel="spent"
                  size={150}
                  thickness={18}
                />
                <Legend data={slices} total={total} />
              </View>

              {delta !== null ? (
                <View style={s.deltaRow}>
                  <Icon
                    name={delta > 0 ? 'trendUp' : 'trendDown'}
                    size={15}
                    color={delta > 0 ? theme.colors.expense : theme.colors.income}
                    strokeWidth={2.3}
                  />
                  <Text style={s.deltaText}>
                    {Math.abs(Math.round(delta * 100))}%{' '}
                    {delta > 0 ? 'more' : 'less'} than last month
                  </Text>
                  <Badge
                    label={formatMoney(prevTotal)}
                    tone="neutral"
                  />
                </View>
              ) : null}
            </Card>
          </FadeIn>

          <SectionHeader title={`${rows.length} categories`} />

          <FadeIn delay={80}>
            <Card>
              {rows.map((r, i) => (
                <View key={r.name} style={s.bar}>
                  <View style={s.barHead}>
                    <View style={s.barLabelRow}>
                      <View
                        style={[
                          s.dot,
                          {
                            backgroundColor:
                              i < MAX_SLICES
                                ? theme.chart[i % theme.chart.length]
                                : theme.colors.faint,
                          },
                        ]}
                      />
                      <Text style={s.barName} numberOfLines={1}>
                        {r.name}
                      </Text>
                    </View>
                    <Text style={s.barValue}>{formatMoney(r.total)}</Text>
                  </View>

                  <ProgressBar
                    progress={r.total / max}
                    height={6}
                    color={
                      i < MAX_SLICES ? theme.chart[i % theme.chart.length] : theme.colors.faint
                    }
                  />

                  <Text style={s.barPct}>
                    {total > 0 ? Math.round((r.total / total) * 100) : 0}% of the month
                  </Text>
                </View>
              ))}
            </Card>
          </FadeIn>
        </>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthText: { ...type.h3, color: t.colors.text },
  navDisabled: { opacity: 0.35 },

  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },

  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
  },
  deltaText: { ...type.small, color: t.colors.muted, flex: 1 },

  bar: { gap: spacing.sm, paddingVertical: spacing.sm },
  barHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  barLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  barName: { ...type.bodyMed, color: t.colors.text, flex: 1 },
  barValue: { ...type.bodyMed, fontWeight: '600', color: t.colors.text, ...tabularNums },
  barPct: { ...type.tiny, color: t.colors.faint },
}));
