import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import { getAccountBalances, getDebts, settleDebt } from '../lib/api';
import type { AccountBalance, DebtBalance } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  AppHeader,
  Avatar,
  Button,
  Card,
  Chip,
  ChipPicker,
  ErrorNote,
  Field,
  InfoNote,
  Loading,
  ProgressBar,
  Screen,
  Segmented,
} from '../components/ui';
import { AmountInput } from '../components/AmountInput';
import { DateField } from '../components/DateField';
import { spacing, tabularNums, type } from '../lib/theme';
import { formatMoney, isValidDate, parseMoney, toInput, today } from '../lib/money';
import { ACCOUNT_ICON } from '../lib/display';
import * as haptics from '../lib/haptics';
import type { RootStackParamList } from '../navigation';

/**
 * Records a repayment against a debt. Choosing an account also writes the
 * matching income/expense through the RPC so balances stay truthful; the
 * "Outside my accounts" option is for money that never passed through them.
 */
export default function SettleDebtScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'SettleDebt'>>();
  const { debtId } = route.params;
  const s = useStyles();
  const theme = useTheme();

  const [debt, setDebt] = useState<DebtBalance | null>(null);
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [source, setSource] = useState<'account' | 'outside'>('account');
  const [date, setDate] = useState(today());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!household) return;
    (async () => {
      try {
        const [all, accs] = await Promise.all([
          getDebts(household.id),
          getAccountBalances(household.id),
        ]);
        const found = all.find((d) => d.id === debtId) ?? null;
        setDebt(found);
        setAccounts(accs);
        setAccountId(accs[0]?.id ?? null);
        if (found) setAmount(toInput(found.remaining));
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [household, debtId]);

  async function submit() {
    setError(null);

    const minor = parseMoney(amount);
    if (minor === null) {
      haptics.failed();
      return setError('Enter an amount greater than zero.');
    }
    if (debt && minor > debt.remaining) {
      haptics.failed();
      return setError(`That is more than the ${formatMoney(debt.remaining)} outstanding.`);
    }
    if (!isValidDate(date)) {
      haptics.failed();
      return setError('Pick a valid date.');
    }
    if (source === 'account' && !accountId) {
      haptics.failed();
      return setError('Pick the account the money moves through.');
    }

    setBusy(true);
    try {
      await settleDebt(debtId, minor, source === 'account' ? accountId : null, date);
      haptics.succeeded();
      navigation.goBack();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading />;

  if (!debt) {
    return (
      <Screen header={<AppHeader title="Settle" onClose={() => navigation.goBack()} />}>
        <ErrorNote>That debt no longer exists.</ErrorNote>
        <Button title="Go back" variant="subtle" onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  const paying = debt.direction === 'i_owe';
  const accent = paying ? theme.colors.expense : theme.colors.income;
  const entered = parseMoney(amount) ?? 0;
  const clearsIt = entered >= debt.remaining;

  return (
    <Screen
      header={
        <AppHeader
          title={paying ? 'Record a payment' : 'Record a collection'}
          onClose={() => navigation.goBack()}
        />
      }
      footer={
        <Button
          title={clearsIt ? 'Settle in full' : 'Record part payment'}
          size="lg"
          icon="check"
          onPress={submit}
          loading={busy}
          full
        />
      }
    >
      <Card>
        <View style={s.head}>
          <Avatar icon="user" tone={paying ? 'expense' : 'income'} />
          <View style={s.headMain}>
            <Text style={s.name}>{debt.counterparty}</Text>
            <Text style={s.sub}>
              {formatMoney(debt.remaining)} outstanding of {formatMoney(debt.amount)}
            </Text>
          </View>
        </View>
        {debt.paid > 0 ? (
          <ProgressBar progress={debt.paid / debt.amount} color={accent} height={6} />
        ) : null}
      </Card>

      <AmountInput
        value={amount}
        onChange={setAmount}
        tone={paying ? 'expense' : 'income'}
      />

      <View style={s.quick}>
        <Chip label="Full amount" onPress={() => setAmount(toInput(debt.remaining))} />
        <Chip label="Half" onPress={() => setAmount(toInput(Math.round(debt.remaining / 2)))} />
      </View>

      <Card>
        <Field label="Date">
          <DateField value={date} onChange={setDate} />
        </Field>

        <Field label={paying ? 'Money leaves' : 'Money arrives in'}>
          <Segmented
            value={source}
            onChange={setSource}
            options={[
              { value: 'account', label: 'An account' },
              { value: 'outside', label: 'Outside my accounts' },
            ]}
          />
        </Field>

        {source === 'account' ? (
          <ChipPicker
            items={accounts}
            selectedId={accountId}
            onSelect={setAccountId}
            iconFor={(a) => ACCOUNT_ICON[a.type]}
            emptyText="No accounts yet — add one under More → Accounts."
          />
        ) : (
          <InfoNote>
            The debt is marked settled but no transaction is recorded, so your account balances
            stay exactly as they are.
          </InfoNote>
        )}
      </Card>

      <ErrorNote>{error}</ErrorNote>
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headMain: { flex: 1, gap: 3 },
  name: { ...type.h3, color: t.colors.text },
  sub: { ...type.small, color: t.colors.muted, ...tabularNums },
  quick: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
}));
