import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { deleteDebt, getDebts } from '../lib/api';
import type { DebtBalance, DebtDirection } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  AppHeader,
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmSheet,
  Empty,
  ErrorNote,
  FadeIn,
  ProgressBar,
  Screen,
  Segmented,
  Skeleton,
} from '../components/ui';
import { radius, spacing, tabularNums, type } from '../lib/theme';
import { daysUntil, formatMoney, relativeDay } from '../lib/money';
import { dueLabel, dueTone } from '../lib/display';
import type { RootStackParamList } from '../navigation';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function DebtsScreen() {
  const { household } = useAuth();
  const navigation = useNavigation<Nav>();
  const s = useStyles();
  const theme = useTheme();

  const [direction, setDirection] = useState<DebtDirection>('i_owe');
  const [debts, setDebts] = useState<DebtBalance[]>([]);
  const [pendingDelete, setPendingDelete] = useState<DebtBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!household) return;
    setError(null);
    try {
      setDebts(await getDebts(household.id));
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

  const owing = direction === 'i_owe';
  const accent = owing ? theme.colors.expense : theme.colors.income;

  const visible = useMemo(
    () =>
      debts
        .filter((d) => d.direction === direction)
        // Dated debts first, soonest at the top; undated ones sink to the bottom.
        .sort((a, b) => {
          if (a.due_date && b.due_date) return a.due_date < b.due_date ? -1 : 1;
          if (a.due_date) return -1;
          if (b.due_date) return 1;
          return 0;
        }),
    [debts, direction]
  );

  const totals = useMemo(() => {
    const remaining = visible.reduce((sum, d) => sum + d.remaining, 0);
    const original = visible.reduce((sum, d) => sum + d.amount, 0);
    const overdue = visible.filter((d) => d.due_date && daysUntil(d.due_date) < 0).length;
    return { remaining, original, paid: original - remaining, overdue };
  }, [visible]);

  async function confirmDelete() {
    const debt = pendingDelete;
    if (!debt) return;
    setPendingDelete(null);
    try {
      await deleteDebt(debt.id);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  const header = <AppHeader title="Debts" subtitle="What is owed, both ways" large />;

  if (loading) {
    return (
      <Screen header={header} tabBar>
        <Skeleton height={46} style={{ borderRadius: radius.sm }} />
        <Skeleton height={130} style={{ borderRadius: radius.lg }} />
        <Skeleton height={120} style={{ borderRadius: radius.lg }} />
        <Skeleton height={120} style={{ borderRadius: radius.lg }} />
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
      <Segmented
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'i_owe', label: 'Due to pay', tone: 'expense' },
          { value: 'owed_to_me', label: 'Due to get', tone: 'income' },
        ]}
      />

      <ErrorNote>{error}</ErrorNote>

      <FadeIn>
        <Card>
          <Text style={s.totalLabel}>
            {owing ? 'Still to pay' : 'Still to collect'}
          </Text>
          <Text style={[s.totalValue, { color: accent }]}>{formatMoney(totals.remaining)}</Text>

          <View style={s.totalMeta}>
            <Text style={s.totalMetaText}>
              {visible.length} open · {formatMoney(totals.paid)} settled so far
            </Text>
            {totals.overdue > 0 ? (
              <Badge label={`${totals.overdue} overdue`} tone="expense" />
            ) : null}
          </View>

          {totals.original > 0 ? (
            <View style={s.totalBar}>
              <ProgressBar progress={totals.paid / totals.original} color={accent} height={6} />
            </View>
          ) : null}
        </Card>
      </FadeIn>

      {visible.length === 0 ? (
        <Card>
          <Empty
            icon={owing ? 'check' : 'users'}
            title={owing ? 'Nothing to pay' : 'Nobody owes you'}
            body={
              owing
                ? 'You are square with everyone. Enjoy it.'
                : 'When you lend something out, record it here so it does not get forgotten.'
            }
            action={owing ? 'Add something I owe' : 'Add something owed to me'}
            onAction={() => navigation.navigate('AddDebt', { direction })}
          />
        </Card>
      ) : (
        visible.map((d, i) => {
          const days = d.due_date ? daysUntil(d.due_date) : null;
          const label = dueLabel(days);
          const tone = dueTone(days);
          const progress = d.amount > 0 ? d.paid / d.amount : 0;

          return (
            <FadeIn key={d.id} delay={Math.min(i, 6) * 45}>
              <Card onLongPress={() => setPendingDelete(d)}>
                <View style={s.head}>
                  <Avatar icon="user" tone={owing ? 'expense' : 'income'} />

                  <View style={s.headMain}>
                    <Text style={s.name} numberOfLines={1}>
                      {d.counterparty}
                    </Text>
                    <Text style={s.sub} numberOfLines={1}>
                      {d.due_date ? relativeDay(d.due_date) : 'No due date'}
                      {d.note ? ` · ${d.note}` : ''}
                    </Text>
                  </View>

                  <View style={s.headRight}>
                    <Text style={[s.amount, { color: accent }]}>{formatMoney(d.remaining)}</Text>
                    {d.paid > 0 ? (
                      <Text style={s.amountSub}>of {formatMoney(d.amount)}</Text>
                    ) : null}
                  </View>
                </View>

                {d.paid > 0 ? (
                  <View style={s.progress}>
                    <ProgressBar progress={progress} color={accent} height={6} />
                    <Text style={s.progressText}>
                      {Math.round(progress * 100)}% settled
                    </Text>
                  </View>
                ) : null}

                <View style={s.actions}>
                  {label ? <Badge label={label} tone={tone} /> : <View />}
                  <Button
                    title={owing ? 'Pay' : 'Collect'}
                    variant="secondary"
                    size="sm"
                    icon="check"
                    onPress={() => navigation.navigate('SettleDebt', { debtId: d.id })}
                  />
                </View>
              </Card>
            </FadeIn>
          );
        })
      )}

      {visible.length > 0 && <Text style={s.tip}>Long-press a card to delete it.</Text>}

      <ConfirmSheet
        visible={pendingDelete !== null}
        title={pendingDelete ? `Delete the debt with ${pendingDelete.counterparty}?` : 'Delete debt'}
        body="This removes the debt and its payment history. Transactions already recorded against it stay."
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  totalLabel: { ...type.overline, color: t.colors.faint },
  totalValue: { ...type.h1, fontSize: 34, ...tabularNums },
  totalMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  totalMetaText: { ...type.small, color: t.colors.muted, flex: 1 },
  totalBar: { marginTop: spacing.xs },

  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headMain: { flex: 1, gap: 3 },
  name: { ...type.h3, color: t.colors.text },
  sub: { ...type.small, color: t.colors.muted },
  headRight: { alignItems: 'flex-end', gap: 2 },
  amount: { ...type.h3, ...tabularNums },
  amountSub: { ...type.tiny, color: t.colors.faint, ...tabularNums },

  progress: { gap: spacing.xs, marginTop: spacing.xs },
  progressText: { ...type.tiny, color: t.colors.faint },

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },

  tip: { ...type.tiny, color: t.colors.faint, textAlign: 'center', marginTop: spacing.sm },
}));
