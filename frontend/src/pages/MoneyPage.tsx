import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import {
  useAccounts,
  useBills,
  useCategories,
  useSavings,
  useSummary,
  useTransactions,
} from '../api/queries'
import type { MoneyArea, Transaction } from '../api/types'
import { BillDialog, BillRows } from '../components/Bills'
import { EntryDialog } from '../components/EntryDialog'
import { Icon } from '../components/Icon'
import { SavingDialog, SavingList } from '../components/Savings'
import { Empty, Money, QueryState, Segmented, Stat } from '../components/ui'
import { monthName, relativeDay, shiftMonth, today } from '../lib/dates'
import { ACCOUNT_TYPES, MONEY_AREAS, describeEntry, labelOf } from '../lib/labels'

export function MoneyPage() {
  const { area } = useParams()
  if (area !== 'personal' && area !== 'business') return <Navigate to="/money/personal" replace />
  return <AreaMoney key={area} area={area} />
}

function groupByDay(rows: Transaction[]): [string, Transaction[]][] {
  const days = new Map<string, Transaction[]>()
  for (const row of rows) {
    const day = days.get(row.occurred_on)
    if (day) day.push(row)
    else days.set(row.occurred_on, [row])
  }
  return [...days]
}

function AreaMoney({ area }: { area: MoneyArea }) {
  const navigate = useNavigate()
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)
  const [adding, setAdding] = useState<'bill' | 'saving' | null>(null)

  const accounts = useAccounts()
  const categories = useCategories()
  const summary = useSummary(area, month)
  const entries = useTransactions(area, month)
  const bills = useBills()
  const savings = useSavings()

  const head = (
    <header className="page-head">
      <h1>Money</h1>
      <Segmented
        label="Area"
        value={area}
        options={MONEY_AREAS}
        onChange={(next) => navigate(`/money/${next}`)}
      />
      <button
        type="button"
        className="btn primary"
        onClick={() => setEditing('new')}
        disabled={!accounts.data || !categories.data}
      >
        <Icon name="plus" size={18} /> Add entry
      </button>
    </header>
  )

  if (!accounts.data || !categories.data) {
    return (
      <>
        {head}
        <QueryState queries={[accounts, categories]} />
      </>
    )
  }

  // An archived account stays visible if editing an old entry left money in it.
  const shown = accounts.data.filter((a) => a.area === area && (!a.archived || a.balance !== 0))
  const areaBills = (bills.data ?? []).filter((b) => b.area === area)
  // What made an entry that wasn't typed in by hand, and so where it is changed.
  const ownerPage = (row: Transaction) =>
    row.loan_id ? '/loans' : row.project_name ? '/freelance' : null
  return (
    <>
      {head}
      <section className="accounts" aria-label="Accounts">
        {shown.map((account) => (
          <div key={account.id} className="card account">
            <span dir="auto">{account.name}</span>
            <span className="big">
              <Money cents={account.balance} />
            </span>
            <span className="meta">{labelOf(ACCOUNT_TYPES, account.type)}</span>
          </div>
        ))}
        <Link className="card account add" to="/settings">
          Add or edit accounts
        </Link>
      </section>

      <div className="columns money-columns">
      <section className="card">
        <div className="month">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous month"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <Icon name="left" />
          </button>
          <h2>{monthName(month)}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next month"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <Icon name="right" />
          </button>
        </div>
        {summary.data && (
          <div className="stats">
            <Stat label="Income">
              <Money cents={summary.data.income} tone="in" />
            </Stat>
            <Stat label="Expenses">
              <Money cents={summary.data.expense} tone="out" />
            </Stat>
            <Stat label="Left over">
              <Money cents={summary.data.income - summary.data.expense} />
            </Stat>
          </div>
        )}
        {!entries.data ? (
          <QueryState queries={[entries, summary]} />
        ) : entries.data.length === 0 ? (
          <Empty>No entries in {monthName(month)}.</Empty>
        ) : (
          groupByDay(entries.data).map(([day, rows]) => (
            <div key={day}>
              <h3>{relativeDay(day)}</h3>
              <ul className="rows">
                {rows.map((row) => {
                  const view = describeEntry(row, area)
                  const text = (
                    <>
                      <span className="entry-text">
                        <span dir="auto">{view.title}</span>
                        <span className="meta">{view.detail}</span>
                      </span>
                      <Money cents={row.amount} tone={view.tone} />
                    </>
                  )
                  const page = ownerPage(row)
                  return (
                    <li key={row.id}>
                      {row.saving_name ? (
                        // Changed from its saving, in the Savings card on this page.
                        <div className="entry">{text}</div>
                      ) : (
                        <button
                          type="button"
                          className="entry"
                          onClick={() => (page ? navigate(page) : setEditing(row))}
                        >
                          {text}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      <div className="stack side">
        <section className="card">
          <div className="side-head">
            <h2>Fixed payments</h2>
            <button type="button" className="link-btn" onClick={() => setAdding('bill')}>
              Add
            </button>
          </div>
          {!bills.data ? (
            <QueryState queries={[bills]} />
          ) : areaBills.length === 0 ? (
            <Empty>Payments that come back, like the phone every month.</Empty>
          ) : (
            <BillRows bills={areaBills} accounts={accounts.data} categories={categories.data} />
          )}
        </section>
        {area === 'personal' && (
          <section className="card">
            <div className="side-head">
              <h2>Savings</h2>
              <button type="button" className="link-btn" onClick={() => setAdding('saving')}>
                Add
              </button>
            </div>
            {!savings.data ? (
              <QueryState queries={[savings]} />
            ) : savings.data.length === 0 ? (
              <Empty>Money of yours that someone else keeps for you.</Empty>
            ) : (
              <>
                <span className="big">
                  <Money cents={savings.data.reduce((sum, s) => sum + (s.hidden ? 0 : s.balance), 0)} />
                </span>
                <SavingList savings={savings.data} accounts={accounts.data} />
              </>
            )}
          </section>
        )}
      </div>
      </div>

      {adding === 'bill' && (
        <BillDialog
          area={area}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'saving' && <SavingDialog onClose={() => setAdding(null)} />}
      {editing && (
        <EntryDialog
          area={area}
          entry={editing === 'new' ? undefined : editing}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
