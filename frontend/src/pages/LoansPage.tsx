import { useState } from 'react'
import { api } from '../api/client'
import { useAccounts, useCategories, useLoans, useSave } from '../api/queries'
import type { Loan, MoneyArea } from '../api/types'
import { Icon } from '../components/Icon'
import { LoanDialog, PaymentDialog } from '../components/LoanDialogs'
import { LoanPlan } from '../components/LoanPlan'
import { Empty, ErrorText, Money, QueryState, Segmented } from '../components/ui'
import { dueLabel, midSentence, relativeDay } from '../lib/dates'
import { LOAN_KINDS, MONEY_AREAS, labelOf } from '../lib/labels'
import { formatMoney } from '../lib/money'
import { loanSchedule } from '../lib/plan'

const planOf = (loan: Loan) => (loan.settled ? [] : loanSchedule(loan))

const FILTERS = [{ value: 'all', label: 'All' }, ...MONEY_AREAS] as const

type Open = { what: 'new' } | { what: 'edit' | 'pay'; loan: Loan }

function LoanCard({ loan, onOpen }: { loan: Loan; onOpen: (open: Open) => void }) {
  const removePayment = useSave((id: number) => api(`/loans/${loan.id}/payments/${id}`, 'DELETE'))
  const due = loan.due_on ? dueLabel(loan.due_on) : null
  const plan = planOf(loan)
  return (
    <li className="loan">
      <div className="entry">
        <span className="entry-text">
          <strong dir="auto">{loan.counterparty}</strong>
          <span className="meta">
            <span className={`chip ${loan.area}`}>{labelOf(MONEY_AREAS, loan.area)}</span>
            {labelOf(LOAN_KINDS, loan.kind)} since {relativeDay(loan.started_on)}
            {due && !loan.settled && (
              <span className={due.late ? 'late' : ''}>
                {due.late ? due.text : `Due ${due.text.replace(/^To/, 'to')}`}
              </span>
            )}
          </span>
        </span>
        <span className="loan-left">
          <Money cents={loan.settled ? loan.amount : loan.remaining} />
          <span className="meta">
            {loan.settled ? 'Settled' : `left of ${formatMoney(loan.amount)}`}
          </span>
        </span>
      </div>
      {loan.paid > 0 && !loan.settled && (
        <progress value={loan.paid} max={loan.amount} aria-label="Paid so far" />
      )}
      {plan.length > 0 && (
        <p className="meta">
          {plan.length === 1
            ? `Pay ${formatMoney(plan[0].amount)} by the due date to cover it.`
            : `Plan: next ${formatMoney(plan[0].amount)} ${midSentence(relativeDay(plan[0].day))}, ${plan.length} payments left.`}
        </p>
      )}
      {loan.note && <p dir="auto">{loan.note}</p>}
      {loan.payments.length > 0 && (
        <details>
          <summary>
            {loan.payments.length === 1 ? '1 payment' : `${loan.payments.length} payments`}
          </summary>
          <ul className="rows">
            {loan.payments.map((payment) => (
              <li key={payment.id} className="entry">
                <span className="entry-text">
                  {relativeDay(payment.paid_on)}
                  <span className="meta">{payment.account_name ?? 'Outside my accounts'}</span>
                </span>
                <Money cents={payment.amount} />
                <button
                  type="button"
                  className="link-btn"
                  disabled={removePayment.isPending}
                  onClick={() => {
                    const question = `Remove this ${formatMoney(payment.amount)} payment? Its money goes back.`
                    if (window.confirm(question)) removePayment.mutate(payment.id)
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <ErrorText message={removePayment.error?.message} />
        </details>
      )}
      <div className="loan-actions">
        {!loan.settled && (
          <button type="button" className="btn" onClick={() => onOpen({ what: 'pay', loan })}>
            {loan.direction === 'i_owe' ? 'Pay' : 'Record a payment'}
          </button>
        )}
        <button type="button" className="link-btn" onClick={() => onOpen({ what: 'edit', loan })}>
          Edit
        </button>
      </div>
    </li>
  )
}

export function LoansPage() {
  const [filter, setFilter] = useState<'all' | MoneyArea>('all')
  const [open, setOpen] = useState<Open | null>(null)
  const loans = useLoans()
  const accounts = useAccounts()
  const categories = useCategories()

  const ready = loans.data && accounts.data && categories.data
  const rows = (loans.data ?? []).filter((l) => filter === 'all' || l.area === filter)
  const settled = rows.filter((l) => l.settled)
  const close = () => setOpen(null)

  return (
    <>
      <header className="page-head">
        <h1>Loans</h1>
        <Segmented label="Area" value={filter} options={FILTERS} onChange={setFilter} />
        <button
          type="button"
          className="btn primary"
          disabled={!ready}
          onClick={() => setOpen({ what: 'new' })}
        >
          <Icon name="plus" size={18} /> Add loan
        </button>
      </header>
      {!ready ? (
        <QueryState queries={[loans, accounts, categories]} />
      ) : (
        <>
          <div className="columns even">
            {(['i_owe', 'owed_to_me'] as const).map((direction) => {
              const side = rows.filter((l) => l.direction === direction && !l.settled)
              return (
                <section key={direction} className="card">
                  <div className="side-head">
                    <h2>{direction === 'i_owe' ? 'I owe' : 'Owed to me'}</h2>
                    <span className="big">
                      <Money cents={side.reduce((sum, l) => sum + l.remaining, 0)} />
                    </span>
                  </div>
                  {side.length === 0 ? (
                    <Empty>{direction === 'i_owe' ? 'I owe nobody.' : 'Nobody owes me.'}</Empty>
                  ) : (
                    <ul className="rows">
                      {side.map((loan) => (
                        <LoanCard key={loan.id} loan={loan} onOpen={setOpen} />
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
          <LoanPlan loans={rows} />
          {settled.length > 0 && (
            <details className="card">
              <summary>Settled ({settled.length})</summary>
              <ul className="rows">
                {settled.map((loan) => (
                  <LoanCard key={loan.id} loan={loan} onOpen={setOpen} />
                ))}
              </ul>
            </details>
          )}
          {open?.what === 'pay' && (
            <PaymentDialog
              loan={open.loan}
              accounts={accounts.data}
              categories={categories.data}
              onClose={close}
            />
          )}
          {(open?.what === 'new' || open?.what === 'edit') && (
            <LoanDialog
              loan={open.what === 'edit' ? open.loan : undefined}
              area={filter === 'all' ? 'personal' : filter}
              accounts={accounts.data}
              onClose={close}
            />
          )}
        </>
      )}
    </>
  )
}
