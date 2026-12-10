import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  getAccountBalances,
  getDebts,
  getRecurringPayments,
  getSummary,
  getTransactions,
  getTransactionsBetween,
} from '../lib/api';
import type {
  AccountBalance,
  DebtBalance,
  HouseholdSummary,
  RecurringPayment,
  TransactionRow,
} from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  AppHeader,
  Avatar,
  Badge,
  Card,
  Divider,
  Empty,
  ErrorNote,
  FadeIn,
  HeroCard,
  Icon,
  PressableScale,
  Row,
  Screen,
  SectionHeader,
  Skeleton,
} from '../components/ui';
import { MiniBars } from '../components/charts';
import { radius, spacing, tabularNums, type } from '../lib/theme';
import {
  addDays,
  daysUntil,
  formatDateShort,
  formatMoney,
  monthOf,
  monthRange,
  relativeDay,
  today,
} from '../lib/money';
import {
  ACCOUNT_ICON,
  ACCOUNT_LABEL,
  dueLabel,
  dueTone,
  greeting,
  TX_ICON,
  TX_TONE,
  txSign,
} from '../lib/display';
import type { RootStackParamList } from '../navigation';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const QUICK_ACTIONS = [
  { kind: 'expense', label: 'Expense', icon: 'arrowUpRight', tone: 'expense' },
  { kind: 'income', label: 'Income', icon: 'arrowDownLeft', tone: 'income' },
  { kind: 'transfer', label: 'Transfer', icon: 'swap', tone: 'info' },
] as const;

