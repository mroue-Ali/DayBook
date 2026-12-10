import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { deleteRecurringPayment, getRecurringPayments } from '../lib/api';
import type { RecurringPayment } from '../lib/types';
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
  Loading,
  Screen,
} from '../components/ui';
import { spacing, tabularNums, type } from '../lib/theme';
import { daysUntil, formatMoney, relativeDay } from '../lib/money';
import { describeSchedule, dueLabel, dueTone, monthlyCost } from '../lib/display';
import type { RootStackParamList } from '../navigation';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** How far ahead a bill counts as "coming up". */
const SOON_DAYS = 7;

export default function RecurringScreen() {
  const { household } = useAuth();
  const navigation = useNavigation<Nav>();
  const s = useStyles();
  const theme = useTheme();

  const [items, setItems] = useState<RecurringPayment[]>([]);
  const [pendingDelete, setPendingDelete] = useState<RecurringPayment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!household) return;
    setError(null);
    try {
      setItems(await getRecurringPayments(household.id));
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

  const totals = useMemo(() => {
    const perMonth = items.reduce((sum, r) => sum + monthlyCost(r), 0);
    const soon = items.filter((r) => daysUntil(r.next_due) <= SOON_DAYS);
    return {
      perMonth,
      soonCount: soon.length,
      soonAmount: soon.reduce((sum, r) => sum + r.amount, 0),
      overdue: items.filter((r) => daysUntil(r.next_due) < 0).length,
    };
  }, [items]);

  async function confirmDelete() {
    const item = pendingDelete;
    if (!item) return;
    setPendingDelete(null);
    try {
      await deleteRecurringPayment(item.id);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (loading) return <Loading />;

  return (
    <Screen
      header={
        <AppHeader
          title="Recurring payments"
          subtitle="Bills and subscriptions"
          onBack={() => navigation.goBack()}
        />
      }
      footer={
        <Button
          title="Add a recurring payment"
          size="lg"
          icon="plus"
          onPress={() => navigation.navigate('AddRecurring', {})}
          full
        />
      }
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
      <ErrorNote>{error}</ErrorNote>

      <FadeIn>
        <Card>
          <Text style={s.totalLabel}>ABOUT THIS MUCH A MONTH</Text>
          <Text style={s.totalValue}>{formatMoney(totals.perMonth)}</Text>
          <View style={s.totalMeta}>
            <Text style={s.totalMetaText}>
              {items.length} recurring
              {totals.soonCount > 0
                ? ` · ${formatMoney(totals.soonAmount)} due in the next ${SOON_DAYS} days`
                : ' · nothing due this week'}
            </Text>
            {totals.overdue > 0 ? <Badge label={`${totals.overdue} overdue`} tone="expense" /> : null}
          </View>
        </Card>
      </FadeIn>

      {items.length === 0 ? (
        <Card>
          <Empty
            icon="refresh"
            title="No recurring payments yet"
            body="Add what comes round every month or year — phone, VPS, subscriptions, a domain renewal — and you will see it coming before it is due."
            action="Add the first one"
            onAction={() => navigation.navigate('AddRecurring', {})}
          />
        </Card>
      ) : (
        items.map((r, i) => {
          const days = daysUntil(r.next_due);
          const urgent = days <= SOON_DAYS;
          return (
            <FadeIn key={r.id} delay={Math.min(i, 6) * 45}>
              <Card
                onPress={() => navigation.navigate('AddRecurring', { id: r.id })}
                onLongPress={() => setPendingDelete(r)}
              >
                <View style={s.head}>
                  <Avatar icon="refresh" tone={urgent ? dueTone(days) : 'accent'} />
                  <View style={s.headMain}>
                    <Text style={s.name} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text style={s.sub} numberOfLines={1}>
                      {describeSchedule(r)}
                    </Text>
                  </View>
                  <View style={s.headRight}>
                    <Text style={s.amount}>{formatMoney(r.amount)}</Text>
                    {r.frequency !== 'monthly' ? (
                      <Text style={s.amountSub}>≈ {formatMoney(monthlyCost(r))}/mo</Text>
                    ) : null}
                  </View>
                </View>

                <View style={s.actions}>
                  <View style={s.due}>
                    <Text style={s.dueText}>Next: {relativeDay(r.next_due)}</Text>
                    {urgent ? <Badge label={dueLabel(days)!} tone={dueTone(days)} /> : null}
                  </View>
                  <Button
                    title="Pay"
                    variant="secondary"
                    size="sm"
                    icon="check"
                    onPress={() => navigation.navigate('PayRecurring', { id: r.id })}
                  />
                </View>
              </Card>
            </FadeIn>
          );
        })
      )}

      {items.length > 0 && (
        <Text style={s.tip}>Tap a payment to edit it, long-press to delete it.</Text>
      )}

      <ConfirmSheet
        visible={pendingDelete !== null}
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : 'Delete recurring payment'}
        body="It stops showing up as due. Payments already recorded stay in your activity."
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  totalLabel: { ...type.overline, color: t.colors.faint },
  totalValue: { ...type.h1, fontSize: 34, color: t.colors.text, ...tabularNums },
  totalMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  totalMetaText: { ...type.small, color: t.colors.muted, flex: 1 },

  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headMain: { flex: 1, gap: 3 },
  name: { ...type.h3, color: t.colors.text },
  sub: { ...type.small, color: t.colors.muted },
  headRight: { alignItems: 'flex-end', gap: 2 },
  amount: { ...type.h3, color: t.colors.text, ...tabularNums },
  amountSub: { ...type.tiny, color: t.colors.faint, ...tabularNums },

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  due: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, flexWrap: 'wrap' },
  dueText: { ...type.small, color: t.colors.muted },

  tip: { ...type.tiny, color: t.colors.faint, textAlign: 'center', marginTop: spacing.sm },
}));
