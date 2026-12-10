import { useState } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Account, Bill, BillRepeat, Category, MoneyArea } from '../api/types'
import { dueLabel, longDay, today } from '../lib/dates'
import { BILL_REPEATS, MONEY_AREAS, labelOf } from '../lib/labels'
import { idOrNull } from '../lib/ids'
import { parseMoney, toInput } from '../lib/money'
import { Icon } from './Icon'
import {
  AmountField,
  DeleteButton,
  Dialog,
  Field,
  Form,
  IdOptions,
  Money,
} from './ui'

export function BillDialog({
  bill,
  area,
  accounts,
  categories,
  onClose,
}: {
  bill?: Bill
  area: MoneyArea
  accounts: Account[]
  categories: Category[]
  onClose: () => void
}) {
  const [name, setName] = useState(bill?.name ?? '')
  const [amount, setAmount] = useState(bill ? toInput(bill.amount) : '')
  const [repeat, setRepeat] = useState<BillRepeat>(bill?.repeat ?? 'monthly')
  const [dueOn, setDueOn] = useState(bill?.due_on ?? today())
  const [accountId, setAccountId] = useState(bill?.account_id ?? null)
  const [categoryId, setCategoryId] = useState(bill?.category_id ?? null)
  const [note, setNote] = useState(bill?.note ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: object) =>
    bill ? api(`/bills/${bill.id}`, 'PATCH', body) : api('/bills', 'POST', body),
  )
  const remove = useSave(() => api(`/bills/${bill?.id}`, 'DELETE'))
  const accountChoices = accounts.filter(
    (a) => a.area === area && (!a.archived || a.id === bill?.account_id),
  )
  const categoryChoices = categories.filter(
    (c) => c.area === area && c.kind === 'expense' && (!c.archived || c.id === bill?.category_id),
  )

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 10')
    setProblem(null)
    const body = {
      name,
      amount: cents,
      repeat,
      due_on: dueOn,
      account_id: accountId,
      category_id: categoryId,
      note: note.trim() || null,
    }
    save.mutate(bill ? body : { ...body, area }, { onSuccess: onClose })
  }

  return (
    <Dialog title={bill ? 'Edit fixed payment' : `New ${area} fixed payment`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          bill && (
            <DeleteButton
              question={`Stop “${bill.name}”? The expenses it already recorded stay.`}
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <Field label="What is it for?">
          <input
            dir="auto"
            required
            maxLength={120}
            placeholder="Phone"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <AmountField label="Amount ($)" value={amount} onChange={setAmount} />
        <div className="field-row">
          <Field label="Comes back">
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as BillRepeat)}>
              {BILL_REPEATS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Next date">
            <input
              type="date"
              required
              value={dueOn}
              onChange={(e) => setDueOn(e.target.value)}
            />
          </Field>
        </div>
        <div className="field-row">
          <Field label="Usually paid from">
            <select
              value={accountId ?? ''}
              onChange={(e) => setAccountId(idOrNull(e.target.value))}
            >
              <IdOptions rows={accountChoices} none="I choose when paying" />
            </select>
          </Field>
          <Field label="Category">
            <select
              value={categoryId ?? ''}
              onChange={(e) => setCategoryId(idOrNull(e.target.value))}
            >
              <IdOptions rows={categoryChoices} none="No category" />
            </select>
          </Field>
        </div>
        <Field label="Note">
          <input
            dir="auto"
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}

/** Paying records the expense and moves the fixed payment to its next date. */
export function PayBillDialog({
  bill,
  accounts,
  onClose,
}: {
  bill: Bill
  accounts: Account[]
  onClose: () => void
}) {
  const choices = accounts.filter((a) => a.area === bill.area && !a.archived)
  const usual = choices.find((a) => a.id === bill.account_id) ?? choices[0]
  const [amount, setAmount] = useState(toInput(bill.amount))
  const [accountId, setAccountId] = useState(usual?.id)
  const [paidOn, setPaidOn] = useState(today())
  const [problem, setProblem] = useState<string | null>(null)

  const pay = useSave((body: object) => api(`/bills/${bill.id}/pay`, 'POST', body))
  const skip = useSave(() => api(`/bills/${bill.id}/skip`, 'POST', { due_on: bill.due_on }))

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 10')
    if (accountId === undefined) return setProblem(`Add a ${bill.area} account first`)
    setProblem(null)
    pay.mutate(
      { due_on: bill.due_on, amount: cents, account_id: accountId, paid_on: paidOn },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog title={`Pay ${bill.name}`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Paid"
        pending={pay.isPending || skip.isPending}
        error={problem ?? pay.error?.message ?? skip.error?.message}
        aside={
          <button
            type="button"
            className="btn"
            disabled={pay.isPending || skip.isPending}
            onClick={() => {
              const question = `Skip ${longDay(bill.due_on)} without paying? Nothing is recorded.`
              if (window.confirm(question)) skip.mutate(undefined, { onSuccess: onClose })
            }}
          >
            Skip this one
          </button>
        }
      >
        <p className="hint">
          The one for {longDay(bill.due_on)}. It is recorded as an expense, and the next one comes{' '}
          {labelOf(BILL_REPEATS, bill.repeat).toLowerCase().replace('every', 'a')} later.
        </p>
        <AmountField label="Amount ($)" value={amount} onChange={setAmount} />
        <div className="field-row">
          <Field label="Paid from">
            <select value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value))}>
              <IdOptions rows={choices} />
            </select>
          </Field>
          <Field label="Date">
            <input
              type="date"
              required
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </Field>
        </div>
      </Form>
    </Dialog>
  )
}

/** Fixed payments as rows: tap the name to change it, "Pay" to record this one. */
export function BillRows({
  bills,
  accounts,
  categories,
  showArea,
}: {
  bills: Bill[]
  accounts: Account[]
  categories: Category[]
  showArea?: boolean
}) {
  const [open, setOpen] = useState<{ what: 'pay' | 'edit'; bill: Bill } | null>(null)
  const close = () => setOpen(null)
  return (
    <>
      <ul className="rows">
        {bills.map((bill) => {
          const due = dueLabel(bill.due_on)
          return (
            <li key={bill.id} className="task">
              <button
                type="button"
                className="task-body"
                onClick={() => setOpen({ what: 'edit', bill })}
              >
                <span className="task-title" dir="auto">
                  {bill.name}
                </span>
                <span className="meta">
                  {showArea && (
                    <span className={`chip ${bill.area}`}>{labelOf(MONEY_AREAS, bill.area)}</span>
                  )}
                  <span className={due.late ? 'late' : ''}>{due.text}</span>
                  <span className="with-icon">
                    <Icon name="repeat" size={13} />
                    {labelOf(BILL_REPEATS, bill.repeat)}
                  </span>
                </span>
              </button>
              <Money cents={bill.amount} />
              <button
                type="button"
                className="btn small"
                onClick={() => setOpen({ what: 'pay', bill })}
              >
                Pay
              </button>
            </li>
          )
        })}
      </ul>
      {open?.what === 'pay' && <PayBillDialog bill={open.bill} accounts={accounts} onClose={close} />}
      {open?.what === 'edit' && (
        <BillDialog
          bill={open.bill}
          area={open.bill.area}
          accounts={accounts}
          categories={categories}
          onClose={close}
        />
      )}
    </>
  )
}
