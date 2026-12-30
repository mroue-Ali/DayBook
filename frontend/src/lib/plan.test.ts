import { expect, test } from 'vitest'
import { loanSchedule, monthlyPlan, paymentsLeft, planItems, schedule } from './plan'

test('paymentsLeft counts payment days up to the due date', () => {
  expect(paymentsLeft('2027-06-10', '2026-12-10')).toBe(7)
  expect(paymentsLeft('2027-06-10', '2026-12-11')).toBe(6)
  expect(paymentsLeft('2026-12-20', '2026-12-10')).toBe(1)
  expect(paymentsLeft('2026-12-10', '2026-12-10')).toBe(1)
  expect(paymentsLeft('2026-12-09', '2026-12-10')).toBe(0)
})

test('monthlyPlan spreads what is left and rounds up to a cent', () => {
  expect(monthlyPlan(400_000, '2027-05-31', '2026-12-10')).toEqual({
    months: 6,
    perMonth: 66_667,
  })
  expect(monthlyPlan(400_000, '2026-12-01', '2026-12-10')).toBeNull()
  expect(monthlyPlan(0, '2027-05-31', '2026-12-10')).toBeNull()
})

test('schedule pays monthly on the due day and adds up exactly', () => {
  const rows = schedule(100_000, '2027-03-31', '2026-12-11')
  expect(rows.map((r) => r.day)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
  expect(rows.map((r) => r.amount)).toEqual([25_000, 25_000, 25_000, 25_000])
  const odd = schedule(1_000, '2027-02-10', '2026-12-11')
  expect(odd.map((r) => r.amount)).toEqual([500, 500])
  expect(schedule(10, '2027-02-10', '2026-12-10').map((r) => r.amount)).toEqual([4, 3, 3])
  expect(schedule(500, '2026-12-01', '2026-12-11')).toEqual([])
})

const loan = (paid: number) => ({
  amount: 20_000,
  paid,
  remaining: 20_000 - paid,
  due_on: '2027-04-01',
  plan_from: '2026-12-20',
  plan_paid: 0,
})

test('loanSchedule keeps the plan made when it was set, paying months in order', () => {
  const plan = loanSchedule(loan(0), '2026-12-22')
  expect(plan.map((p) => p.day)).toEqual(['2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'])
  expect(plan.map((p) => p.amount)).toEqual([5_000, 5_000, 5_000, 5_000])
  // January paid early: the other months don't change.
  expect(loanSchedule(loan(5_000), '2026-12-22').map((p) => p.amount)).toEqual([
    5_000, 5_000, 5_000,
  ])
  // More than a month covers part of the next one.
  expect(loanSchedule(loan(7_500), '2026-12-22').map((p) => p.amount)).toEqual([
    2_500, 5_000, 5_000,
  ])
  // A month that went by unpaid stays, to show as late.
  expect(loanSchedule(loan(0), '2027-02-10')[0]).toEqual({ day: '2027-01-01', amount: 5_000 })
})

test('only the next one of a fixed payment carries its pot, never more than it costs', () => {
  const bill = {
    id: 1,
    area: 'personal' as const,
    name: 'Phone',
    amount: 1_000,
    repeat: 'monthly' as const,
    due_on: '2026-12-26',
    kept: 1_500,
    account_id: null,
    category_id: null,
    note: null,
  }
  const months = planItems({ bills: [bill], loans: [], savings: [] }, 'personal', 2, '2026-12-22')
  expect(months.map((items) => items.map((x) => x.kept))).toEqual([[1_000], [0]])
})
