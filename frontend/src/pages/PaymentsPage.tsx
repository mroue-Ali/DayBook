import { useState } from 'react'
import { useAccounts, useBills, useCategories } from '../api/queries'
import type { BillRepeat, MoneyArea } from '../api/types'
import { BillDialog, BillRows } from '../components/Bills'
import { Icon } from '../components/Icon'
import { Empty, Money, QueryState, Segmented } from '../components/ui'
import { monthName, relativeDay } from '../lib/dates'
import { monthsAhead, perMonth } from '../lib/fixed'
import { MONEY_AREAS } from '../lib/labels'
import { formatMoney } from '../lib/money'

const GROUPS: { repeat: BillRepeat; title: string }[] = [
  { repeat: 'monthly', title: 'Every month' },
  { repeat: 'yearly', title: 'Every year' },
  { repeat: 'weekly', title: 'Every week' },
  { repeat: 'daily', title: 'Every day' },
]

const VIEWS = [
  { value: 'dates', label: 'Real dates' },
  { value: 'spread', label: 'Yearly per month' },
] as const

export function PaymentsPage() {
  const bills = useBills()
  const accounts = useAccounts()
  const categories = useCategories()
  const [area, setArea] = useState<MoneyArea>('personal')
  const [view, setView] = useState<'dates' | 'spread'>('dates')
  const [adding, setAdding] = useState(false)

  if (!bills.data || !accounts.data || !categories.data) {
    return <QueryState queries={[bills, accounts, categories]} />
  }
  const mine = bills.data.filter((b) => b.area === area)
  const monthly = mine.reduce((s, b) => s + perMonth(b.amount, b.repeat), 0)
  const months = monthsAhead(mine, 12, view === 'spread')
  const highest = Math.max(1, ...months.map((m) => m.total))

  return (
    <>
      <header className="page-head">
        <h1>Payments</h1>
        <Segmented label="Area" value={area} options={MONEY_AREAS} onChange={setArea} />
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Add payment
        </button>
      </header>

      <div className="stat-row">
        <section className="card stat">
          <span className="meta">On average each month</span>
          <span className="big">
            <Money cents={monthly} />
          </span>
        </section>
        <section className="card stat">
          <span className="meta">This month</span>
          <span className="big">
            <Money cents={months[0].total} />
          </span>
        </section>
        <section className="card stat">
          <span className="meta">Next 12 months</span>
          <span className="big">
            <Money cents={months.reduce((s, m) => s + m.total, 0)} />
          </span>
        </section>
      </div>

      <div className="columns">
        <section className="card">
          <div className="side-head">
            <h2>Month by month</h2>
            <Segmented label="Yearly payments" value={view} options={VIEWS} onChange={setView} />
          </div>
          {mine.length === 0 ? (
            <Empty>Add what you pay every month or year to see it here.</Empty>
          ) : (
            <ul className="rows">
              {months.map(({ month, dues, total }) => (
                <li key={month} className="month-row">
                  <details>
                    <summary>
                      <span className="month-name">{monthName(month)}</span>
                      <progress
                        value={total}
                        max={highest}
                        aria-label="Compared with other months"
                      />
                      <strong>
                        <Money cents={total} />
                      </strong>
                    </summary>
                    {dues.length === 0 ? (
                      <Empty>Nothing to pay.</Empty>
                    ) : (
                      <ul className="rows">
                        {dues.map((due, i) => (
                          <li key={`${due.bill.id}-${i}`} className="entry">
                            <span className="entry-text">
                              <span dir="auto">{due.bill.name}</span>
                              <span className="meta">
                                {view === 'spread' && due.bill.repeat === 'yearly'
                                  ? `A twelfth of ${formatMoney(due.bill.amount)} a year`
                                  : relativeDay(due.day)}
                              </span>
                            </span>
                            <Money cents={due.amount} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="stack side">
          {GROUPS.map(({ repeat, title }) => {
            const group = mine.filter((b) => b.repeat === repeat)
            if (group.length === 0) return null
            const sum = group.reduce((s, b) => s + b.amount, 0)
            return (
              <section key={repeat} className="card">
                <div className="side-head">
                  <h2>{title}</h2>
                  <span className="group-sum">
                    <Money cents={sum} />
                    {repeat !== 'monthly' && (
                      <span className="meta">{formatMoney(perMonth(sum, repeat))} a month</span>
                    )}
                  </span>
                </div>
                <BillRows bills={group} accounts={accounts.data} categories={categories.data} />
              </section>
            )
          })}
          {mine.length === 0 && (
            <section className="card">
              <Empty>Nothing yet. Add your Claude subscription, mobile units, server…</Empty>
            </section>
          )}
        </div>
      </div>

      {adding && (
        <BillDialog
          area={area}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  )
}
