import { expect, test } from 'vitest'
import { monthlyPlan, paymentsLeft, schedule } from './plan'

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
