import { useEffect, useRef, useState } from 'react'
import {
  useAccounts,
  useBills,
  useCategories,
  useIncomes,
  useLoans,
  useSavings,
  useToday,
} from '../api/queries'
import type { Bill, BillRepeat, Loan, MoneyArea, Saving } from '../api/types'
import { BillDialog, BillRows, PayBillDialog } from '../components/Bills'
import { IncomeDialog, IncomeRows, NextSalary } from '../components/Incomes'
import { KeptDialog } from '../components/Kept'
import { MoveDialog } from '../components/Savings'
import { PaymentDialog } from '../components/LoanDialogs'
import { Icon } from '../components/Icon'
import { Empty, Money, QueryState, Segmented } from '../components/ui'
import { monthName, relativeDay, today } from '../lib/dates'
import { monthsAhead, perMonth } from '../lib/fixed'
import { expectedByMonth, keptTotal, potPath } from '../lib/keep'
import { MONEY_AREAS } from '../lib/labels'
import { formatMoney } from '../lib/money'
import { planItems, type PlanItem, type PlanKind } from '../lib/plan'

const KINDS: { kind: PlanKind; label: string }[] = [
  { kind: 'payment', label: 'Fixed payments' },
  { kind: 'loan', label: 'Loans' },
  { kind: 'saving', label: 'Savings' },
]

const GROUPS: { repeat: BillRepeat; title: string }[] = [
  { repeat: 'monthly', title: 'Every month' },
  { repeat: 'yearly', title: 'Every year' },
  { repeat: 'weekly', title: 'Every week' },
  { repeat: 'daily', title: 'Every day' },
]

const MONTHS = 12

/**
 * Everything I'm meant to pay or put away, what I expect to come in, and what to keep from
 * each salary: one place to prepare.
 */
