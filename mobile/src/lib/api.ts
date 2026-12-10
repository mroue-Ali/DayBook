import { supabase } from './supabase';
import { monthRange } from './money';
import type {
  Account,
  AccountBalance,
  Category,
  DebtBalance,
  DebtDirection,
  Frequency,
  Household,
  HouseholdMember,
  HouseholdSummary,
  RecurringPayment,
  Transaction,
  TransactionRow,
  TxKind,
} from './types';

/** Supabase returns { data, error }; every helper here throws on error instead. */
function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

// ---------------------------------------------------------------
// Household
// ---------------------------------------------------------------

/**
 * These RPCs return a single composite row. PostgREST hands that back as a bare
 * object, but has been known to wrap it in an array depending on version, so
 * accept either rather than relying on .single().
 */
function firstRow<T>(value: T | T[] | null): T {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row) throw new Error('The server returned no row.');
  return row;
}

export async function createHousehold(name: string, memberName: string): Promise<Household> {
  const data = unwrap(
    await supabase.rpc('create_household', {
      household_name: name,
      member_name: memberName,
    })
  );
  return firstRow<Household>(data as any);
}

export async function joinHousehold(code: string, memberName: string): Promise<Household> {
  const data = unwrap(
    await supabase.rpc('join_household', { code, member_name: memberName })
  );
  return firstRow<Household>(data as any);
}

export async function getMembers(householdId: string): Promise<HouseholdMember[]> {
  return unwrap(
    await supabase.from('household_members').select('*').eq('household_id', householdId)
  );
}

export async function getSummary(householdId: string): Promise<HouseholdSummary> {
  return unwrap(
    await supabase
      .from('household_summary')
      .select('*')
      .eq('household_id', householdId)
      .single()
  );
}

// ---------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------

export async function getAccountBalances(householdId: string): Promise<AccountBalance[]> {
  return unwrap(
    await supabase
      .from('account_balances')
      .select('*')
      .eq('household_id', householdId)
      .eq('archived', false)
      .order('name')
  );
}

export async function createAccount(
  householdId: string,
  name: string,
  type: Account['type'],
  openingBalance: number
): Promise<Account> {
  return unwrap(
    await supabase
      .from('accounts')
      .insert({
        household_id: householdId,
        name,
        type,
        opening_balance: openingBalance,
      })
      .select()
      .single()
  );
}

