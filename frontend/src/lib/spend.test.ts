import { expect, test } from 'vitest'
import type { Bill, Loan, Saving, Transaction } from '../api/types'
import { leftAfter, leftToSpend } from './spend'

const NOW = '2026-12-22'

const bill = (more: Partial<Bill>): Bill => ({
  id: 1,
  area: 'personal',
  name: 'Phone',
  amount: 1_000,
  repeat: 'monthly',
  due_on: '2026-12-26',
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
  plan_from: '2026-12-01',
  plan_paid: 0,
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
  name: 'Trip',
  plan_amount: 3_000,
  repeat: 'weekly',
  due_on: '2026-12-23',
  note: null,
  locked: false,
  hidden: false,
  balance: 0,
  moves: [],
  ...more,
})

const none = { bills: [], loans: [], savings: [] }

test('takes what is still planned this month from the balance', () => {
  const result = leftToSpend(
    64_000,
    { bills: [bill({})], loans: [loan({})], savings: [saving({})] },
    NOW,
  )
  // $10 phone, half of the $200 loan, and savings on the 23rd and 30th.
  expect(result.planned).toBe(1_000 + 10_000 + 6_000)
  expect(result.left).toBe(47_000)
  expect(result.days).toBe(10)
  expect(result.perDay).toBe(4_700)
})

test('counts a late payment as well as this month’s', () => {
  const bills = [bill({ due_on: '2026-11-26' })]
  expect(leftToSpend(10_000, { ...none, bills }, NOW).planned).toBe(2_000)
})

test('leaves out business, money owed to me, settled loans and months paid ahead', () => {
  const result = leftToSpend(
    10_000,
    {
      bills: [bill({ area: 'business' })],
      loans: [
        loan({ area: 'business' }),
        loan({ direction: 'owed_to_me' }),
        loan({ paid: 20_000, remaining: 0, settled: true }),
        loan({ paid: 10_000, remaining: 10_000 }),
        loan({ area: 'business', due_on: null, plan_from: null }),
      ],
      savings: [saving({ repeat: 'none', due_on: null })],
    },
    NOW,
  )
  expect(result).toMatchObject({ planned: 0, left: 10_000, undated: 0 })
})

test('says how much is owed without a due date, without subtracting it', () => {
  const loans = [loan({ due_on: null, plan_from: null, paid: 5_000, remaining: 15_000 })]
  const result = leftToSpend(10_000, { ...none, loans }, NOW)
  expect(result).toMatchObject({ left: 10_000, undated: 15_000 })
})

test('has nothing per day below zero, and everything on the last day', () => {
  expect(leftToSpend(500, { ...none, bills: [bill({})] }, NOW)).toMatchObject({
    left: -500,
    perDay: 0,
  })
  expect(leftToSpend(999, none, '2026-12-31')).toMatchObject({ days: 1, perDay: 999 })
  // Rounded down, so spending it every day never goes past what is left.
  expect(leftToSpend(1_999, none, NOW).perDay).toBe(199)
})

const entry = (kind: Transaction['kind'], amount: number, area: Transaction['area'] = 'personal') =>
  ({ kind, amount, area, transfer_area: null }) as Transaction

test('warns only when an expense goes past what is left', () => {
  expect(leftAfter(5_000, 5_000)).toBeNull()
  expect(leftAfter(5_000, 5_001)).toBe(-1)
  expect(leftAfter(-100, 200)).toBe(-300)
})

test('takes an edited entry’s old amount into account', () => {
  expect(leftAfter(1_000, 5_000, entry('expense', 4_500))).toBeNull()
  expect(leftAfter(1_000, 6_000, entry('expense', 4_500))).toBe(-500)
  // Already below zero: making an expense smaller, or keeping it, is no reason to warn.
  expect(leftAfter(-1_000, 2_000, entry('expense', 3_000))).toBeNull()
  expect(leftAfter(-1_000, 3_000, entry('expense', 3_000))).toBeNull()
  // An income turned into an expense loses both.
  expect(leftAfter(1_000, 500, entry('income', 800))).toBe(-300)
  // A business entry was never part of it.
  expect(leftAfter(1_000, 1_200, entry('expense', 500, 'business'))).toBe(-200)
})
