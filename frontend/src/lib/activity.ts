import type { Transaction } from '../api/types'

type SpendingRow = Pick<Transaction, 'kind' | 'category_id' | 'category_name' | 'amount'>

export function spendingByCategory(rows: SpendingRow[]) {
  const groups = new Map<number | null, { id: number | null; name: string; amount: number }>()
  let total = 0
  for (const row of rows) {
    if (row.kind !== 'expense') continue
    total += row.amount
    const id = row.category_id
    const group = groups.get(id) ?? { id, name: row.category_name ?? 'No category', amount: 0 }
    group.amount += row.amount
    groups.set(id, group)
  }
  return { total, categories: [...groups.values()].sort((a, b) => b.amount - a.amount) }
}
