import type { Transaction } from '../api/types'
import { spendingByCategory } from '../lib/activity'
import { Money } from './ui'

const colors = ['#7955eb', '#32bda0', '#ffac5c', '#639cf4', '#e77a9a', '#999eb4']

export function Spending({ rows }: { rows: Transaction[] }) {
  const { total, categories } = spendingByCategory(rows)
  if (!total) return null
  const segments =
    categories.length > colors.length
      ? [
          ...categories.slice(0, 5),
          {
            id: -1,
            name: 'Remaining categories',
            amount: categories.slice(5).reduce((sum, c) => sum + c.amount, 0),
          },
        ]
      : categories

  return (
    <section className="card spending">
      <h2>Spending by category</h2>
      <div className="breakdown">
        <svg viewBox="0 0 106 106" aria-hidden="true" fill="none" strokeWidth="15">
          {segments.map(({ id, amount }, index) => {
            const offset = segments.slice(0, index).reduce((sum, c) => sum + c.amount, 0)
            return (
              <circle
                key={id ?? 'none'}
                cx="53"
                cy="53"
                r="44"
                pathLength="100"
                transform="rotate(-90 53 53)"
                stroke={colors[index]}
                strokeDasharray={`${(100 * amount) / total} 100`}
                strokeDashoffset={(-100 * offset) / total}
              />
            )
          })}
        </svg>
        <ul>
          {segments.map(({ id, name, amount }, index) => (
            <li key={id ?? 'none'}>
              <svg width="9" height="9" aria-hidden="true">
                <circle cx="4.5" cy="4.5" r="4.5" fill={colors[index]} />
              </svg>
              <span dir="auto">{name}</span>
              <Money cents={amount} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
