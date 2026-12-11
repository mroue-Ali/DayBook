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
import { Activity } from '../components/Activity'
import { BillDialog, BillRows } from '../components/Bills'
import { EntryDialog } from '../components/EntryDialog'
import { Icon } from '../components/Icon'
import { SavingDialog, SavingList } from '../components/Savings'
import { Spending } from '../components/Spending'
import { Empty, Money, QueryState, Segmented } from '../components/ui'
import { monthName, relativeDay, shiftMonth, today } from '../lib/dates'
import { ACCOUNT_TYPES, MONEY_AREAS, labelOf } from '../lib/labels'

export function MoneyPage() {
  const { area } = useParams()
  const [month, setMonth] = useState(() => today().slice(0, 7))
  if (area !== 'personal' && area !== 'business') return <Navigate to="/money/personal" replace />
  return <AreaMoney key={area} area={area} month={month} setMonth={setMonth} />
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

function AreaMoney({
  area,
  month,
  setMonth,
}: {
  area: MoneyArea
  month: string
  setMonth: (month: string) => void
}) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)
  const [adding, setAdding] = useState<'bill' | 'saving' | null>(null)

  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('all')
  const [accountId, setAccountId] = useState<number | null>(null)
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
  const account = shown.find((a) => a.id === accountId)
  const term = search.trim().toLowerCase()
  const filtered = (entries.data ?? []).filter((row) => {
    if (account && row.account_id !== account.id && row.transfer_account_id !== account.id)
      return false
    if (kind !== 'all' && row.kind !== kind) return false
    if (!term) return true
    return [
      row.note,
      row.category_name,
      row.account_name,
      row.transfer_account_name,
      row.saving_name,
      row.project_name,
      row.loan_counterparty,
    ].some((value) => value?.toLowerCase().includes(term))
  })

  return (
    <>
      {head}
      <section className="card monthly-summary">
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
        {summary.data ? (
          <div className="money-totals">
            <div>
              <span className="meta">Current balance</span>
              <Money cents={summary.data.balance} />
            </div>
            <div>
              <span className="meta">Income</span>
              <Money cents={summary.data.income} tone="in" />
            </div>
            <div>
              <span className="meta">Expenses</span>
              <Money cents={summary.data.expense} tone="out" />
            </div>
            <div>
              <span className="meta">Net income</span>
              <Money cents={summary.data.income - summary.data.expense} />
            </div>
          </div>
        ) : (
          <QueryState queries={[summary]} />
        )}
      </section>

      <div className="columns money-columns">
        <section className="card ledger">
          <div className="side-head">
            <h2>Transactions</h2>
            {month !== today().slice(0, 7) && (
              <button
                type="button"
                className="link-btn"
                onClick={() => setMonth(today().slice(0, 7))}
              >
                This month
              </button>
            )}
          </div>
          <div className="filters">
            <label className="search">
              <Icon name="search" size={18} />
              <input
                type="search"
                aria-label="Search transactions"
                placeholder="Search transactions"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              aria-label="Transaction type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expenses</option>
              <option value="transfer">Transfers</option>
              <option value="loan_in">Loan in</option>
              <option value="loan_out">Loan out</option>
              <option value="saving_out">Saved</option>
              <option value="saving_in">Withdrawn</option>
            </select>
          </div>
          {account && (
            <button type="button" className="account-filter" onClick={() => setAccountId(null)}>
              <bdi>{account.name}</bdi> <Icon name="close" size={15} />
            </button>
          )}
          {!entries.data ? (
            <QueryState queries={[entries]} />
          ) : entries.data.length === 0 ? (
            <Empty>No entries in {monthName(month)}.</Empty>
          ) : !filtered.length ? (
            <div className="empty">
              No matches.{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setKind('all')
                  setSearch('')
                  setAccountId(null)
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            groupByDay(filtered).map(([day, rows]) => (
              <div key={day}>
                <h3>{relativeDay(day)}</h3>
                <Activity rows={rows} area={area} onEdit={setEditing} />
              </div>
            ))
          )}
        </section>

        <div className="stack side">
          <section className="card accounts">
            <div className="side-head">
              <h2>Accounts</h2>
              <Link className="text-link" to={`/settings?area=${area}`}>
                Manage <Icon name="arrow" size={16} />
              </Link>
            </div>
            <ul className="rows">
              {shown.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className="entry"
                    aria-pressed={account?.id === a.id}
                    onClick={() => setAccountId(a.id === accountId ? null : a.id)}
                  >
                    <span className="symbol">
                      <Icon name={a.type === 'wallet' || a.type === 'other' ? 'money' : a.type} />
                    </span>
                    <span className="entry-text">
                      <strong dir="auto">{a.name}</strong>
                      <span className="meta">{labelOf(ACCOUNT_TYPES, a.type)}</span>
                    </span>
                    <Money cents={a.balance} />
                  </button>
                </li>
              ))}
            </ul>
            {!shown.length && (
              <Link className="text-link" to={`/settings?area=${area}`}>
                Add your first account
              </Link>
            )}
          </section>
          {entries.data && <Spending rows={entries.data} />}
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
                <Empty>Track money you set aside and any planned deposits.</Empty>
              ) : (
                <>
                  <span className="big">
                    <Money
                      cents={savings.data.reduce((sum, s) => sum + (s.hidden ? 0 : s.balance), 0)}
                    />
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
          defaultAccountId={account && !account.archived ? account.id : undefined}
          onCreated={(_, day) => {
            setMonth(day.slice(0, 7))
            setSearch('')
            setKind('all')
            setAccountId(null)
          }}
          entry={editing === 'new' ? undefined : editing}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
