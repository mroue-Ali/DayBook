import type { Transaction } from '../api/types'
import { daysLeftInMonth, today } from './dates'
import { planItems, type PlanData } from './plan'

export type LeftToSpend = {
  left: number
  balance: number
  /** Still to pay or save this month, late ones included. */
  planned: number
  /** Until the end of the month, counting today. */
  days: number
  /** Rounded down to the cent; 0 when nothing is left. */
  perDay: number
  /** What I owe without a due date: in no plan, so not subtracted. */
  undated: number
}

/** The personal balance minus what the Plan still has for this month. */
export function leftToSpend(balance: number, data: PlanData, now = today()): LeftToSpend {
  const [items] = planItems(data, 'personal', 1, now)
  const planned = items.reduce((sum, item) => sum + item.amount, 0)
  const left = balance - planned
  const days = daysLeftInMonth(now)
  const undated = data.loans
    .filter((l) => l.area === 'personal' && l.direction === 'i_owe' && !l.settled && !l.due_on)
    .reduce((sum, l) => sum + l.remaining, 0)
  return { left, balance, planned, days, perDay: Math.max(Math.floor(left / days), 0), undated }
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
