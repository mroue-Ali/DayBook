import React, { useEffect, useMemo, useState } from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import {
  createRecurringPayment,
  deleteRecurringPayment,
  getAccountBalances,
  getCategories,
  getRecurringPayment,
  updateRecurringPayment,
} from '../lib/api';
import type { AccountBalance, Category, Frequency, RecurringPayment } from '../lib/types';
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
import { AmountField } from '../components/AmountInput';
import { CategorySheet } from '../components/CategorySheet';
import { DateField } from '../components/DateField';
import { isValidDate, parseMoney, toInput } from '../lib/money';
import { ACCOUNT_ICON, describeSchedule } from '../lib/display';
import * as haptics from '../lib/haptics';
import type { RootStackParamList } from '../navigation';

const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

/** Adds a recurring payment, or edits one when the route carries its `id`. */
export default function AddRecurringScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'AddRecurring'>>();
  const editId = route.params?.id ?? null;

  const [existing, setExisting] = useState<RecurringPayment | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [nextDue, setNextDue] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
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
        const [a, c, r] = await Promise.all([
          getAccountBalances(household.id),
          getCategories(household.id),
          editId ? getRecurringPayment(editId) : Promise.resolve(null),
        ]);
        setAccounts(a);
        setCategories(c);

        if (r) {
          setExisting(r);
          setName(r.name);
          setAmount(toInput(r.amount));
          setFrequency(r.frequency);
          setNextDue(r.next_due);
          setAccountId(r.account_id);
          setCategoryId(r.category_id);
          setNote(r.note ?? '');
        } else {
          setAccountId(a[0]?.id ?? null);
        }
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [household, editId]);

  // Matches updateRecurringPayment: the old anchor survives only if neither changed.
  const anchor =
    existing && nextDue === existing.next_due && frequency === existing.frequency
      ? existing.anchor_date
      : nextDue;

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === 'expense'),
    [categories]
  );

  async function submit() {
    setError(null);

    const minor = parseMoney(amount);
    if (!name.trim()) {
      haptics.failed();
      return setError('What is this payment for?');
    }
    if (minor === null) {
      haptics.failed();
      return setError('Enter an amount greater than zero.');
    }
    if (!isValidDate(nextDue)) {
      haptics.failed();
      return setError('When is the next one due?');
    }

    const input = {
      name: name.trim(),
      amount: minor,
      frequency,
      nextDue,
      accountId,
      categoryId,
      note: note.trim() || null,
    };

    setBusy(true);
    try {
      if (existing) await updateRecurringPayment(existing, input);
      else await createRecurringPayment(household!.id, input);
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
      await deleteRecurringPayment(editId);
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
          title={editId ? 'Edit recurring payment' : 'New recurring payment'}
          onClose={() => navigation.goBack()}
          right={
            editId ? (
              <IconButton
                name="trash"
                tone="danger"
                label="Delete recurring payment"
                onPress={() => setConfirmingDelete(true)}
              />
            ) : undefined
          }
        />
      }
      footer={
        <Button
          title={editId ? 'Save changes' : 'Save'}
          size="lg"
          icon="check"
          onPress={submit}
          loading={busy}
          full
        />
      }
    >
      <Card>
        <Field label="What is it">
          <Input
            icon="refresh"
            value={name}
            onChangeText={setName}
            placeholder="4G, VPS, Claude, domain…"
            autoCapitalize="sentences"
          />
        </Field>

        <Field label="Amount" hint="If it varies, put the usual amount. You can change it when you pay.">
          <AmountField value={amount} onChange={setAmount} />
        </Field>

        <Field label="Repeats">
          <Segmented value={frequency} onChange={setFrequency} options={FREQUENCIES} />
        </Field>

        <Field
          label="Next due"
          hint={
            nextDue
              ? `${describeSchedule({ frequency, anchor_date: anchor })}.`
              : 'The schedule repeats from this date.'
          }
        >
          <DateField value={nextDue} onChange={setNextDue} shortcuts="future" />
        </Field>
      </Card>

      <Card>
        <Field label="Usually paid from" hint="Picked for you when you mark it paid. Tap again to clear.">
          <ChipPicker
            items={accounts}
            selectedId={accountId}
            onSelect={(id) => setAccountId(id === accountId ? null : id)}
            iconFor={(a) => ACCOUNT_ICON[a.type]}
            emptyText="No accounts yet — add one under More → Accounts."
          />
        </Field>

        <Field label="Category" hint="Used for the expense recorded each time you pay it.">
          <ChipPicker
            items={expenseCategories}
            selectedId={categoryId}
            onSelect={(id) => setCategoryId(id === categoryId ? null : id)}
            onAdd={() => setAddingCategory(true)}
          />
        </Field>

        <Field label="Note">
          <Input value={note} onChangeText={setNote} placeholder="Plan, login email, anything" multiline />
        </Field>
      </Card>

      <ErrorNote>{error}</ErrorNote>

      <CategorySheet
        visible={addingCategory}
        householdId={household!.id}
        kind="expense"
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
        title={`Delete "${name.trim() || 'this payment'}"?`}
        body="It stops showing up as due. Payments already recorded stay in your activity."
        onConfirm={remove}
        onCancel={() => setConfirmingDelete(false)}
      />
    </Screen>
  );
}
