import { useState } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Account, BillRepeat, Category, Income } from '../api/types'
import { dueLabel, longDay, relativeDay, shortDay, today } from '../lib/dates'
import { idOrNull } from '../lib/ids'
import { shares, type Share } from '../lib/keep'
import { BILL_REPEATS, labelOf } from '../lib/labels'
import { parseMoney, toInput } from '../lib/money'
import type { PlanData } from '../lib/plan'
import { Icon } from './Icon'
import { AmountField, DeleteButton, Dialog, Field, Form, IdOptions, Money } from './ui'

export function IncomeDialog({
  income,
  accounts,
  categories,
  onClose,
}: {
  income?: Income
  accounts: Account[]
  categories: Category[]
  onClose: () => void
}) {
  const [name, setName] = useState(income?.name ?? '')
  const [amount, setAmount] = useState(income ? toInput(income.amount) : '')
  const [repeat, setRepeat] = useState<BillRepeat>(income?.repeat ?? 'weekly')
  const [dueOn, setDueOn] = useState(income?.due_on ?? today())
  const [accountId, setAccountId] = useState(income?.account_id ?? null)
  const [categoryId, setCategoryId] = useState(income?.category_id ?? null)
  const [note, setNote] = useState(income?.note ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: object) =>
    income ? api(`/incomes/${income.id}`, 'PATCH', body) : api('/incomes', 'POST', body),
  )
  const remove = useSave(() => api(`/incomes/${income?.id}`, 'DELETE'))
  const accountChoices = accounts.filter(
    (a) => a.area === 'personal' && (!a.archived || a.id === income?.account_id),
  )
  const categoryChoices = categories.filter(
    (c) =>
      c.area === 'personal' && c.kind === 'income' && (!c.archived || c.id === income?.category_id),
  )

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 250')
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
    save.mutate(body, { onSuccess: onClose })
  }

  return (
    <Dialog title={income ? 'Edit expected income' : 'New expected income'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          income && (
            <DeleteButton
              question={`Stop expecting “${income.name}”? The income it already recorded stays.`}
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <Field label="What is it?">
          <input
            dir="auto"
            required
            maxLength={120}
            placeholder="Salary"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <AmountField
          label="Usual amount ($)"
          value={amount}
          onChange={setAmount}
          hint="The real amount is typed when you are paid."
        />
        <div className="field-row">
          <Field label="Comes">
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as BillRepeat)}>
              {BILL_REPEATS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Next date">
            <input type="date" required value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
          </Field>
        </div>
        <div className="field-row">
          <Field label="Usually goes to">
            <select
              value={accountId ?? ''}
              onChange={(e) => setAccountId(idOrNull(e.target.value))}
            >
              <IdOptions rows={accountChoices} none="I choose when paid" />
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

const partLabel = (share: Share) =>
  share.parts <= 1 ? 'all that is missing' : `1 of ${share.parts}`

const shareText = (share: Share) => (
  <span className="entry-text">
    <span dir="auto">{share.item.name}</span>
    <span className="meta">
      due {relativeDay(share.item.day)} · {partLabel(share)}
    </span>
  </span>
)

/** What one salary keeps, line by line. */
function ShareRows({ asked }: { asked: Share[] }) {
  return (
    <ul className="rows shares">
      {asked.map((share) => (
        <li key={share.item.key} className="entry">
          {shareText(share)}
          <Money cents={share.amount} />
        </li>
      ))}
    </ul>
  )
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)

/**
 * I got paid: records the income, and puts aside what is kept from it, in one go. Each
 * line is ticked or not: only the ticked ones are kept.
 */
export function ReceivedDialog({
  income,
  asked,
  accounts,
  onClose,
}: {
  income: Income
  asked: Share[]
  accounts: Account[]
  onClose: () => void
}) {
  const choices = accounts.filter((a) => a.area === 'personal' && !a.archived)
  const usual = choices.find((a) => a.id === income.account_id) ?? choices[0]
  const [amount, setAmount] = useState(toInput(income.amount))
  const [accountId, setAccountId] = useState(usual?.id)
  const [receivedOn, setReceivedOn] = useState(today())
  // The lines I'm not keeping this time, by the item's key.
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [problem, setProblem] = useState<string | null>(null)

  const received = useSave((body: object) => api(`/incomes/${income.id}/received`, 'POST', body))
  const kept = asked.filter((share) => !off.has(share.item.key))
  const keeping = sum(kept.map((share) => share.amount))
  const free = (parseMoney(amount) ?? 0) - keeping

  const toggle = (key: string) => {
    const next = new Set(off)
    if (!next.delete(key)) next.add(key)
    setOff(next)
  }

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type the amount you were paid, like 250')
    if (accountId === undefined) return setProblem('Add a personal account first')
    setProblem(null)
    const keeps = kept.map(({ item, amount }) => ({
      bill_id: item.payable?.id,
      loan_id: item.loan?.id,
      saving_id: item.saving?.id,
      amount,
    }))
    received.mutate(
      {
        due_on: income.due_on,
        amount: cents,
        account_id: accountId,
        received_on: receivedOn,
        keeps,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog title={`Paid: ${income.name}`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="I got paid"
        pending={received.isPending}
        error={problem ?? received.error?.message}
      >
        <p className="hint">
          The one for {longDay(income.due_on)}. It is recorded as income, and the next one is
          expected {labelOf(BILL_REPEATS, income.repeat).toLowerCase().replace('every', 'a')} later.
        </p>
        <AmountField label="Amount you got ($)" value={amount} onChange={setAmount} />
        <div className="field-row">
          <Field label="Goes to">
            <select value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value))}>
              <IdOptions rows={choices} />
            </select>
          </Field>
          <Field label="Date">
            <input
              type="date"
              required
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
            />
          </Field>
        </div>
        {asked.length > 0 && (
          <>
            <p className="hint">
              Tick what you keep from it. Kept money stays in your account, but stops counting as
              left to spend. What you leave unticked is asked for again next time.
            </p>
            <ul className="rows shares">
              {asked.map((share) => (
                <li key={share.item.key}>
                  <label className="entry keep-line">
                    <input
                      type="checkbox"
                      checked={!off.has(share.item.key)}
                      onChange={() => toggle(share.item.key)}
                    />
                    {shareText(share)}
                    <Money cents={share.amount} />
                  </label>
                </li>
              ))}
            </ul>
            <div className="entry">
              <strong className="entry-text">Kept from it</strong>
              <strong>
                <Money cents={keeping} />
              </strong>
            </div>
            <div className="entry">
              <strong className="entry-text">
                {free >= 0 ? 'Free from this salary' : 'More than this salary by'}
              </strong>
              <strong className={free >= 0 ? '' : 'late'}>
                <Money cents={Math.abs(free)} />
              </strong>
            </div>
          </>
        )}
      </Form>
    </Dialog>
  )
}

/** The next expected income, what to keep from it, and what is then free. */
export function NextSalary({
  incomes,
  data,
  accounts,
}: {
  incomes: Income[]
  data: PlanData
  accounts: Account[]
}) {
  const [paid, setPaid] = useState<Income | null>(null)
  const skip = useSave((income: Income) =>
    api(`/incomes/${income.id}/skip`, 'POST', { due_on: income.due_on }),
  )
  if (incomes.length === 0) return null
  const [next, ...later] = [...incomes].sort((a, b) => a.due_on.localeCompare(b.due_on))
  const asked = shares(data, incomes, next)
  const keep = sum(asked.map((s) => s.amount))
  const free = next.amount - keep

  const expected = (income: Income) => {
    const due = dueLabel(income.due_on)
    return due.late
      ? `expected, was due ${shortDay(income.due_on)}`
      : `expected ${shortDay(income.due_on)}`
  }
  const askSkip = (income: Income) => {
    const question = `Skip ${longDay(income.due_on)}? Nothing is recorded, and the next one is expected.`
    if (window.confirm(question)) skip.mutate(income)
  }

  return (
    <section className="card salary">
      <div className="salary-head">
        <span className="entry-text">
          <strong dir="auto">{next.name}</strong>
          <span className={dueLabel(next.due_on).late ? 'meta late' : 'meta'}>
            {expected(next)}
          </span>
        </span>
        <span className="big">
          <Money cents={next.amount} />
        </span>
        <button type="button" className="btn primary" onClick={() => setPaid(next)}>
          I got paid
        </button>
        <button
          type="button"
          className="btn"
          disabled={skip.isPending}
          onClick={() => askSkip(next)}
        >
          Skip
        </button>
      </div>
      {asked.length === 0 ? (
        <p className="meta">Nothing to keep from it: everything planned is covered.</p>
      ) : (
        <>
          <div className="entry">
            <strong className="entry-text">Keep from it</strong>
            <strong>
              <Money cents={keep} />
            </strong>
          </div>
          <ShareRows asked={asked} />
          <div className="entry">
            <strong className="entry-text">
              {free >= 0 ? 'Free from this salary' : 'This salary is short by'}
            </strong>
            <strong className={free >= 0 ? '' : 'late'}>
              <Money cents={Math.abs(free)} />
            </strong>
          </div>
        </>
      )}
      {later.length > 0 && (
        <ul className="rows">
          {later.map((income) => (
            <li key={income.id} className="entry">
              <span className="entry-text">
                <span dir="auto">{income.name}</span>
                <span className={dueLabel(income.due_on).late ? 'meta late' : 'meta'}>
                  {expected(income)}
                </span>
              </span>
              <Money cents={income.amount} />
              <button type="button" className="btn small" onClick={() => setPaid(income)}>
                I got paid
              </button>
              <button
                type="button"
                className="btn small"
                disabled={skip.isPending}
                onClick={() => askSkip(income)}
              >
                Skip
              </button>
            </li>
          ))}
        </ul>
      )}
      {skip.error && <p className="late">{skip.error.message}</p>}
      {paid && (
        <ReceivedDialog
          income={paid}
          asked={shares(data, incomes, paid)}
          accounts={accounts}
          onClose={() => setPaid(null)}
        />
      )}
    </section>
  )
}

/** Expected incomes as rows: tap one to change it. */
export function IncomeRows({
  incomes,
  accounts,
  categories,
}: {
  incomes: Income[]
  accounts: Account[]
  categories: Category[]
}) {
  const [editing, setEditing] = useState<Income | null>(null)
  return (
    <>
      <ul className="rows">
        {incomes.map((income) => (
          <li key={income.id} className="task">
            <button type="button" className="task-body" onClick={() => setEditing(income)}>
              <span className="task-title" dir="auto">
                {income.name}
              </span>
              <span className="meta">
                <span>{relativeDay(income.due_on)}</span>
                <span className="with-icon">
                  <Icon name="repeat" size={13} />
                  {labelOf(BILL_REPEATS, income.repeat)}
                </span>
              </span>
            </button>
            <Money cents={income.amount} />
          </li>
        ))}
      </ul>
      {editing && (
        <IncomeDialog
          income={editing}
          accounts={accounts}
          categories={categories}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
