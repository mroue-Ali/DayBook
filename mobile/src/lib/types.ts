export type AccountType = 'cash' | 'bank' | 'wallet' | 'card' | 'other';
export type TxKind = 'income' | 'expense' | 'transfer';
export type CategoryKind = 'income' | 'expense';
export type DebtDirection = 'i_owe' | 'owed_to_me';
export type Frequency = 'weekly' | 'monthly' | 'yearly';

export type Household = {
  id: string;
  name: string;
  invite_code: string;
  created_at: string;
};

export type HouseholdMember = {
  household_id: string;
  user_id: string;
  display_name: string | null;
  joined_at: string;
};

export type Account = {
  id: string;
  household_id: string;
  name: string;
  type: AccountType;
  opening_balance: number;
  archived: boolean;
  created_at: string;
};

/** From the account_balances view. */
export type AccountBalance = {
  id: string;
  household_id: string;
  name: string;
  type: AccountType;
  archived: boolean;
  opening_balance: number;
  balance: number;
};

export type Category = {
  id: string;
  household_id: string;
  name: string;
  kind: CategoryKind;
  icon: string | null;
  archived: boolean;
};

export type Transaction = {
  id: string;
  household_id: string;
  account_id: string;
  category_id: string | null;
  kind: TxKind;
  amount: number;
  occurred_on: string;
  note: string | null;
  transfer_account_id: string | null;
  created_by: string;
  created_at: string;
};

/** A transaction with its joined account/category names. */
export type TransactionRow = Transaction & {
  account: { name: string } | null;
  category: { name: string } | null;
};

export type Debt = {
  id: string;
  household_id: string;
  direction: DebtDirection;
  counterparty: string;
  amount: number;
  due_date: string | null;
  note: string | null;
  settled_at: string | null;
  created_by: string;
  created_at: string;
};

/** From the debt_balances view. */
export type DebtBalance = Debt & {
  paid: number;
  remaining: number;
};

export type RecurringPayment = {
  id: string;
  household_id: string;
  name: string;
  amount: number;
  frequency: Frequency;
  next_due: string;
  /** The date the schedule hangs off, so the 31st survives February. */
  anchor_date: string;
  account_id: string | null;
  category_id: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
};

export type HouseholdSummary = {
  household_id: string;
  net_cash: number;
  total_i_owe: number;
  total_owed_to_me: number;
};
