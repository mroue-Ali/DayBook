import { useState } from 'react'
import { useAccounts, useSavings } from '../api/queries'
import { Icon } from '../components/Icon'
import { SavingDialog, SavingList } from '../components/Savings'
import { Empty, Money, QueryState } from '../components/ui'
import { perMonth } from '../lib/fixed'

/** My money kept somewhere else: with my uncle, by myself. Never income or expense. */
export function SavingsPage() {
  const savings = useSavings()
  const accounts = useAccounts()
  const [adding, setAdding] = useState(false)

  if (!savings.data || !accounts.data) return <QueryState queries={[savings, accounts]} />
  const rows = savings.data
  const shown = rows.filter((s) => !s.hidden)
  const surprises = rows.length - shown.length
  const planned = rows.reduce(
    (sum, s) =>
      s.plan_amount && s.repeat !== 'none' ? sum + perMonth(s.plan_amount, s.repeat) : sum,
    0,
  )

  return (
    <>
      <header className="page-head">
        <h1>Savings</h1>
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> New saving
        </button>
      </header>

      <div className="stat-row">
        <section className="card stat">
          <span className="meta">Saved{surprises > 0 ? ' (without the hidden ones)' : ''}</span>
          <span className="big">
            <Money cents={shown.reduce((sum, s) => sum + s.balance, 0)} />
          </span>
        </section>
        <section className="card stat">
          <span className="meta">The plans put in each month</span>
          <span className="big">
            <Money cents={planned} />
          </span>
        </section>
        {surprises > 0 && (
          <section className="card stat">
            <span className="meta">Surprises waiting</span>
            <span className="big">{surprises}</span>
          </section>
        )}
      </div>

      <section className="card">
        {rows.length === 0 ? (
          <Empty>
            Start one: $44 every week with your uncle, or whatever you like whenever you like.
          </Empty>
        ) : (
          <SavingList savings={rows} accounts={accounts.data} />
        )}
      </section>

      {adding && <SavingDialog onClose={() => setAdding(false)} />}
    </>
  )
}
