import { useState } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Account, Category, Loan, LoanDirection, LoanKind, MoneyArea } from '../api/types'
import { today } from '../lib/dates'
import { LOAN_KINDS, MONEY_AREAS } from '../lib/labels'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import { DeleteButton, Dialog, Field, Form, Segmented } from './ui'

const DIRECTIONS = [
  { value: 'i_owe', label: 'I owe' },
  { value: 'owed_to_me', label: 'Owed to me' },
] as const

const EXPLAIN: Record<LoanKind, Record<LoanDirection, string>> = {
  cash: {
    i_owe: 'Money I borrowed. Paying it back is not an expense.',
    owed_to_me: 'Money I lent. Getting it back is not income.',
  },
  bill: {
    i_owe: 'Something I bought and have not paid. It becomes an expense when I pay.',
    owed_to_me: 'Something I sold and have not been paid for. It becomes income when they pay.',
  },
}

const numberOrNull = (value: string) => (value ? Number(value) : null)

export function LoanDialog({
  loan,
  area: startArea,
  accounts,
  onClose,
}: {
  loan?: Loan
  area: MoneyArea
  accounts: Account[]
  onClose: () => void
}) {
  const [area, setArea] = useState(loan?.area ?? startArea)
  const [direction, setDirection] = useState<LoanDirection>(loan?.direction ?? 'i_owe')
  const [kind, setKind] = useState<LoanKind>(loan?.kind ?? 'cash')
  const [counterparty, setCounterparty] = useState(loan?.counterparty ?? '')
  const [amount, setAmount] = useState(loan ? toInput(loan.amount) : '')
  const [startedOn, setStartedOn] = useState(loan?.started_on ?? today())
  const [dueOn, setDueOn] = useState(loan?.due_on ?? '')
  const [accountId, setAccountId] = useState<number | null>(null)
  const [note, setNote] = useState(loan?.note ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: object) =>
    loan ? api(`/loans/${loan.id}`, 'PATCH', body) : api('/loans', 'POST', body),
  )
  const remove = useSave(() => api(`/loans/${loan?.id}`, 'DELETE'))
  const choices = accounts.filter((a) => a.area === area && !a.archived)

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 250')
    setProblem(null)
    const shared = {
      counterparty,
      amount: cents,
      started_on: startedOn,
      due_on: dueOn || null,
      note: note.trim() || null,
    }
    const account = kind === 'cash' && choices.some((a) => a.id === accountId) ? accountId : null
    save.mutate(loan ? shared : { ...shared, area, direction, kind, account_id: account }, {
      onSuccess: onClose,
    })
  }

  return (
    <Dialog title={loan ? 'Edit loan' : 'New loan'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          loan && (
            <DeleteButton
              question={
                `Delete the loan with ${loan.counterparty}? ` +
                'Its payments and everything it changed in your accounts are removed too.'
              }
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        {!loan && (
          <>
            <Segmented
              label="Direction"
              value={direction}
              options={DIRECTIONS}
              onChange={setDirection}
            />
            <div className="field-row">
              <Field label="Area">
                <select value={area} onChange={(e) => setArea(e.target.value as MoneyArea)}>
                  {MONEY_AREAS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kind">
                <select value={kind} onChange={(e) => setKind(e.target.value as LoanKind)}>
                  {LOAN_KINDS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="hint">{EXPLAIN[kind][direction]}</p>
          </>
        )}
        <Field label={direction === 'i_owe' ? 'Who do I owe?' : 'Who owes me?'}>
          <input
            dir="auto"
            required
            maxLength={120}
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
          />
        </Field>
        <Field label="Amount ($)">
          <input
            className="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        {!loan && kind === 'cash' && (
          <Field
            label={direction === 'i_owe' ? 'Where did the cash go?' : 'Where did the cash come from?'}
            hint="Leave it on the first choice for an old loan that your balances already include."
          >
            <select
              value={accountId ?? ''}
              onChange={(e) => setAccountId(numberOrNull(e.target.value))}
            >
              <option value="">Don’t change my balances</option>
              {choices.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="field-row">
          <Field label="Since">
            <input
              type="date"
              required
              value={startedOn}
              onChange={(e) => setStartedOn(e.target.value)}
            />
          </Field>
          <Field label="Due (optional)">
            <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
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

export function PaymentDialog({
  loan,
  accounts,
  categories,
  amount: suggested,
  onClose,
}: {
  loan: Loan
  accounts: Account[]
  categories: Category[]
  /** What to fill in; what is left of the loan when not given. */
  amount?: number
  onClose: () => void
}) {
  const choices = accounts.filter((a) => a.area === loan.area && !a.archived)
  const categoryKind = loan.direction === 'i_owe' ? 'expense' : 'income'
  const categoryChoices = categories.filter(
    (c) => c.area === loan.area && c.kind === categoryKind && !c.archived,
  )

  const [amount, setAmount] = useState(toInput(suggested ?? loan.remaining))
  const [paidOn, setPaidOn] = useState(today())
  const [accountId, setAccountId] = useState<number | null>(choices[0]?.id ?? null)
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const save = useSave((body: object) => api(`/loans/${loan.id}/payments`, 'POST', body))
  const hasCategory = loan.kind === 'bill' && accountId !== null

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 250')
    setProblem(null)
    save.mutate(
      {
        amount: cents,
        paid_on: paidOn,
        account_id: accountId,
        category_id: hasCategory ? categoryId : null,
      },
      { onSuccess: onClose },
    )
  }

  const title =
    loan.direction === 'i_owe' ? `Pay ${loan.counterparty}` : `${loan.counterparty} paid me`
  return (
    <Dialog title={title} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save payment"
        pending={save.isPending}
        error={problem ?? save.error?.message}
      >
        <Field label="Amount ($)" hint={`${formatMoney(loan.remaining)} is left`}>
          <input
            className="amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label={loan.direction === 'i_owe' ? 'Paid from' : 'Received in'}>
          <select
            value={accountId ?? ''}
            onChange={(e) => setAccountId(numberOrNull(e.target.value))}
          >
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
            <option value="">Don’t change my balances</option>
          </select>
        </Field>
        {hasCategory && (
          <Field label="Category">
            <select
              value={categoryId ?? ''}
              onChange={(e) => setCategoryId(numberOrNull(e.target.value))}
            >
              <option value="">No category</option>
              {categoryChoices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Date">
          <input type="date" required value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </Field>
      </Form>
    </Dialog>
  )
}