export async function archiveAccount(id: string): Promise<void> {
  const { error } = await supabase.from('accounts').update({ archived: true }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------
// Categories
// ---------------------------------------------------------------

export async function getCategories(householdId: string): Promise<Category[]> {
  return unwrap(
    await supabase
      .from('categories')
      .select('*')
      .eq('household_id', householdId)
      .eq('archived', false)
      .order('name')
  );
}

/**
 * Adds a category. Re-adding one that was hidden brings the old one back,
 * since its name still holds the (household, name, kind) unique slot.
 */
export async function createCategory(
  householdId: string,
  name: string,
  kind: Category['kind']
): Promise<Category> {
  const existing = unwrap<Category | null>(
    await supabase
      .from('categories')
      .select('*')
      .eq('household_id', householdId)
      .eq('kind', kind)
      .eq('name', name)
      .maybeSingle()
  );

  if (existing && !existing.archived) {
    throw new Error(`You already have a category called "${name}".`);
  }
  if (existing) {
    return unwrap(
      await supabase
        .from('categories')
        .update({ archived: false })
        .eq('id', existing.id)
        .select()
        .single()
    );
  }

  return unwrap(
    await supabase
      .from('categories')
      .insert({ household_id: householdId, name, kind })
      .select()
      .single()
  );
}

export async function renameCategory(id: string, name: string): Promise<void> {
  const { error } = await supabase.from('categories').update({ name }).eq('id', id);
  // 23505 = unique_violation; a hidden category can be the one holding the name.
  if (error?.code === '23505') throw new Error(`There is already a category called "${name}".`);
  if (error) throw new Error(error.message);
}

/** Hidden, not deleted, so past transactions keep their category. */
export async function archiveCategory(id: string): Promise<void> {
  const { error } = await supabase.from('categories').update({ archived: true }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------

export async function getTransactions(
  householdId: string,
  limit = 100
): Promise<TransactionRow[]> {
  return unwrap(
    await supabase
      .from('transactions')
      .select('*, account:accounts!transactions_account_id_fkey(name), category:categories(name)')
      .eq('household_id', householdId)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit)
  );
}

/**
 * Every transaction in a half-open date range, oldest last. Used by the home
 * screen's month totals and daily chart, where a plain `limit` could silently
 * cut the period short.
 */
export async function getTransactionsBetween(
  householdId: string,
  start: string,
  end: string
): Promise<TransactionRow[]> {
  return unwrap(
    await supabase
      .from('transactions')
      .select('*, account:accounts!transactions_account_id_fkey(name), category:categories(name)')
      .eq('household_id', householdId)
      .gte('occurred_on', start)
      .lt('occurred_on', end)
      .order('occurred_on', { ascending: false })
  );
}

export async function getTransaction(id: string): Promise<Transaction> {
  return unwrap(await supabase.from('transactions').select('*').eq('id', id).single());
}

export type TransactionInput = {
  accountId: string;
  categoryId: string | null;
  kind: TxKind;
  amount: number;
  occurredOn: string;
  note: string | null;
  transferAccountId: string | null;
};

/** Transfers carry a destination and no category; everything else the reverse. */
function transactionColumns(input: TransactionInput) {
  return {
    account_id: input.accountId,
    category_id: input.kind === 'transfer' ? null : input.categoryId,
    kind: input.kind,
    amount: input.amount,
    occurred_on: input.occurredOn,
    note: input.note,
    transfer_account_id: input.kind === 'transfer' ? input.transferAccountId : null,
  };
}

export async function createTransaction(
  input: TransactionInput & { householdId: string }
): Promise<void> {
  const { error } = await supabase
    .from('transactions')
    .insert({ household_id: input.householdId, ...transactionColumns(input) });
  if (error) throw new Error(error.message);
}

export async function updateTransaction(id: string, input: TransactionInput): Promise<void> {
  const { error } = await supabase
    .from('transactions')
    .update(transactionColumns(input))
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteTransaction(id: string): Promise<void> {
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------
// Debts
// ---------------------------------------------------------------

export async function getDebts(
  householdId: string,
  opts: { settled?: boolean } = {}
): Promise<DebtBalance[]> {
  let q = supabase
    .from('debt_balances')
    .select('*')
    .eq('household_id', householdId)
    .order('due_date', { ascending: true, nullsFirst: false });

  q = opts.settled ? q.not('settled_at', 'is', null) : q.is('settled_at', null);

  return unwrap(await q);
}

export async function createDebt(input: {
  householdId: string;
  direction: DebtDirection;
  counterparty: string;
  amount: number;
  dueDate: string | null;
  note: string | null;
}): Promise<void> {
  const { error } = await supabase.from('debts').insert({
    household_id: input.householdId,
    direction: input.direction,
    counterparty: input.counterparty,
    amount: input.amount,
    due_date: input.dueDate,
    note: input.note,
  });
  if (error) throw new Error(error.message);
}

/**
 * Records a repayment. Passing an accountId also writes the matching
 * income/expense transaction, so the account balance stays truthful.
 */
export async function settleDebt(
  debtId: string,
  amount: number,
  accountId: string | null,
  paidOn: string
): Promise<void> {
  const { error } = await supabase.rpc('settle_debt', {
    p_debt_id: debtId,
    p_amount: amount,
    p_account_id: accountId,
    p_paid_on: paidOn,
  });
  if (error) throw new Error(error.message);
}

export async function deleteDebt(id: string): Promise<void> {
  const { error } = await supabase.from('debts').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------
// Recurring payments
// ---------------------------------------------------------------

export async function getRecurringPayments(householdId: string): Promise<RecurringPayment[]> {
  return unwrap(
    await supabase
      .from('recurring_payments')
      .select('*')
      .eq('household_id', householdId)
      .order('next_due')
      .order('name')
  );
}

export async function getRecurringPayment(id: string): Promise<RecurringPayment> {
  return unwrap(await supabase.from('recurring_payments').select('*').eq('id', id).single());
}

export type RecurringInput = {
  name: string;
  amount: number;
  frequency: Frequency;
  nextDue: string;
  accountId: string | null;
  categoryId: string | null;
  note: string | null;
};

export async function createRecurringPayment(
  householdId: string,
  input: RecurringInput
): Promise<void> {
  const { error } = await supabase.from('recurring_payments').insert({
    household_id: householdId,
    name: input.name,
    amount: input.amount,
    frequency: input.frequency,
    next_due: input.nextDue,
    anchor_date: input.nextDue,
    account_id: input.accountId,
    category_id: input.categoryId,
    note: input.note,
  });
  if (error) throw new Error(error.message);
}

export async function updateRecurringPayment(
  existing: RecurringPayment,
  input: RecurringInput
): Promise<void> {
  // A new due date or frequency restarts the schedule from that date.
  // Otherwise the anchor stays, so a bill on the 31st keeps returning to it.
  const reanchor = input.nextDue !== existing.next_due || input.frequency !== existing.frequency;

  const { error } = await supabase
    .from('recurring_payments')
    .update({
      name: input.name,
      amount: input.amount,
      frequency: input.frequency,
      next_due: input.nextDue,
      anchor_date: reanchor ? input.nextDue : existing.anchor_date,
      account_id: input.accountId,
      category_id: input.categoryId,
      note: input.note,
    })
    .eq('id', existing.id);
  if (error) throw new Error(error.message);
}

export async function deleteRecurringPayment(id: string): Promise<void> {
  const { error } = await supabase.from('recurring_payments').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Pays the occurrence due on `due` and rolls the schedule on one period.
 * Passing an accountId also records the expense; null just skips this one.
 */
export async function payRecurringPayment(
  id: string,
  due: string,
  amount: number,
  accountId: string | null,
  paidOn: string
): Promise<void> {
  const { error } = await supabase.rpc('pay_recurring', {
    p_recurring_id: id,
    p_due: due,
    p_amount: amount,
    p_account_id: accountId,
    p_paid_on: paidOn,
  });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------
// Reports
// ---------------------------------------------------------------

export type CategoryTotal = { name: string; total: number };

/** Expense totals per category for a month, e.g. "2026-07". */
export async function getMonthlySpendByCategory(
  householdId: string,
  month: string
): Promise<CategoryTotal[]> {
  const { start, end } = monthRange(month);

  // PostgREST returns a single object for a to-one join, but the inferred
  // type widens it to an array — hence the double cast.
  const rows = unwrap(
    await supabase
      .from('transactions')
      .select('amount, category:categories(name)')
      .eq('household_id', householdId)
      .eq('kind', 'expense')
      .gte('occurred_on', start)
      .lt('occurred_on', end)
  ) as unknown as { amount: number; category: { name: string } | null }[];

  const totals = new Map<string, number>();
  for (const r of rows) {
    const name = r.category?.name ?? 'Uncategorised';
    totals.set(name, (totals.get(name) ?? 0) + r.amount);
  }

  return [...totals.entries()]
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);
}
