import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { deleteTransaction, getTransactions } from '../lib/api';
import type { TransactionRow } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  AppHeader,
  Card,
  ConfirmSheet,
  Divider,
  Empty,
  ErrorNote,
  FadeIn,
  Input,
  Row,
  Screen,
  Segmented,
  Skeleton,
} from '../components/ui';
import { radius, spacing, tabularNums, type } from '../lib/theme';
import { formatMoney, relativeDay } from '../lib/money';
import { TX_ICON, TX_TONE, txSign } from '../lib/display';
import type { RootStackParamList } from '../navigation';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Filter = 'all' | 'expense' | 'income';

export default function TransactionsScreen() {
  const { household } = useAuth();
  const navigation = useNavigation<Nav>();
  const s = useStyles();
  const theme = useTheme();

  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<TransactionRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!household) return;
    setError(null);
    try {
      setRows(await getTransactions(household.id, 200));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [household]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== 'all' && r.kind !== filter) return false;
      if (!needle) return true;
      return [r.note, r.category?.name, r.account?.name]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(needle));
    });
  }, [rows, filter, query]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of filtered) {
      if (r.kind === 'income') income += r.amount;
      else if (r.kind === 'expense') expense += r.amount;
    }
    return { income, expense };
  }, [filtered]);

  // Group by day so the list reads like a statement.
  const groups = useMemo(() => {
    const map = new Map<string, TransactionRow[]>();
    for (const r of filtered) {
      const list = map.get(r.occurred_on) ?? [];
      list.push(r);
      map.set(r.occurred_on, list);
    }
    return [...map.entries()];
  }, [filtered]);

  async function confirmDelete() {
    const row = pendingDelete;
    if (!row) return;
    setPendingDelete(null);
    try {
      await deleteTransaction(row.id);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  const header = <AppHeader title="Activity" subtitle={`${rows.length} recorded`} large />;

  if (loading) {
    return (
      <Screen header={header} tabBar>
        <Skeleton height={46} style={{ borderRadius: radius.sm }} />
        <Skeleton height={72} style={{ borderRadius: radius.lg }} />
        <Skeleton height={200} style={{ borderRadius: radius.lg }} />
        <Skeleton height={200} style={{ borderRadius: radius.lg }} />
      </Screen>
    );
  }

  return (
    <Screen
      header={header}
      tabBar
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={theme.colors.muted}
          colors={[theme.colors.accent]}
          progressBackgroundColor={theme.colors.surface}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
        />
      }
    >
      <Input
        icon="search"
        value={query}
        onChangeText={setQuery}
        placeholder="Search notes, categories, accounts"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />

      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'expense', label: 'Out', tone: 'expense' },
          { value: 'income', label: 'In', tone: 'income' },
        ]}
      />

      <ErrorNote>{error}</ErrorNote>

      {/* Totals for whatever is currently on screen. */}
      <Card>
        <View style={s.totals}>
          <View style={s.total}>
            <Text style={s.totalLabel}>In</Text>
            <Text style={[s.totalValue, { color: theme.colors.income }]}>
              {formatMoney(totals.income)}
            </Text>
          </View>
          <View style={s.totalDivider} />
          <View style={s.total}>
            <Text style={s.totalLabel}>Out</Text>
            <Text style={[s.totalValue, { color: theme.colors.expense }]}>
              {formatMoney(totals.expense)}
            </Text>
          </View>
          <View style={s.totalDivider} />
          <View style={s.total}>
            <Text style={s.totalLabel}>Net</Text>
            <Text style={s.totalValue}>
              {totals.income - totals.expense > 0 ? '+' : ''}
              {formatMoney(totals.income - totals.expense)}
            </Text>
          </View>
        </View>
      </Card>

      {groups.length === 0 ? (
        <Card>
          <Empty
            icon={query ? 'search' : 'inbox'}
            title={query ? 'Nothing matches that' : 'No transactions here yet'}
            body={
              query
                ? 'Try a different word, or clear the search.'
                : 'Use the + button below to record your first one.'
            }
            action={query ? 'Clear search' : undefined}
            onAction={query ? () => setQuery('') : undefined}
          />
        </Card>
      ) : (
        groups.map(([date, items], groupIndex) => {
          const dayNet = items.reduce(
            (sum, t) =>
              sum + (t.kind === 'income' ? t.amount : t.kind === 'expense' ? -t.amount : 0),
            0
          );
          return (
            <FadeIn key={date} delay={Math.min(groupIndex, 6) * 40} style={s.group}>
              <View style={s.groupHeader}>
                <Text style={s.groupDate}>{relativeDay(date)}</Text>
                <Text
                  style={[
                    s.groupTotal,
                    { color: dayNet < 0 ? theme.colors.muted : theme.colors.income },
                  ]}
                >
                  {dayNet > 0 ? '+' : ''}
                  {formatMoney(dayNet)}
                </Text>
              </View>

              <Card flush>
                {items.map((t, i) => (
                  <React.Fragment key={t.id}>
                    {i > 0 && <Divider inset={spacing.lg} />}
                    <Row
                      icon={TX_ICON[t.kind]}
                      iconTone={TX_TONE[t.kind]}
                      title={t.note || t.category?.name || t.kind}
                      subtitle={[t.account?.name, t.note ? t.category?.name : null]
                        .filter(Boolean)
                        .join(' · ')}
                      value={`${txSign(t.kind)}${formatMoney(t.amount)}`}
                      valueColor={
                        t.kind === 'income'
                          ? theme.colors.income
                          : t.kind === 'expense'
                            ? theme.colors.text
                            : theme.colors.muted
                      }
                      onPress={() => navigation.navigate('AddTransaction', { id: t.id })}
                      onLongPress={() => setPendingDelete(t)}
                    />
                  </React.Fragment>
                ))}
              </Card>
            </FadeIn>
          );
        })
      )}

      {groups.length > 0 && <Text style={s.tip}>Tap a row to edit it, long-press to delete it.</Text>}

      <ConfirmSheet
        visible={pendingDelete !== null}
        title="Delete this transaction?"
        body={
          pendingDelete
            ? `${pendingDelete.note || pendingDelete.category?.name || pendingDelete.kind} · ${formatMoney(
                pendingDelete.amount
              )}. This cannot be undone.`
            : undefined
        }
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  totals: { flexDirection: 'row', alignItems: 'center' },
  total: { flex: 1, alignItems: 'center', gap: 4 },
  totalLabel: { ...type.tiny, color: t.colors.muted },
  totalValue: { ...type.h3, color: t.colors.text, ...tabularNums },
  totalDivider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: t.colors.border },

  group: { gap: spacing.sm },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  groupDate: { ...type.overline, color: t.colors.faint },
  groupTotal: { ...type.smallMed, ...tabularNums },

  tip: { ...type.tiny, color: t.colors.faint, textAlign: 'center', marginTop: spacing.sm },
}));
