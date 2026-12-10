// Shared mappings from domain values to the icons, tones and wording the UI
// uses for them, so an expense looks the same everywhere it appears.

import type { IconName } from '../components/Icon';
import type { Tone } from '../components/ui';
import type { AccountType, DebtDirection, Frequency, RecurringPayment, TxKind } from './types';

export const ACCOUNT_ICON: Record<AccountType, IconName> = {
  cash: 'cash',
  bank: 'bank',
  wallet: 'wallet',
  card: 'card',
  other: 'briefcase',
};

export const ACCOUNT_LABEL: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  wallet: 'Wallet',
  card: 'Card',
  other: 'Other',
};

export const TX_ICON: Record<TxKind, IconName> = {
  income: 'arrowDownLeft',
  expense: 'arrowUpRight',
  transfer: 'swap',
};

export const TX_TONE: Record<TxKind, Tone> = {
  income: 'income',
  expense: 'expense',
  transfer: 'info',
};

/** Sign prefix for a transaction amount: money in, money out, or moved. */
export function txSign(kind: TxKind): string {
  return kind === 'income' ? '+' : kind === 'expense' ? '−' : '';
}

export const DEBT_LABEL: Record<DebtDirection, string> = {
  i_owe: 'Due to pay',
  owed_to_me: 'Due to get',
};

/** How urgent a due date is, for badge colouring. */
export function dueTone(days: number | null): Tone {
  if (days === null) return 'neutral';
  if (days < 0) return 'expense';
  if (days <= 3) return 'warn';
  return 'neutral';
}

export function dueLabel(days: number | null): string | null {
  if (days === null) return null;
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `In ${days} days`;
}

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

/** 1 -> "1st", 22 -> "22nd", 13 -> "13th" */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return n + (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
}

/** "Monthly · on the 15th", "Yearly · 15 Jun", "Weekly · Mondays" */
export function describeSchedule(r: Pick<RecurringPayment, 'frequency' | 'anchor_date'>): string {
  const anchor = new Date(r.anchor_date + 'T00:00:00');
  switch (r.frequency) {
    case 'weekly':
      return `Weekly · ${anchor.toLocaleDateString(undefined, { weekday: 'long' })}s`;
    case 'monthly':
      return `Monthly · on the ${ordinal(anchor.getDate())}`;
    case 'yearly':
      return `Yearly · ${anchor.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  }
}

/** What a recurring payment costs per month on average, in minor units. */
export function monthlyCost(r: Pick<RecurringPayment, 'frequency' | 'amount'>): number {
  if (r.frequency === 'weekly') return Math.round((r.amount * 52) / 12);
  if (r.frequency === 'yearly') return Math.round(r.amount / 12);
  return r.amount;
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
