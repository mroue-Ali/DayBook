import { expect, test } from 'vitest'
import { spendingByCategory } from './activity'

test('spending groups actual expenses by id and keeps uncategorized amounts', () => {
  const entry = { category_id: 3, category_name: 'Food', amount: 251 }
  const result = spendingByCategory([
    { ...entry, kind: 'expense' },
    { ...entry, kind: 'expense', amount: 130 },
    { ...entry, kind: 'expense', category_id: null, category_name: null },
    { ...entry, kind: 'income' },
    { ...entry, kind: 'loan_out' },
    { ...entry, kind: 'saving_out' },
    { ...entry, kind: 'transfer' },
  ])
  expect(result).toEqual({
    total: 632,
    categories: [
      { id: 3, name: 'Food', amount: 381 },
      { id: null, name: 'No category', amount: 251 },
    ],
  })
})

test('empty months have no spending', () => {
  expect(spendingByCategory([])).toEqual({ total: 0, categories: [] })
})