export default function HomeScreen() {
  const { household, displayName } = useAuth();
  const navigation = useNavigation<Nav>();
  const s = useStyles();
  const theme = useTheme();

  const [summary, setSummary] = useState<HouseholdSummary | null>(null);
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [debts, setDebts] = useState<DebtBalance[]>([]);
  const [recent, setRecent] = useState<TransactionRow[]>([]);
  const [monthRows, setMonthRows] = useState<TransactionRow[]>([]);
  const [bills, setBills] = useState<RecurringPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!household) return;
    setError(null);
    const { start, end } = monthRange(monthOf(today()));
    try {
      const [s, a, d, t, m, b] = await Promise.all([
        getSummary(household.id),
        getAccountBalances(household.id),
        getDebts(household.id),
        getTransactions(household.id, 6),
        getTransactionsBetween(household.id, start, end),
        // A side panel, so it must not take the whole screen down with it —
        // e.g. before the recurring_payments table has been created.
        getRecurringPayments(household.id).catch(() => [] as RecurringPayment[]),
      ]);
      setSummary(s);
      setAccounts(a);
      setDebts(d);
      setRecent(t);
      setMonthRows(m);
      setBills(b);
    } catch (e: any) {
      setError(e.message ?? 'Could not load your data.');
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

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of monthRows) {
      if (r.kind === 'income') income += r.amount;
      else if (r.kind === 'expense') expense += r.amount;
    }
    return { income, expense, net: income - expense };
  }, [monthRows]);

  /** Spend per day for the trailing week, oldest first. */
  const week = useMemo(() => {
    const now = today();
    const days = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
    const spend = new Map<string, number>();
    for (const r of monthRows) {
      if (r.kind !== 'expense') continue;
      spend.set(r.occurred_on, (spend.get(r.occurred_on) ?? 0) + r.amount);
    }
    return days.map((date) => ({
      label: new Date(date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'narrow' }),
      value: spend.get(date) ?? 0,
      highlight: date === now,
    }));
  }, [monthRows]);

  const upcoming = useMemo(
    () =>
      debts
        .filter((d) => d.due_date)
        .sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
        .slice(0, 3),
    [debts]
  );

  /** Recurring payments overdue or due within the week, soonest first. */
  const billsDue = useMemo(
    () => bills.filter((b) => daysUntil(b.next_due) <= 7).slice(0, 4),
    [bills]
  );

  const refreshControl = (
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
  );

  const header = (
    <AppHeader
      title={`${greeting()}${displayName ? `, ${displayName}` : ''}`}
      subtitle={household?.name ?? undefined}
      large
    />
  );

  if (loading) {
    return (
      <Screen header={header} tabBar>
        <Skeleton height={188} style={{ borderRadius: radius.xl }} />
        <Skeleton height={92} style={{ borderRadius: radius.lg }} />
        <Skeleton height={140} style={{ borderRadius: radius.lg }} />
        <Skeleton height={160} style={{ borderRadius: radius.lg }} />
      </Screen>
    );
  }

  return (
    <Screen header={header} refreshControl={refreshControl} tabBar>
      <ErrorNote>{error}</ErrorNote>

      <FadeIn>
        <HeroCard
          label="Actual having"
          value={summary?.net_cash ?? 0}
          caption={`Across ${accounts.length} account${accounts.length === 1 ? '' : 's'}`}
          stats={[
            {
              label: 'Due to pay',
              value: formatMoney(summary?.total_i_owe),
              icon: 'arrowUpRight',
            },
            {
              label: 'Due to get',
              value: formatMoney(summary?.total_owed_to_me),
              icon: 'arrowDownLeft',
            },
          ]}
        />
      </FadeIn>

      {/* Quick add */}
      <FadeIn delay={60}>
        <View style={s.quickRow}>
          {QUICK_ACTIONS.map((action) => (
            <PressableScale
              key={action.kind}
              style={s.quickTile}
              onPress={() => navigation.navigate('AddTransaction', { kind: action.kind })}
            >
              <Avatar icon={action.icon} tone={action.tone} size={36} />
              <Text style={s.quickLabel}>{action.label}</Text>
            </PressableScale>
          ))}
        </View>
      </FadeIn>

      {/* This month */}
      <FadeIn delay={120}>
        <SectionHeader title="This month" action="Report" onAction={() => navigation.navigate('Report')} />
        <Card>
          <View style={s.monthRow}>
            <View style={s.monthStat}>
              <View style={s.monthLabelRow}>
                <Icon name="arrowDownLeft" size={13} color={theme.colors.income} strokeWidth={2.6} />
                <Text style={s.monthLabel}>In</Text>
              </View>
              <Text style={[s.monthValue, { color: theme.colors.income }]}>
                {formatMoney(monthTotals.income)}
              </Text>
            </View>

            <View style={s.monthDivider} />

            <View style={s.monthStat}>
              <View style={s.monthLabelRow}>
                <Icon name="arrowUpRight" size={13} color={theme.colors.expense} strokeWidth={2.6} />
                <Text style={s.monthLabel}>Out</Text>
              </View>
              <Text style={[s.monthValue, { color: theme.colors.expense }]}>
                {formatMoney(monthTotals.expense)}
              </Text>
            </View>

            <View style={s.monthDivider} />

            <View style={s.monthStat}>
              <View style={s.monthLabelRow}>
                <Icon
                  name={monthTotals.net >= 0 ? 'trendUp' : 'trendDown'}
                  size={13}
                  color={theme.colors.muted}
                  strokeWidth={2.4}
                />
                <Text style={s.monthLabel}>Net</Text>
              </View>
              <Text
                style={[
                  s.monthValue,
                  { color: monthTotals.net >= 0 ? theme.colors.text : theme.colors.expense },
                ]}
              >
                {monthTotals.net > 0 ? '+' : ''}
                {formatMoney(monthTotals.net)}
              </Text>
            </View>
          </View>

          <Divider />

          <View style={s.weekBlock}>
            <Text style={s.weekTitle}>Last 7 days of spending</Text>
            <MiniBars data={week} color={theme.colors.accent} />
          </View>
        </Card>
      </FadeIn>

      {/* Accounts */}
      <FadeIn delay={180}>
        <SectionHeader
          title="Accounts"
          action="Manage"
          onAction={() => navigation.navigate('Accounts')}
        />
        {accounts.length === 0 ? (
          <Card>
            <Empty
              icon="wallet"
              title="No accounts yet"
              body="Add your cash, bank or wallet so balances can add up."
              action="Add an account"
              onAction={() => navigation.navigate('Accounts')}
            />
          </Card>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.accountStrip}
          >
            {accounts.map((a) => (
              <PressableScale
                key={a.id}
                style={s.accountCard}
                onPress={() => navigation.navigate('Accounts')}
              >
                <Avatar icon={ACCOUNT_ICON[a.type]} tone="accent" size={34} />
                <Text style={s.accountName} numberOfLines={1}>
                  {a.name}
                </Text>
                <Text
                  style={[
                    s.accountBalance,
                    a.balance < 0 && { color: theme.colors.expense },
                  ]}
                  numberOfLines={1}
                >
                  {formatMoney(a.balance)}
                </Text>
                <Text style={s.accountType}>{ACCOUNT_LABEL[a.type]}</Text>
              </PressableScale>
            ))}
          </ScrollView>
        )}
      </FadeIn>

      {/* Coming up */}
      {upcoming.length > 0 && (
        <FadeIn delay={240}>
          <SectionHeader
            title="Coming up"
            action="All"
            onAction={() => navigation.navigate('Tabs', { screen: 'Debts' })}
          />
          <Card flush>
            {upcoming.map((d, i) => {
              const days = daysUntil(d.due_date!);
              const owing = d.direction === 'i_owe';
              return (
                <React.Fragment key={d.id}>
                  {i > 0 && <Divider inset={spacing.lg} />}
                  <Row
                    icon="clock"
                    iconTone={dueTone(days)}
                    title={d.counterparty}
                    subtitle={relativeDay(d.due_date)}
                    value={formatMoney(d.remaining)}
                    valueColor={owing ? theme.colors.expense : theme.colors.income}
                    badge={
                      days <= 3 ? (
                        <View style={s.badgeWrap}>
                          <Badge label={dueLabel(days)!} tone={dueTone(days)} />
                        </View>
                      ) : undefined
                    }
                    onPress={() => navigation.navigate('SettleDebt', { debtId: d.id })}
                  />
                </React.Fragment>
              );
            })}
          </Card>
        </FadeIn>
      )}

      {/* Bills due soon */}
      {billsDue.length > 0 && (
        <FadeIn delay={270}>
          <SectionHeader
            title="Bills due soon"
            action="All"
            onAction={() => navigation.navigate('Recurring')}
          />
          <Card flush>
            {billsDue.map((b, i) => {
              const days = daysUntil(b.next_due);
              return (
                <React.Fragment key={b.id}>
                  {i > 0 && <Divider inset={spacing.lg} />}
                  <Row
                    icon="refresh"
                    iconTone={dueTone(days)}
                    title={b.name}
                    subtitle={relativeDay(b.next_due)}
                    value={formatMoney(b.amount)}
                    valueColor={theme.colors.expense}
                    badge={
                      days <= 3 ? (
                        <View style={s.badgeWrap}>
                          <Badge label={dueLabel(days)!} tone={dueTone(days)} />
                        </View>
                      ) : undefined
                    }
                    onPress={() => navigation.navigate('PayRecurring', { id: b.id })}
                  />
                </React.Fragment>
              );
            })}
          </Card>
        </FadeIn>
      )}

      {/* Recent */}
      <FadeIn delay={300}>
        <SectionHeader
          title="Recent"
          action="See all"
          onAction={() => navigation.navigate('Tabs', { screen: 'Activity' })}
        />
        <Card flush>
          {recent.length === 0 ? (
            <Empty
              icon="inbox"
              title="Nothing recorded yet"
              body="Add your first expense and it will show up here."
              action="Add an expense"
              onAction={() => navigation.navigate('AddTransaction', { kind: 'expense' })}
            />
          ) : (
            recent.map((t, i) => (
              <React.Fragment key={t.id}>
                {i > 0 && <Divider inset={spacing.lg} />}
                <Row
                  icon={TX_ICON[t.kind]}
                  iconTone={TX_TONE[t.kind]}
                  title={t.note || t.category?.name || t.kind}
                  subtitle={`${formatDateShort(t.occurred_on)} · ${t.account?.name ?? '—'}`}
                  onPress={() => navigation.navigate('AddTransaction', { id: t.id })}
                  value={`${txSign(t.kind)}${formatMoney(t.amount)}`}
                  valueColor={
                    t.kind === 'income'
                      ? theme.colors.income
                      : t.kind === 'expense'
                        ? theme.colors.text
                        : theme.colors.muted
                  }
                />
              </React.Fragment>
            ))
          )}
        </Card>
      </FadeIn>
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  quickRow: { flexDirection: 'row', gap: spacing.md },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    backgroundColor: t.colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
  quickLabel: { ...type.smallMed, color: t.colors.text },

  monthRow: { flexDirection: 'row', alignItems: 'center' },
  monthStat: { flex: 1, gap: 5, alignItems: 'center' },
  monthLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  monthLabel: { ...type.tiny, color: t.colors.muted },
  monthValue: { ...type.h3, ...tabularNums },
  monthDivider: { width: StyleSheet.hairlineWidth, height: 34, backgroundColor: t.colors.border },

  weekBlock: { gap: spacing.md, paddingTop: spacing.sm },
  weekTitle: { ...type.tiny, color: t.colors.faint },

  accountStrip: { gap: spacing.md, paddingRight: spacing.lg },
  accountCard: {
    width: 148,
    gap: spacing.xs,
    padding: spacing.lg,
    backgroundColor: t.colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
  accountName: { ...type.small, color: t.colors.muted, marginTop: spacing.xs },
  accountBalance: { ...type.h3, color: t.colors.text, ...tabularNums },
  accountType: { ...type.tiny, color: t.colors.faint },

  badgeWrap: { marginTop: 4 },
}));
