import { useNavigate } from 'react-router'
import type { MoneyArea, Transaction } from '../api/types'
import { relativeDay } from '../lib/dates'
import { describeEntry } from '../lib/labels'
import { Icon, type IconName } from './Icon'
import { Money } from './ui'

const categories: Record<string, IconName> = {
  Groceries: 'cart',
  'Eating out': 'food',
  Transport: 'car',
  Salary: 'briefcase',
  Rent: 'bank',
  Subscriptions: 'repeat',
  Utilities: 'receipt',
  Sales: 'cash',
}

function symbol(row: Transaction): IconName {
  if (row.saving_name) return 'pig'
  if (row.loan_id || row.kind === 'transfer') return 'loans'
  if (row.project_name) return 'briefcase'
  if (row.category_name && Object.hasOwn(categories, row.category_name))
    return categories[row.category_name]
  return row.kind === 'income' ? 'down' : 'card'
}

export function Activity({
  rows,
  area,
  onEdit,
  showDate,
}: {
  rows: Transaction[]
  area: MoneyArea
  onEdit: (row: Transaction) => void
  showDate?: boolean
}) {
  const navigate = useNavigate()
  return (
    <ul className="rows activity">
      {rows.map((row) => {
        const view = describeEntry(row, area)
        const icon = symbol(row)
        const owner = row.loan_id
          ? '/loans'
          : row.saving_name
            ? '/savings'
            : row.project_name
              ? '/freelance'
              : null
        return (
          <li key={row.id}>
            <button
              type="button"
              className="entry"
              onClick={() => (owner ? navigate(owner) : onEdit(row))}
            >
              <span className={`symbol ${icon === 'card' ? 'credit' : icon}`}>
                <Icon name={icon} size={19} />
              </span>
              <span className="entry-text">
                <strong dir="auto">{view.title}</strong>
                <span className="meta">
                  <bdi>{view.detail}</bdi>
                </span>
              </span>
              <span className="activity-value">
                <Money cents={row.amount} tone={view.tone} />
                {showDate && <span className="meta">{relativeDay(row.occurred_on)}</span>}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
