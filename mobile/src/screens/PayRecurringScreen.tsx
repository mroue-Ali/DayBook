import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import { getAccountBalances, getRecurringPayment, payRecurringPayment } from '../lib/api';
import type { AccountBalance, RecurringPayment } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles } from '../context/ThemeContext';
import {
  AppHeader,
  Avatar,
  Badge,
  Button,
  Card,
  ChipPicker,
  ErrorNote,
  Field,
  InfoNote,
  Loading,
  Screen,
} from '../components/ui';
import { AmountInput } from '../components/AmountInput';
import { DateField } from '../components/DateField';
import { spacing, tabularNums, type } from '../lib/theme';
import {
  daysUntil,
  formatDate,
  formatMoney,
  isValidDate,
  nextDue,
  parseMoney,
  relativeDay,
  toInput,
  today,
} from '../lib/money';
import { ACCOUNT_ICON, describeSchedule, dueLabel, dueTone } from '../lib/display';
import * as haptics from '../lib/haptics';
import type { RootStackParamList } from '../navigation';

/**
 * Marks one occurrence of a recurring payment as paid. The RPC records the
 * expense against the chosen account and moves the due date on a period, in
 * one step. "Skip" moves the date on without recording anything.
 */
export default function PayRecurringScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'PayRecurring'>>();
  const { id } = route.params;
  const s = useStyles();

  const [item, setItem] = useState<RecurringPayment | null>(null);
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [date, setDate] = useState(today());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'pay' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!household) return;
    (async () => {
      try {
        const [r, accs] = await Promise.all([
          getRecurringPayment(id),
          getAccountBalances(household.id),
        ]);
        setItem(r);
        setAccounts(accs);
        setAmount(toInput(r.amount));
        // The usual account if it is still around, else the first one.
        setAccountId(accs.some((a) => a.id === r.account_id) ? r.account_id : accs[0]?.id ?? null);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [household, id]);

  async function pay() {
    if (!item) return;
    setError(null);

    const minor = parseMoney(amount);
    if (minor === null) {
      haptics.failed();
      return setError('Enter an amount greater than zero.');
    }
    if (!isValidDate(date)) {
      haptics.failed();
      return setError('Pick a valid date.');
    }
    if (!accountId) {
      haptics.failed();
      return setError('Pick the account it was paid from, or skip this one.');
    }

    setBusy('pay');
    try {
      await payRecurringPayment(item.id, item.next_due, minor, accountId, date);
      haptics.succeeded();
      navigation.goBack();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not save.');
    } finally {
      setBusy(null);
    }
  }

  async function skip() {
    if (!item) return;
    setError(null);
    setBusy('skip');
    try {
      await payRecurringPayment(item.id, item.next_due, item.amount, null, today());
      haptics.succeeded();
      navigation.goBack();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not save.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <Loading />;

  if (!item) {
    return (
      <Screen header={<AppHeader title="Pay" onClose={() => navigation.goBack()} />}>
        <ErrorNote>{error ?? 'That recurring payment no longer exists.'}</ErrorNote>
        <Button title="Go back" variant="subtle" onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  const days = daysUntil(item.next_due);
  const following = formatDate(nextDue(item.frequency, item.anchor_date, item.next_due));

  return (
    <Screen
      header={<AppHeader title={`Pay ${item.name}`} onClose={() => navigation.goBack()} />}
      footer={
        <Button
          title="Mark as paid"
          size="lg"
          icon="check"
          onPress={pay}
          loading={busy === 'pay'}
          disabled={busy !== null}
          full
        />
      }
    >
      <Card>
        <View style={s.head}>
          <Avatar icon="refresh" tone={dueTone(days)} />
          <View style={s.headMain}>
            <Text style={s.name}>{item.name}</Text>
            <Text style={s.sub}>
              {describeSchedule(item)} · {formatMoney(item.amount)}
            </Text>
          </View>
        </View>
        <View style={s.due}>
          <Text style={s.dueText}>Due {relativeDay(item.next_due)}</Text>
          {days <= 7 ? <Badge label={dueLabel(days)!} tone={dueTone(days)} /> : null}
        </View>
      </Card>

      <AmountInput value={amount} onChange={setAmount} tone="expense" />

      <Card>
        <Field label="Paid on">
          <DateField value={date} onChange={setDate} />
        </Field>

        <Field label="Paid from">
          <ChipPicker
            items={accounts}
            selectedId={accountId}
            onSelect={setAccountId}
            iconFor={(a) => ACCOUNT_ICON[a.type]}
            emptyText="No accounts yet — add one under More → Accounts."
          />
        </Field>
      </Card>

      <InfoNote>{`Paying records the expense. Either way, the next one is due ${following}.`}</InfoNote>

      <ErrorNote>{error}</ErrorNote>

      <Button
        title="Skip this one, record nothing"
        variant="ghost"
        size="sm"
        onPress={skip}
        loading={busy === 'skip'}
        disabled={busy !== null}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headMain: { flex: 1, gap: 3 },
  name: { ...type.h3, color: t.colors.text },
  sub: { ...type.small, color: t.colors.muted, ...tabularNums },
  due: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  dueText: { ...type.small, color: t.colors.muted },
}));
