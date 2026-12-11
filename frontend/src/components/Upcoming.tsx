import { useState } from 'react'
import { Link } from 'react-router'
import type { Account, Bill, Category, Loan, Saving, Today } from '../api/types'
import { dueLabel } from '../lib/dates'
import { MONEY_AREAS, labelOf } from '../lib/labels'
import { BillDialog, PayBillDialog } from './Bills'
import { Icon } from './Icon'
import { PaymentDialog } from './LoanDialogs'
import { MoveDialog } from './Savings'
import { Money } from './ui'

type Action = { bill: Bill; edit?: boolean } | { saving: Saving } | { loan: Loan }

export function Upcoming({
  data,
  accounts,
  categories,
}: {
  data: Today
  accounts: Account[]
  categories: Category[]
}) {
  const [open, setOpen] = useState<Action | null>(null)
  const close = () => setOpen(null)
  const items = [
    ...data.bills_due.map((bill) => ({
      key: 'b' + bill.id,
      date: bill.due_on,
      name: bill.name,
      amount: bill.amount,
      detail: labelOf(MONEY_AREAS, bill.area),
      action: 'Pay',
      target: { bill },
    })),
    ...data.savings_due.map((saving) => ({
      key: 's' + saving.id,
      date: saving.due_on ?? data.date,
      name: saving.name,
      amount: saving.plan_amount ?? 0,
      detail: 'Saving',
      action: 'Add',
      target: { saving },
    })),
    ...data.loans_due.map((loan) => ({
      key: 'l' + loan.id,
      date: loan.due_on ?? data.date,
      name: loan.counterparty,
      amount: loan.remaining,
      detail: loan.direction === 'i_owe' ? 'I owe' : 'Owed to me',
      action: loan.direction === 'i_owe' ? 'Pay' : 'Collect',
      target: { loan },
    })),
  ].sort((a, b) => a.date.localeCompare(b.date))

  return (
    <section className="card upcoming">
      <div className="side-head">
        <h2>Due soon</h2>
        <Link className="text-link" to="/plan">
          View plan <Icon name="arrow" size={16} />
        </Link>
      </div>
      {items.length === 0 ? (
        <div className="quiet">
          <Icon name="check" />
          No payments due in the next 7 days.
        </div>
      ) : (
        <ul className="rows">
          {items.map(({ key, date, name, amount, detail, action, target }) => {
            const due = dueLabel(date, data.date)
            return (
              <li key={key} className="task">
                <button
                  type="button"
                  className="task-body"
                  onClick={() => setOpen('bill' in target ? { ...target, edit: true } : target)}
                >
                  <strong dir="auto" className="task-title">
                    {name}
                  </strong>
                  <span className="meta">
                    <span className={due.late ? 'late' : ''}>{due.text}</span> · {detail}
                  </span>
                </button>
                <Money cents={amount} />
                <button
                  type="button"
                  className="btn small"
                  aria-label={`${action} ${name}`}
                  onClick={() => setOpen(target)}
                >
                  {action}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open &&
        'bill' in open &&
        (open.edit ? (
          <BillDialog
            area={open.bill.area}
            bill={open.bill}
            accounts={accounts}
            categories={categories}
            onClose={close}
          />
        ) : (
          <PayBillDialog bill={open.bill} accounts={accounts} onClose={close} />
        ))}
      {open && 'saving' in open && (
        <MoveDialog saving={open.saving} kind="deposit" accounts={accounts} onClose={close} />
      )}
      {open && 'loan' in open && (
        <PaymentDialog
          loan={open.loan}
          accounts={accounts}
          categories={categories}
          onClose={close}
        />
      )}
    </section>
  )
}
