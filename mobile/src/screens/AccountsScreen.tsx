import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { archiveAccount, createAccount, getAccountBalances } from '../lib/api';
import type { AccountBalance, AccountType } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  AppHeader,
  Avatar,
  Button,
  Card,
  ConfirmSheet,
  Empty,
  ErrorNote,
  FadeIn,
  Field,
  InfoNote,
  Input,
  Loading,
  ProgressBar,
  Screen,
  Segmented,
  Sheet,
} from '../components/ui';
import { AmountField } from '../components/AmountInput';
import { spacing, tabularNums, type } from '../lib/theme';
import { formatMoney, parseMoney } from '../lib/money';
import { ACCOUNT_ICON, ACCOUNT_LABEL } from '../lib/display';
import * as haptics from '../lib/haptics';

const TYPES: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'card', label: 'Card' },
];

export default function AccountsScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const s = useStyles();
  const theme = useTheme();

  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [pendingArchive, setPendingArchive] = useState<AccountBalance | null>(null);

  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [opening, setOpening] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!household) return;
    try {
      setAccounts(await getAccountBalances(household.id));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [household]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const total = useMemo(() => accounts.reduce((sum, a) => sum + a.balance, 0), [accounts]);
  /** Only positive balances make sense as a share of the whole. */
  const positiveTotal = useMemo(
    () => accounts.reduce((sum, a) => sum + Math.max(0, a.balance), 0),
    [accounts]
  );

  async function submit() {
    setError(null);
    if (!name.trim()) {
      haptics.failed();
      return setError('Give the account a name.');
    }

    // An empty opening balance is a legitimate zero, not an error.
    const minor = opening.trim() ? parseMoney(opening) : 0;
    if (minor === null) {
      haptics.failed();
      return setError('Opening balance must be a positive number, or empty.');
    }

    setBusy(true);
    try {
      await createAccount(household!.id, name.trim(), accountType, minor);
      haptics.succeeded();
      setName('');
      setOpening('');
      setAccountType('cash');
      setAdding(false);
      load();
    } catch (e: any) {
      haptics.failed();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmArchive() {
    const account = pendingArchive;
    if (!account) return;
    setPendingArchive(null);
    try {
      await archiveAccount(account.id);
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
          title="Accounts"
          subtitle="Where your money actually sits"
          onBack={() => navigation.goBack()}
        />
      }
      footer={
        <Button title="Add an account" size="lg" icon="plus" onPress={() => setAdding(true)} full />
      }
    >
      <ErrorNote>{error}</ErrorNote>

      <FadeIn>
        <Card>
          <Text style={s.totalLabel}>TOTAL ACROSS ALL ACCOUNTS</Text>
          <Text style={[s.totalValue, total < 0 && { color: theme.colors.expense }]}>
            {formatMoney(total)}
          </Text>
          <Text style={s.totalSub}>
            {accounts.length} account{accounts.length === 1 ? '' : 's'}
          </Text>
        </Card>
      </FadeIn>

      {accounts.length === 0 ? (
        <Card>
          <Empty
            icon="wallet"
            title="No accounts yet"
            body="Add your cash, bank or wallet. Balances and reports build up from here."
            action="Add your first account"
            onAction={() => setAdding(true)}
          />
        </Card>
      ) : (
        accounts.map((a, i) => (
          <FadeIn key={a.id} delay={Math.min(i, 6) * 45}>
            <Card onLongPress={() => setPendingArchive(a)}>
              <View style={s.row}>
                <Avatar icon={ACCOUNT_ICON[a.type]} tone="accent" />
                <View style={s.rowMain}>
                  <Text style={s.name}>{a.name}</Text>
                  <Text style={s.sub}>
                    {ACCOUNT_LABEL[a.type]} · opened with {formatMoney(a.opening_balance)}
                  </Text>
                </View>
                <Text style={[s.balance, a.balance < 0 && { color: theme.colors.expense }]}>
                  {formatMoney(a.balance)}
                </Text>
              </View>

              {positiveTotal > 0 && a.balance > 0 ? (
                <View style={s.share}>
                  <ProgressBar progress={a.balance / positiveTotal} height={5} />
                  <Text style={s.shareText}>
                    {Math.round((a.balance / positiveTotal) * 100)}% of what you hold
                  </Text>
                </View>
              ) : null}
            </Card>
          </FadeIn>
        ))
      )}

      {accounts.length > 0 && <Text style={s.tip}>Long-press an account to hide it.</Text>}

      {/* Add account */}
      <Sheet visible={adding} onClose={() => setAdding(false)} title="New account">
        <Field label="Name">
          <Input
            value={name}
            onChangeText={setName}
            placeholder="Bank, Wallet, Cash…"
            autoCapitalize="words"
          />
        </Field>

        <Field label="Type">
          <Segmented value={accountType} onChange={setAccountType} options={TYPES} />
        </Field>

        <Field label="Opening balance" hint="What is in it right now. Leave empty for zero.">
          <AmountField value={opening} onChange={setOpening} />
        </Field>

        <Button title="Add account" size="lg" icon="check" onPress={submit} loading={busy} full />
        <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} />
      </Sheet>

      <ConfirmSheet
        visible={pendingArchive !== null}
        title={pendingArchive ? `Hide "${pendingArchive.name}"?` : 'Hide account'}
        body="It disappears from the app but its transactions stay, so past totals still add up."
        confirmLabel="Hide it"
        onConfirm={confirmArchive}
        onCancel={() => setPendingArchive(null)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  totalLabel: { ...type.overline, color: t.colors.faint },
  totalValue: { ...type.h1, fontSize: 34, color: t.colors.text, ...tabularNums },
  totalSub: { ...type.small, color: t.colors.muted },

  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowMain: { flex: 1, gap: 3 },
  name: { ...type.h3, color: t.colors.text },
  sub: { ...type.small, color: t.colors.muted },
  balance: { ...type.h3, color: t.colors.text, ...tabularNums },

  share: { gap: spacing.xs, marginTop: spacing.xs },
  shareText: { ...type.tiny, color: t.colors.faint },

  tip: { ...type.tiny, color: t.colors.faint, textAlign: 'center', marginTop: spacing.sm },
}));
