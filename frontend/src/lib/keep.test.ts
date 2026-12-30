import { expect, test } from 'vitest'
import type { Bill, Income, Loan, Saving } from '../api/types'
import { expectedByMonth, fill, keptTotal, nextPay, shares } from './keep'

const NOW = '2026-12-30'

const income = (more: Partial<Income> = {}): Income => ({
  id: 1,
  name: 'Salary',
  amount: 25_000,
  repeat: 'weekly',
  due_on: '2027-01-01',
  account_id: null,
  category_id: null,
  note: null,
  ...more,
})

const bill = (more: Partial<Bill>): Bill => ({
  id: 1,
  area: 'personal',
  name: 'Rent',
  amount: 20_000,
  repeat: 'monthly',
  due_on: '2027-01-25',
  kept: 0,
  account_id: null,
  category_id: null,
  note: null,
  ...more,
})

const loan = (more: Partial<Loan>): Loan => ({
  id: 1,
  area: 'personal',
  direction: 'i_owe',
  kind: 'cash',
  counterparty: 'Sam',
  amount: 20_000,
  started_on: '2026-12-01',
  due_on: '2027-01-28',
  plan_from: '2026-12-30',
  plan_paid: 0,
  kept: 0,
  note: null,
  account_name: null,
  paid: 0,
  remaining: 20_000,
  settled: false,
  payments: [],
  ...more,
})

const saving = (more: Partial<Saving>): Saving => ({
  id: 1,
  name: 'Uncle',
  plan_amount: 10_000,
  repeat: 'monthly',
  due_on: '2027-01-20',
  kept: 0,
  note: null,
  locked: false,
  hidden: false,
  balance: 0,
  moves: [],
  ...more,
})

const none = { bills: [], loans: [], savings: [] }
const one = (bills: Bill[]) => shares({ ...none, bills }, [income()], income(), NOW)

test('what is missing is divided over the paydays left before it is due', () => {
  // Paydays on 1, 8, 15 and 22 January come before the 25th.
  const [share] = one([bill({})])
  expect(share).toMatchObject({ missing: 20_000, amount: 5_000, parts: 4 })
})

test('what is already kept is not asked for again, and a short week is made up', () => {
  const [share] = one([bill({ kept: 2_000 })])
  expect(share).toMatchObject({ missing: 18_000, amount: 4_500, parts: 4 })
})

test('rounds up to a cent, never above what is missing', () => {
  expect(one([bill({ amount: 10 })])[0].amount).toBe(3)
  expect(one([bill({ amount: 1 })])[0].amount).toBe(1)
})

test('a payment due before this payday, or late, asks for everything', () => {
  expect(one([bill({ due_on: '2026-12-31' })])[0]).toMatchObject({
    amount: 20_000,
    parts: 1,
  })
  expect(one([bill({ due_on: '2026-12-20' })])[0]).toMatchObject({
    amount: 20_000,
    parts: 1,
  })
})

test('a payment due on the payday takes its last share from it', () => {
  expect(one([bill({ due_on: '2027-01-01' })])[0]).toMatchObject({
    amount: 20_000,
    parts: 1,
  })
})

test('a full pot asks for nothing, and business is left out', () => {
  expect(one([bill({ kept: 20_000 })])).toEqual([])
  expect(one([bill({ area: 'business' })])).toEqual([])
})

test('a yearly payment is spread over every payday until it is due', () => {
  // 52 Fridays from 1 January to 24 December 2027.
  const [share] = one([bill({ amount: 52_000, repeat: 'yearly', due_on: '2027-12-24' })])
  expect(share).toMatchObject({ amount: 1_000, parts: 52 })
})

test('loans and planned savings have shares too, soonest first', () => {
  const data = { bills: [bill({})], loans: [loan({})], savings: [saving({})] }
  const result = shares(data, [income()], income(), NOW)
  expect(result.map((s) => [s.item.kind, s.item.day, s.amount])).toEqual([
    ['saving', '2027-01-20', 3_334],
    ['payment', '2027-01-25', 5_000],
    ['loan', '2027-01-28', 5_000],
  ])
})

test('two incomes each keep their part, by how much they bring', () => {
  const salary = income()
  const monthly = income({
    id: 2,
    amount: 100_000,
    repeat: 'monthly',
    due_on: '2027-01-10',
  })
  // Before 25 January: four salaries of 250 and one of 1000, so 2000 in all.
  const data = { ...none, bills: [bill({})] }
  expect(shares(data, [salary, monthly], salary, NOW)[0].amount).toBe(2_500)
  // From the 10th two salaries are left: 2 x 250 + 1000 = 1500.
  expect(shares(data, [salary, monthly], monthly, NOW)[0].amount).toBe(13_334)
})

test('a changed total fills the soonest first', () => {
  const result = shares(
    { bills: [bill({})], loans: [loan({})], savings: [saving({})] },
    [income()],
    income(),
    NOW,
  )
  expect(fill(result, 13_334)).toEqual([3_334, 5_000, 5_000])
  expect(fill(result, 5_000)).toEqual([3_334, 1_666, 0])
  expect(fill(result, 0)).toEqual([0, 0, 0])
  // More than asked tops up the soonest, up to what it is missing.
  expect(fill(result, 23_334)).toEqual([10_000, 8_334, 5_000])
  expect(fill(result, 9_999_999)).toEqual([10_000, 20_000, 20_000])
})

test('keptTotal is every personal pot', () => {
  const data = {
    bills: [bill({ kept: 100 }), bill({ id: 2, area: 'business', kept: 50 })],
    loans: [loan({ kept: 200 }), loan({ id: 2, direction: 'owed_to_me', kept: 70 })],
    savings: [saving({ kept: 300 })],
  }
  expect(keptTotal(data, NOW)).toBe(600)
})

test('keptTotal counts only what a row of the plan shows', () => {
  // Two payments of $100 are planned; $150 in the pot shows as $100 on the next one.
  const two = loan({ due_on: '2027-02-28', kept: 15_000 })
  expect(keptTotal({ ...none, loans: [two] }, NOW)).toBe(10_000)
  const undated = loan({ due_on: null, plan_from: null, kept: 5_000 })
  expect(keptTotal({ ...none, loans: [undated] }, NOW)).toBe(0)
})

test('expected income by month counts a late salary once, not every week it was missed', () => {
  // Last marked for 4 December; today is 30 December. Fridays left: none in December.
  const late = income({ due_on: '2026-12-04' })
  expect(expectedByMonth([late], 2, NOW)).toEqual([25_000, 125_000])
  // On time: 1, 8, 15, 22 and 29 January.
  expect(expectedByMonth([income()], 2, NOW)).toEqual([0, 125_000])
  expect(expectedByMonth([], 2, NOW)).toEqual([0, 0])
})

test('the next salary is the soonest, and a late one counts as today', () => {
  expect(nextPay([], NOW)).toBeNull()
  expect(nextPay([income(), income({ id: 2, due_on: '2027-01-05' })], NOW)).toBe('2027-01-01')
  expect(nextPay([income({ due_on: '2026-12-25' })], NOW)).toBe(NOW)
})
