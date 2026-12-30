import type { Bill, BillRepeat, Loan, MoneyArea, Saving } from '../api/types'
import { relativeDay, today } from './dates'
import { monthsAhead, type Repeating } from './fixed'

export type MonthlyPlan = { months: number; perMonth: number }

/**
 * How many monthly payments are left before `due`, counting today when it is a payment
 * day: payments fall on the due date's day of the month, the last one on the due date.
 */
export function paymentsLeft(due: string, now = today()): number {
  if (due < now) return 0
  const [dy, dm, dd] = due.split('-').map(Number)
  const [ny, nm, nd] = now.split('-').map(Number)
  return (dy - ny) * 12 + (dm - nm) + (nd <= dd ? 1 : 0)
}

/** Equal monthly payments that cover `remaining` cents by `due`. Rounded up to a whole cent. */
export function monthlyPlan(remaining: number, due: string, now = today()): MonthlyPlan | null {
  const months = paymentsLeft(due, now)
  if (remaining <= 0 || months === 0) return null
  return { months, perMonth: Math.ceil(remaining / months) }
}

export type Payment = { day: string; amount: number }

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The monthly payments that cover `remaining` cents by `due`, on the due date's day of the
 * month (or the month's last day when it is shorter). Splits exactly: the first payments
 * take the leftover cents, so the payments add up to `remaining`.
 */
export function schedule(remaining: number, due: string, now = today()): Payment[] {
  const months = paymentsLeft(due, now)
  if (remaining <= 0 || months === 0) return []
  const [dy, dm, dd] = due.split('-').map(Number)
  const base = Math.floor(remaining / months)
  const extra = remaining % months
  return Array.from({ length: months }, (_, i) => {
    const back = months - 1 - i
    const first = new Date(dy, dm - 1 - back, 1)
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
    const day = `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(Math.min(dd, last))}`
    return { day, amount: base + (i < extra ? 1 : 0) }
  })
}

type Planned = Pick<Loan, 'amount' | 'paid' | 'remaining' | 'due_on' | 'plan_from' | 'plan_paid'>

/**
 * What is still to pay on a loan's plan. The plan was fixed the day it was set: what was left
 * then, split evenly up to the due date. Payments since cover its months in order, so paying
 * a month early covers that month and leaves the others as they were.
 */
export function loanSchedule(loan: Planned, now = today()): Payment[] {
  if (!loan.due_on || loan.remaining <= 0) return []
  if (!loan.plan_from) return schedule(loan.remaining, loan.due_on, now)
  const months = schedule(loan.amount - loan.plan_paid, loan.due_on, loan.plan_from)
  if (months.length === 0) return [{ day: loan.due_on, amount: loan.remaining }]
  let covered = loan.paid - loan.plan_paid
  const left: Payment[] = []
  for (const m of months) {
    const part = Math.min(m.amount, Math.max(covered, 0))
    covered -= part
    if (m.amount > part) left.push({ day: m.day, amount: m.amount - part })
  }
  return left
}

export type PlanKind = 'payment' | 'loan' | 'saving'

/** A year and the rest of this month, so a yearly payment is always in sight. */
export const PLAN_MONTHS = 13

export type PlanItem = {
  key: string
  kind: PlanKind
  name: string
  day: string
  amount: number
  /** What is put aside for it. Only the next one of a payment, loan or saving has a pot. */
  kept: number
  note?: string
  /** Set on the next unpaid one of a fixed payment, which can be paid now, even ahead. */
  payable?: Bill
  /** Set on the next planned payment of a loan I owe. */
  loan?: Loan
  /** Set on the next planned one of a saving. */
  saving?: Saving
}

export type PlanData = { bills: Bill[]; loans: Loan[]; savings: Saving[] }

/**
 * Everything I'm meant to pay or put away, one list per month, starting with this one.
 * Late ones are in this month.
 */
export function planItems(
  { bills, loans, savings }: PlanData,
  area: MoneyArea,
  count: number,
  now = today(),
): PlanItem[][] {
  const byMonth: PlanItem[][] = Array.from({ length: count }, () => [])

  monthsAhead(
    bills.filter((b) => b.area === area),
    count,
    false,
    now,
  ).forEach((m, i) => {
    for (const d of m.dues) {
      byMonth[i].push({
        key: `p${d.bill.id}-${d.day}`,
        kind: 'payment',
        name: d.bill.name,
        day: d.day,
        amount: d.amount,
        kept: d.day === d.bill.due_on ? Math.min(d.bill.kept, d.amount) : 0,
        payable: d.day === d.bill.due_on ? d.bill : undefined,
      })
    }
  })

  const firstMonth = now.slice(0, 7)
  for (const loan of loans) {
    if (loan.area !== area || loan.direction !== 'i_owe' || loan.settled || !loan.due_on) continue
    for (const [n, p] of loanSchedule(loan, now).entries()) {
      const [y, m] = p.day.split('-').map(Number)
      const [fy, fm] = firstMonth.split('-').map(Number)
      // A month of the plan that went by unpaid shows on this month, as late.
      const i = Math.max((y - fy) * 12 + (m - fm), 0)
      if (i < count) {
        byMonth[i].push({
          key: `l${loan.id}-${p.day}`,
          kind: 'loan',
          name: loan.counterparty,
          day: p.day,
          amount: p.amount,
          kept: n === 0 ? Math.min(loan.kept, p.amount) : 0,
          note: `Pays off by ${relativeDay(loan.due_on, now)}`,
          loan: n === 0 ? loan : undefined,
        })
      }
    }
  }

  // Savings are personal money only.
  if (area === 'personal') {
    const plans: Repeating[] = savings
      .filter((s) => s.repeat !== 'none' && s.plan_amount && s.due_on)
      .map((s) => ({
        id: s.id,
        name: s.name,
        amount: s.plan_amount!,
        repeat: s.repeat as BillRepeat,
        due_on: s.due_on!,
      }))
    monthsAhead(plans, count, false, now).forEach((m, i) => {
      for (const d of m.dues) {
        const saving = savings.find((s) => s.id === d.bill.id && s.due_on === d.day)
        byMonth[i].push({
          key: `s${d.bill.id}-${d.day}`,
          saving,
          kept: saving ? Math.min(saving.kept, d.amount) : 0,
          kind: 'saving',
          name: d.bill.name,
          day: d.day,
          amount: d.amount,
        })
      }
    })
  }
  return byMonth
}
