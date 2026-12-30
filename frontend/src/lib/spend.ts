import type { Income, Transaction } from '../api/types'
import { daysBetween, daysLeftInMonth, today } from './dates'
import { keptTotal, nextPay } from './keep'
import { PLAN_MONTHS, planItems, type PlanData } from './plan'

export type LeftToSpend = {
  left: number
  balance: number
  /** Put aside for payments: in my accounts, but not free. */
  kept: number
  /** Due before `until` and not kept yet, late ones included. */
  planned: number
  /** The day of the next expected income; null when none is set up, and it runs to the month's end. */
  until: string | null
  /** Until then, counting today. */
  days: number
  /** Rounded down to the cent; 0 when nothing is left. */
  perDay: number
  /** What I owe without a due date: in no plan, so not subtracted. */
  undated: number
}

/**
 * The personal balance, minus what is kept, minus what the Plan has before the next salary
 * that isn't kept yet. A payment due on the payday itself waits for that salary.
 */
export function leftToSpend(
  balance: number,
  data: PlanData,
  incomes: Income[],
  now = today(),
): LeftToSpend {
  const until = nextPay(incomes, now)
  const months = planItems(data, 'personal', until ? PLAN_MONTHS : 1, now)
  // While a salary is late, what is due today counts too: that salary didn't come to pay it.
  const late = incomes.some((income) => income.due_on < now)
  const due = until
    ? months.flat().filter((item) => item.day < until || (late && item.day <= now))
    : months[0]
  const planned = due.reduce((sum, item) => sum + item.amount - item.kept, 0)
  const kept = keptTotal(data, now)
  const left = balance - kept - planned
  const days = until ? Math.max(daysBetween(now, until), 1) : daysLeftInMonth(now)
  const undated = data.loans
    .filter((l) => l.area === 'personal' && l.direction === 'i_owe' && !l.settled && !l.due_on)
    .reduce((sum, l) => sum + l.remaining, 0)
  const perDay = Math.max(Math.floor(left / days), 0)
  return { left, balance, kept, planned, until, days, perDay, undated }
}

/** What an entry did to the personal balance. */
function effect(entry: Transaction): number {
  if (entry.kind === 'transfer') {
    return (
      (entry.transfer_area === 'personal' ? entry.amount : 0) -
      (entry.area === 'personal' ? entry.amount : 0)
    )
  }
  if (entry.area !== 'personal') return 0
  return entry.kind === 'income' ? entry.amount : -entry.amount
}

/**
 * What is left after a personal expense of `amount`, when that is below zero and worse than
 * now; otherwise null. `entry` is the saved one being edited, which `left` already includes.
 */
export function leftAfter(left: number, amount: number, entry?: Transaction): number | null {
  const after = left - (entry ? effect(entry) : 0) - amount
  return after < 0 && after < left ? after : null
}
