import React, { useState } from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import { createDebt } from '../lib/api';
import type { DebtDirection } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import {
  AppHeader,
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  Screen,
  Segmented,
} from '../components/ui';
import { AmountInput } from '../components/AmountInput';
import { DateField } from '../components/DateField';
import { isValidDate, parseMoney } from '../lib/money';
import * as haptics from '../lib/haptics';
import type { RootStackParamList } from '../navigation';

export default function AddDebtScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'AddDebt'>>();

  const [direction, setDirection] = useState<DebtDirection>(route.params?.direction ?? 'i_owe');
  const [counterparty, setCounterparty] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const owing = direction === 'i_owe';

  async function submit() {
    setError(null);

    const minor = parseMoney(amount);
    if (!counterparty.trim()) {
      haptics.failed();
      return setError('Who is this with?');
    }
    if (minor === null) {
      haptics.failed();
      return setError('Enter an amount greater than zero.');
    }
    if (dueDate && !isValidDate(dueDate)) {
      haptics.failed();
      return setError('That due date is not valid.');
    }

    setBusy(true);
    try {
      await createDebt({
        householdId: household!.id,
        direction,
        counterparty: counterparty.trim(),
        amount: minor,
        dueDate: dueDate || null,
        note: note.trim() || null,
      });
      haptics.succeeded();
      navigation.goBack();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<AppHeader title="New debt" onClose={() => navigation.goBack()} />}
      footer={<Button title="Save" size="lg" icon="check" onPress={submit} loading={busy} full />}
    >
      <Segmented
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'i_owe', label: 'I owe', tone: 'expense' },
          { value: 'owed_to_me', label: 'Owed to me', tone: 'income' },
        ]}
      />

      <AmountInput value={amount} onChange={setAmount} tone={owing ? 'expense' : 'income'} />

      <Card>
        <Field label={owing ? 'I owe this to' : 'This is owed to me by'}>
          <Input
            icon="user"
            value={counterparty}
            onChangeText={setCounterparty}
            placeholder="Person or shop"
            autoCapitalize="words"
          />
        </Field>

        <Field label="Due date" hint="Leave it out if there is no deadline.">
          <DateField value={dueDate} onChange={setDueDate} clearable shortcuts="future" />
        </Field>

        <Field label="Note">
          <Input value={note} onChangeText={setNote} placeholder="What is this for?" multiline />
        </Field>
      </Card>

      <ErrorNote>{error}</ErrorNote>
    </Screen>
  );
}
