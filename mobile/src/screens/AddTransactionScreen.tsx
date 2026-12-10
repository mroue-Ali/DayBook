import React, { useEffect, useMemo, useState } from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import {
  createTransaction,
  deleteTransaction,
  getAccountBalances,
  getCategories,
  getTransaction,
  updateTransaction,
} from '../lib/api';
import type { AccountBalance, Category, TxKind } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import {
  AppHeader,
  Button,
  Card,
  ChipPicker,
  ConfirmSheet,
  ErrorNote,
  Field,
  IconButton,
  Input,
  Loading,
  Screen,
  Segmented,
} from '../components/ui';
import { AmountInput } from '../components/AmountInput';
import { CategorySheet } from '../components/CategorySheet';
import { DateField } from '../components/DateField';
import { formatMoney, isValidDate, parseMoney, toInput, today } from '../lib/money';
import { ACCOUNT_ICON } from '../lib/display';
import * as haptics from '../lib/haptics';
import type { RootStackParamList } from '../navigation';

const TITLES: Record<TxKind, string> = {
  expense: 'New expense',
  income: 'New income',
  transfer: 'New transfer',
};

const EDIT_TITLES: Record<TxKind, string> = {
  expense: 'Edit expense',
  income: 'Edit income',
  transfer: 'Edit transfer',
};

/** Adds a transaction, or edits one when the route carries its `id`. */
export default function AddTransactionScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'AddTransaction'>>();
  const editId = route.params?.id ?? null;

  const [kind, setKind] = useState<TxKind>(route.params?.kind ?? 'expense');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');

  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!household) return;
    (async () => {
      try {
        const [a, c, tx] = await Promise.all([
          getAccountBalances(household.id),
          getCategories(household.id),
          editId ? getTransaction(editId) : Promise.resolve(null),
        ]);
        setAccounts(a);
        setCategories(c);

        if (tx) {
          setKind(tx.kind);
          setAmount(toInput(tx.amount));
          setAccountId(tx.account_id);
          setToAccountId(tx.transfer_account_id);
          setCategoryId(tx.category_id);
          setDate(tx.occurred_on);
          setNote(tx.note ?? '');
        } else {
          setAccountId((prev) => prev ?? a[0]?.id ?? null);
        }
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [household, editId]);

  const categoryKind = kind === 'income' ? 'income' : 'expense';
  const visibleCategories = useMemo(
    () => categories.filter((c) => c.kind === categoryKind),
    [categories, categoryKind]
  );

  // Categories are per-kind, so a switch of kind drops the pick.
  function changeKind(next: TxKind) {
    setKind(next);
    setCategoryId(null);
  }

  const otherAccounts = accounts.filter((a) => a.id !== accountId);

  async function submit() {
    setError(null);

    const minor = parseMoney(amount);
    if (minor === null) {
      haptics.failed();
      return setError('Enter an amount greater than zero.');
    }
    if (!accountId) {
      haptics.failed();
      return setError('Pick an account.');
    }
    if (!isValidDate(date)) {
      haptics.failed();
      return setError('Pick a valid date.');
    }
    if (kind === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      haptics.failed();
      return setError('Pick the account to transfer to.');
    }

    const input = {
      accountId,
      categoryId,
      kind,
      amount: minor,
      occurredOn: date,
      note: note.trim() || null,
      transferAccountId: toAccountId,
    };

    setBusy(true);
    try {
      if (editId) await updateTransaction(editId, input);
      else await createTransaction({ householdId: household!.id, ...input });
      haptics.succeeded();
      navigation.goBack();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editId) return;
    setConfirmingDelete(false);
    try {
      await deleteTransaction(editId);
      haptics.succeeded();
      navigation.goBack();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not delete.');
    }
  }

  if (loading) return <Loading />;

  return (
    <Screen
      header={
        <AppHeader
          title={editId ? EDIT_TITLES[kind] : TITLES[kind]}
          onClose={() => navigation.goBack()}
          right={
            editId ? (
              <IconButton
                name="trash"
                tone="danger"
                label="Delete transaction"
                onPress={() => setConfirmingDelete(true)}
              />
            ) : undefined
          }
        />
      }
      footer={
        <Button
          title={editId ? 'Save changes' : kind === 'transfer' ? 'Move the money' : 'Save'}
          size="lg"
          icon="check"
          onPress={submit}
          loading={busy}
          full
        />
      }
    >
      <Segmented
        value={kind}
        onChange={changeKind}
        options={[
          { value: 'expense', label: 'Expense', tone: 'expense' },
          { value: 'income', label: 'Income', tone: 'income' },
          { value: 'transfer', label: 'Transfer' },
        ]}
      />

      <AmountInput
        value={amount}
        onChange={setAmount}
        tone={kind === 'income' ? 'income' : kind === 'expense' ? 'expense' : undefined}
      />

      <Card>
        <Field label={kind === 'transfer' ? 'From' : 'Account'}>
          <ChipPicker
            items={accounts}
            selectedId={accountId}
            onSelect={setAccountId}
            iconFor={(a) => ACCOUNT_ICON[a.type]}
            emptyText="Add an account first, under More → Accounts."
          />
        </Field>

        {kind === 'transfer' ? (
          <Field label="To">
            <ChipPicker
              items={otherAccounts}
              selectedId={toAccountId}
              onSelect={setToAccountId}
              iconFor={(a) => ACCOUNT_ICON[a.type]}
              emptyText="You need a second account to transfer between."
            />
          </Field>
        ) : (
          <Field label="Category" hint="Optional — but it is what makes the monthly report useful.">
            <ChipPicker
              items={visibleCategories}
              selectedId={categoryId}
              onSelect={(id) => setCategoryId(id === categoryId ? null : id)}
              onAdd={() => setAddingCategory(true)}
            />
          </Field>
        )}

        <Field label="Date">
          <DateField value={date} onChange={setDate} />
        </Field>

        <Field label="Note">
          <Input
            value={note}
            onChangeText={setNote}
            placeholder={kind === 'transfer' ? 'What is this move for?' : 'What was it for?'}
            multiline
          />
        </Field>
      </Card>

      <ErrorNote>{error}</ErrorNote>

      <CategorySheet
        visible={addingCategory}
        householdId={household!.id}
        kind={categoryKind}
        onClose={() => setAddingCategory(false)}
        onSaved={(category) => {
          setCategories((prev) =>
            prev.some((c) => c.id === category.id)
              ? prev
              : [...prev, category].sort((a, b) => a.name.localeCompare(b.name))
          );
          setCategoryId(category.id);
          setAddingCategory(false);
        }}
      />

      <ConfirmSheet
        visible={confirmingDelete}
        title="Delete this transaction?"
        body={`${note.trim() || 'This entry'} · ${formatMoney(parseMoney(amount) ?? 0)}. This cannot be undone.`}
        onConfirm={remove}
        onCancel={() => setConfirmingDelete(false)}
      />
    </Screen>
  );
}
