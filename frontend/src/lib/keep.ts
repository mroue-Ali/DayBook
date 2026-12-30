import type { Income } from '../api/types'
import { today } from './dates'
import { occurrences } from './fixed'
import { PLAN_MONTHS, planItems, type PlanData, type PlanItem } from './plan'

/** What one salary puts aside for one payment, loan payment or planned saving. */
export type Share = {
  item: PlanItem
  /** What its pot still lacks. */
  missing: number
  /** This salary's part of that. */
  amount: number
  /** How many paydays are left before it is due, this one included. */
  parts: number
}

/** The personal plan items that have a pot: the next one of each payment, loan and saving. */
export function potItems(data: PlanData, now = today()): PlanItem[] {
  return planItems(data, 'personal', PLAN_MONTHS, now)
    .flat()
    .filter((x) => x.payable || x.loan || x.saving)
    .sort((a, b) => a.day.localeCompare(b.day))
}

/**
 * What to keep from `income`'s next payment, soonest due first. What an item still lacks is
 * divided over the income expected from this payday up to its day, so every salary keeps its
 * part: with one weekly salary, that is what is missing divided by the paydays left. Whatever
 * was kept short one week is made up over the next ones.
 */
export function shares(data: PlanData, incomes: Income[], income: Income, now = today()): Share[] {
  const payday = income.due_on
  const result: Share[] = []
  for (const item of potItems(data, now)) {
    const missing = item.amount - item.kept
    if (missing <= 0) continue
    let expected = 0
    let parts = 0
    for (const other of incomes) {
      const count = occurrences(other, item.day).filter((day) => day >= payday).length
      expected += count * other.amount
      parts += count
    }
    // Due before this payday, or late: nothing else comes in time.
    const amount =
      expected === 0 ? missing : Math.min(missing, Math.ceil((missing * income.amount) / expected))
    result.push({ item, missing, amount, parts: Math.max(parts, 1) })
  }
  return result
}

/**
 * How `total` is divided when it isn't what was asked: the soonest first, each up to its
 * share, then anything more to the soonest again, each up to what it lacks.
 */
export function fill(asked: Share[], total: number): number[] {
  let left = Math.max(total, 0)
  const given = asked.map((share) => {
    const part = Math.min(share.amount, left)
    left -= part
    return part
  })
  return given.map((part, i) => {
    const more = Math.min(asked[i].missing - part, left)
    left -= more
    return part + more
  })
}

/** Where an item's pot is set, or null when it has none (only the next one has). */
export function potPath(item: PlanItem): string | null {
  if (item.payable) return `/bills/${item.payable.id}/kept`
  if (item.loan) return `/loans/${item.loan.id}/kept`
  if (item.saving) return `/savings/${item.saving.id}/kept`
  return null
}

/** Everything put aside: it is in my accounts, but not free to spend. */
export function keptTotal({ bills, loans, savings }: PlanData): number {
  const sum = (rows: { kept: number }[]) => rows.reduce((s, row) => s + row.kept, 0)
  return (
    sum(bills.filter((b) => b.area === 'personal')) +
    sum(loans.filter((l) => l.area === 'personal' && l.direction === 'i_owe')) +
    sum(savings)
  )
}

/** The day of the next expected income. One that is late is expected any day: today. */
export function nextPay(incomes: Income[], now = today()): string | null {
  if (incomes.length === 0) return null
  const soonest = incomes.reduce((a, b) => (b.due_on < a.due_on ? b : a)).due_on
  return soonest < now ? now : soonest
}
