import type { Bill, BillRepeat } from '../api/types'
import { shiftMonth, today, toISO } from './dates'

/** What one payment costs per month on average, in cents (rounded to the cent). */
export function perMonth(amount: number, repeat: BillRepeat): number {
  const perYear = { daily: 365, weekly: 52, monthly: 12, yearly: 1 }[repeat]
  return Math.round((amount * perYear) / 12)
}

const toDate = (iso: string) => new Date(`${iso}T00:00:00`)

/** The next day after `day` that the payment comes back, keeping the first day of the month. */
function nextDay(day: string, repeat: BillRepeat, monthDay: number, step: number): string {
  if (repeat === 'daily' || repeat === 'weekly') {
    const d = toDate(day)
    d.setDate(d.getDate() + (repeat === 'daily' ? 1 : 7))
    return toISO(d)
  }
  const [y, m] = day.split('-').map(Number)
  const first = new Date(y, m - 1 + (repeat === 'monthly' ? step : 12 * step), 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  first.setDate(Math.min(monthDay, last))
  return toISO(first)
}

/** Anything that comes back on a schedule: a fixed payment, a saving's plan. */
export type Repeating = Pick<Bill, 'id' | 'name' | 'amount' | 'repeat' | 'due_on'>

export type Due<T extends Repeating = Bill> = { bill: T; day: string; amount: number }

/** Every day it comes back, from its next one up to and including `end`. */
export function occurrences(bill: Repeating, end: string): string[] {
  const monthDay = Number(bill.due_on.slice(8))
  const days: string[] = []
  let day = bill.due_on
  for (let step = 1; day <= end; step++) {
    days.push(day)
    day =
      bill.repeat === 'monthly' || bill.repeat === 'yearly'
        ? nextDay(bill.due_on, bill.repeat, monthDay, step)
        : nextDay(day, bill.repeat, monthDay, step)
  }
  return days
}

/**
 * Every payment due in `count` months starting with this one. A late one shows in this
 * month. With `spread`, a yearly payment counts as a twelfth in every month instead.
 */
export function monthsAhead<T extends Repeating = Bill>(
  bills: T[],
  count = 12,
  spread = false,
  now = today(),
): { month: string; dues: Due<T>[]; total: number }[] {
  const months = Array.from({ length: count }, (_, i) => shiftMonth(now.slice(0, 7), i))
  const end = months[months.length - 1]
  const byMonth = new Map(months.map((m) => [m, [] as Due<T>[]]))
  for (const bill of bills) {
    if (spread && bill.repeat === 'yearly') {
      for (const m of months) {
        byMonth.get(m)!.push({
          bill,
          day: `${m}-01`,
          amount: perMonth(bill.amount, 'yearly'),
        })
      }
      continue
    }
    for (const day of occurrences(bill, `${end}-31`)) {
      const month = day.slice(0, 7) < months[0] ? months[0] : day.slice(0, 7)
      byMonth.get(month)!.push({ bill, day, amount: bill.amount })
    }
  }
  return months.map((month) => {
    const dues = byMonth.get(month)!.sort((a, b) => a.day.localeCompare(b.day))
    return { month, dues, total: dues.reduce((s, d) => s + d.amount, 0) }
  })
}
