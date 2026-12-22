import type { Loan } from '../api/types'
import { today } from './dates'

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
