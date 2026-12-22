import { useState } from 'react'
import type { Loan } from '../api/types'
import { relativeDay, monthName } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { loanSchedule } from '../lib/plan'
import { Empty, Money } from './ui'

/** Month by month: how much to pay on each chosen loan to clear it by its due date. */
export function LoanPlan({ loans }: { loans: Loan[] }) {
  const planned = loans
    .filter((l) => l.direction === 'i_owe' && !l.settled && l.due_on)
    .map((loan) => ({ loan, payments: loanSchedule(loan) }))
    .filter((p) => p.payments.length > 0)
  const [skipped, setSkipped] = useState<Set<number>>(new Set())
  const toggle = (id: number) =>
    setSkipped((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const chosen = planned.filter((p) => !skipped.has(p.loan.id))
  const months = [
    ...new Set(chosen.flatMap((p) => p.payments.map((x) => x.day.slice(0, 7)))),
  ].sort()
  const inMonth = (p: (typeof planned)[number], month: string) =>
    p.payments.find((x) => x.day.startsWith(month))

  return (
    <section className="card">
      <div className="side-head">
        <h2>Payment plan</h2>
      </div>
      {planned.length === 0 ? (
        <Empty>Give a loan you owe a due date to plan its payments.</Empty>
      ) : (
        <>
          <p className="meta">
            Pick the loans to plan. Each one is split evenly up to its due date when its plan is
            set.
          </p>
          <div className="plan-picks">
            {planned.map(({ loan, payments }) => (
              <label key={loan.id} className="check">
                <input
                  type="checkbox"
                  checked={!skipped.has(loan.id)}
                  onChange={() => toggle(loan.id)}
                />
                <span dir="auto">{loan.counterparty}</span>
                <span className="meta">
                  {formatMoney(loan.remaining)} by {relativeDay(loan.due_on!)},{' '}
                  {payments.length === 1 ? '1 payment' : `${payments.length} payments`}
                </span>
              </label>
            ))}
          </div>
          {chosen.length === 0 ? (
            <Empty>No loan picked.</Empty>
          ) : (
            <div className="plan-scroll">
              <table className="plan-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    {chosen.map(({ loan }) => (
                      <th key={loan.id} dir="auto">
                        {loan.counterparty}
                      </th>
                    ))}
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((month) => (
                    <tr key={month}>
                      <th>{monthName(month)}</th>
                      {chosen.map((p) => {
                        const pay = inMonth(p, month)
                        return (
                          <td key={p.loan.id}>
                            {pay ? (
                              <>
                                <Money cents={pay.amount} />
                                <span className="meta"> by {relativeDay(pay.day)}</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                        )
                      })}
                      <td>
                        <strong>
                          <Money
                            cents={chosen.reduce((s, p) => s + (inMonth(p, month)?.amount ?? 0), 0)}
                          />
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
