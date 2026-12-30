import { expect, test } from 'vitest'
import type { Bill, BillRepeat } from '../api/types'
import { monthsAhead, perMonth } from './fixed'

const bill = (id: number, amount: number, repeat: BillRepeat, due_on: string): Bill => ({
  id,
  area: 'personal',
  name: `b${id}`,
  kept: 0,
  amount,
  repeat,
  due_on,
  account_id: null,
  category_id: null,
  note: null,
})

test('perMonth', () => {
  expect(perMonth(12_000, 'yearly')).toBe(1_000)
  expect(perMonth(2_000, 'monthly')).toBe(2_000)
  expect(perMonth(1_200, 'weekly')).toBe(5_200)
})

test('monthsAhead puts each payment in its month', () => {
  const rows = monthsAhead(
    [bill(1, 2_000, 'monthly', '2027-01-31'), bill(2, 12_000, 'yearly', '2027-03-15')],
    4,
    false,
    '2026-12-11',
  )
  expect(rows.map((r) => r.total)).toEqual([0, 2_000, 2_000, 14_000])
  expect(rows[2].dues[0].day).toBe('2027-02-28')
  expect(rows[3].dues.map((d) => d.day)).toEqual(['2027-03-15', '2027-03-31'])
})

test('monthsAhead can spread yearly ones and keeps late ones in this month', () => {
  const rows = monthsAhead(
    [bill(1, 12_000, 'yearly', '2027-03-15'), bill(2, 500, 'monthly', '2026-11-05')],
    2,
    true,
    '2026-12-11',
  )
  expect(rows.map((r) => r.total)).toEqual([2_000, 1_500])
})