export function PlanPage() {
  const bills = useBills()
  const loans = useLoans()
  const savings = useSavings()
  const accounts = useAccounts()
  const categories = useCategories()
  const incomes = useIncomes()
  const day = useToday()
  const [keeping, setKeeping] = useState<PlanItem | null>(null)
  const [adding, setAdding] = useState<'payment' | 'income' | null>(null)
  const [paying, setPaying] = useState<Bill | null>(null)
  const [saving, setSaving] = useState<Saving | null>(null)
  const [payingLoan, setPayingLoan] = useState<{
    loan: Loan
    amount: number
  } | null>(null)
  const [area, setArea] = useState<MoneyArea>('personal')
  const [index, setIndex] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const container = strip.current
    const selected = container?.children[index]
    if (!container || !(selected instanceof HTMLElement)) return
    const relative = selected.getBoundingClientRect().left - container.getBoundingClientRect().left
    if (relative < 0 || relative + selected.offsetWidth > container.clientWidth) {
      container.scrollLeft += relative - (container.clientWidth - selected.offsetWidth) / 2
    }
  }, [index])

  if (
    !bills.data ||
    !loans.data ||
    !savings.data ||
    !accounts.data ||
    !categories.data ||
    !incomes.data
  ) {
    return <QueryState queries={[bills, loans, savings, accounts, categories, incomes]} />
  }

  const now = today()
  const data = { bills: bills.data, loans: loans.data, savings: savings.data }
  const personal = area === 'personal'
  const byMonth = planItems(data, area, MONTHS)
  const totals = byMonth.map((items) => items.reduce((s, x) => s + x.amount, 0))
  // What the pots don't cover yet. Only the next one of each has a pot, so mostly this month.
  const uncovered = byMonth.map((items) => items.reduce((s, x) => s + x.amount - x.kept, 0))
  // Expected income is personal. This month has only what is still to come.
  const expected = expectedByMonth(personal ? incomes.data : [], MONTHS)
  const showIncome = personal && incomes.data.length > 0
  const over = expected.map((income, i) => income - uncovered[i])
  const mine = bills.data.filter((b) => b.area === area)
  const items = [...byMonth[index]].sort(
    (a, b) => a.day.localeCompare(b.day) || a.kind.localeCompare(b.kind),
  )
  const month = monthsAhead([], MONTHS)[index].month
  const days = [...new Set(items.map((x) => x.day))]

  return (
    <>
      <header className="page-head">
        <h1>Plan</h1>
        <Segmented label="Area" value={area} options={MONEY_AREAS} onChange={setArea} />
      </header>

      {personal && day.data && (
        <div className="stat-row have">
          <section className="card stat">
            <span className="meta">Really free</span>
            <span className="big">
              <Money cents={day.data.personal.balance - keptTotal(data)} />
            </span>
          </section>
          <section className="card stat">
            <span className="meta">In your accounts</span>
            <span className="big">
              <Money cents={day.data.personal.balance} />
            </span>
          </section>
          <section className="card stat">
            <span className="meta">Kept for payments</span>
            <span className="big">
              <Money cents={keptTotal(data)} />
            </span>
          </section>
        </div>
      )}

      {personal && <NextSalary incomes={incomes.data} data={data} accounts={accounts.data} />}

      <div ref={strip} className="plan-months" role="group" aria-label="Month">
        {totals.map((total, i) => (
          <button key={i} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
            <span className="meta">{monthName(monthsAhead([], MONTHS)[i].month)}</span>
            <Money cents={total} />
            {showIncome && (
              <span className={over[i] < 0 ? 'meta late' : 'meta'}>
                {over[i] < 0 ? `${formatMoney(-over[i])} short` : `${formatMoney(over[i])} over`}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="columns">
        <section className="card">
          <div className="month">
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous month"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <Icon name="left" />
            </button>
            <h2>{monthName(month)}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next month"
              disabled={index === MONTHS - 1}
              onClick={() => setIndex(index + 1)}
            >
              <Icon name="right" />
            </button>
          </div>
          {items.length === 0 ? (
            <Empty>Nothing planned this month.</Empty>
          ) : (
            days.map((day) => (
              <div key={day} className="plan-day">
                <h3 className={day < now ? 'late' : ''}>
                  {day < now ? `Late, was due ${relativeDay(day)}` : relativeDay(day)}
                </h3>
                <ul className="rows">
                  {items
                    .filter((x) => x.day === day)
                    .map((x) => (
                      <li key={x.key} className="entry">
                        <span className="entry-text">
                          <span dir="auto">{x.name}</span>
                          <span className="meta">
                            <span className={`chip ${x.kind}`}>
                              {KINDS.find((k) => k.kind === x.kind)!.label}
                            </span>
                            {x.note}
                            {personal && potPath(x) && (
                              <button
                                type="button"
                                className={x.kept >= x.amount ? 'kept full' : 'kept'}
                                onClick={() => setKeeping(x)}
                              >
                                Kept {formatMoney(x.kept)} of {formatMoney(x.amount)}
                              </button>
                            )}
                          </span>
                        </span>
                        <Money cents={x.amount} />
                        {x.payable && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setPaying(x.payable!)}
                          >
                            Pay
                          </button>
                        )}
                        {x.saving && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setSaving(x.saving!)}
                          >
                            Add
                          </button>
                        )}
                        {x.loan && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setPayingLoan({ loan: x.loan!, amount: x.amount })}
                          >
                            Pay
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            ))
          )}
        </section>

        <div className="stack side">
          <section className="card">
            <h2>{monthName(month)} in total</h2>
            <ul className="rows">
              {KINDS.filter((k) => area === 'personal' || k.kind !== 'saving').map((k) => (
                <li key={k.kind} className="entry">
                  <span className="entry-text">
                    <span className={`chip ${k.kind}`}>{k.label}</span>
                  </span>
                  <Money
                    cents={items.filter((x) => x.kind === k.kind).reduce((s, x) => s + x.amount, 0)}
                  />
                </li>
              ))}
              <li className="entry">
                <strong className="entry-text">Total to prepare</strong>
                <span className="big">
                  <Money cents={totals[index]} />
                </span>
              </li>
              {showIncome && (
                <>
                  <li className="entry">
                    <span className="entry-text">
                      <span>Already kept for it</span>
                    </span>
                    <Money cents={totals[index] - uncovered[index]} />
                  </li>
                  <li className="entry">
                    <span className="entry-text">
                      <span>{index === 0 ? 'Income still expected' : 'Income expected'}</span>
                    </span>
                    <Money cents={expected[index]} />
                  </li>
                  <li className="entry">
                    <strong className="entry-text">
                      {over[index] < 0 ? 'Short by' : 'Over after everything'}
                    </strong>
                    <strong className={over[index] < 0 ? 'late' : ''}>
                      <Money cents={Math.abs(over[index])} />
                    </strong>
                  </li>
                </>
              )}
            </ul>
            {personal && keptTotal(data) > 0 && (
              <p className="meta">
                <span>
                  <Money cents={keptTotal(data)} /> kept in all, for every payment. It is in your
                  accounts but not counted as left to spend.
                </span>
              </p>
            )}
          </section>

          <section className="card">
            <div className="side-head">
              <h2>Fixed payments</h2>
              <button type="button" className="btn small" onClick={() => setAdding('payment')}>
                <Icon name="plus" size={16} /> Add
              </button>
            </div>
            {mine.length === 0 ? (
              <Empty>Add what you pay every month or year to see it here.</Empty>
            ) : (
              <p className="meta">
                On average {formatMoney(mine.reduce((s, b) => s + perMonth(b.amount, b.repeat), 0))}{' '}
                a month
              </p>
            )}
            {GROUPS.map(({ repeat, title }) => {
              const group = mine.filter((b) => b.repeat === repeat)
              if (group.length === 0) return null
              return (
                <div key={repeat} className="plan-day">
                  <h3>{title}</h3>
                  <BillRows bills={group} accounts={accounts.data} categories={categories.data} />
                </div>
              )
            })}
          </section>

          {personal && (
            <section className="card">
              <div className="side-head">
                <h2>Expected income</h2>
                <button type="button" className="btn small" onClick={() => setAdding('income')}>
                  <Icon name="plus" size={16} /> Add
                </button>
              </div>
              {incomes.data.length === 0 ? (
                <Empty>
                  Add your salary to see how much of each one to keep for your payments.
                </Empty>
              ) : (
                <IncomeRows
                  incomes={incomes.data}
                  accounts={accounts.data}
                  categories={categories.data}
                />
              )}
            </section>
          )}
        </div>
      </div>
      {keeping && <KeptDialog item={keeping} onClose={() => setKeeping(null)} />}
      {adding === 'payment' && (
        <BillDialog
          area={area}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'income' && (
        <IncomeDialog
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setAdding(null)}
        />
      )}
      {saving && (
        <MoveDialog
          saving={saving}
          kind="deposit"
          planned
          accounts={accounts.data}
          onClose={() => setSaving(null)}
        />
      )}
      {payingLoan && (
        <PaymentDialog
          loan={payingLoan.loan}
          amount={payingLoan.amount}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setPayingLoan(null)}
        />
      )}
      {paying && (
        <PayBillDialog bill={paying} accounts={accounts.data} onClose={() => setPaying(null)} />
      )}
    </>
  )
}
