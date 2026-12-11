import { useState } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Account, MoveKind, Repeat, Saving } from '../api/types'
import { dueLabel, midSentence, relativeDay, today } from '../lib/dates'
import { PLAN_REPEATS, labelOf } from '../lib/labels'
import { idOrNull } from '../lib/ids'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import { AmountField, DeleteButton, Dialog, ErrorText, Field, Form, IdOptions, Money } from './ui'

/** "$30.00 every week" */
const planText = (saving: Saving) =>
  `${formatMoney(saving.plan_amount ?? 0)} ${labelOf(PLAN_REPEATS, saving.repeat).toLowerCase()}`

export function SavingDialog({ saving, onClose }: { saving?: Saving; onClose: () => void }) {
  const [name, setName] = useState(saving?.name ?? '')
  const [repeat, setRepeat] = useState<Repeat>(saving?.repeat ?? 'none')
  const [amount, setAmount] = useState(saving?.plan_amount ? toInput(saving.plan_amount) : '')
  const [dueOn, setDueOn] = useState(saving?.due_on ?? today())
  const [note, setNote] = useState(saving?.note ?? '')
  const [locked, setLocked] = useState(saving?.locked ?? false)
  const [hidden, setHidden] = useState(saving?.hidden ?? false)
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: object) =>
    saving ? api(`/savings/${saving.id}`, 'PATCH', body) : api('/savings', 'POST', body),
  )
  const remove = useSave(() => api(`/savings/${saving?.id}`, 'DELETE'))
  const planned = repeat !== 'none'

  const submit = () => {
    const cents = planned ? parseMoney(amount) : null
    if (planned && !cents) return setProblem('Type how much each time, like 30')
    setProblem(null)
    save.mutate(
      {
        name,
        repeat,
        plan_amount: cents,
        due_on: planned ? dueOn : null,
        note: note.trim() || null,
        locked,
        hidden,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog title={saving ? 'Edit saving' : 'New saving'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          saving && (
            <DeleteButton
              question={
                `Delete the saving “${saving.name}”? Its history is removed, ` +
                'and what it took from your accounts goes back to them.'
              }
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <Field label="Who keeps it, or what is it for?">
          <input
            dir="auto"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Plan"
          hint="With a plan, Today reminds you. You can always add more, or at any other time."
        >
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
            {PLAN_REPEATS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        {planned && (
          <div className="field-row">
            <AmountField label="Each time ($)" value={amount} onChange={setAmount} />
            <Field label="Next date">
              <input
                type="date"
                required
                value={dueOn}
                onChange={(e) => setDueOn(e.target.value)}
              />
            </Field>
          </div>
        )}
        <Field label="Note">
          <input
            dir="auto"
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <label className="check">
          <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
          Locked: money only goes in, I can’t take it back
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Hidden: don’t show me how much is there, surprise me
        </label>
      </Form>
    </Dialog>
  )
}

/** Put money in, or take it back. Neither is an expense or income: the money stays mine. */
export function MoveDialog({
  saving,
  kind,
  accounts,
  onClose,
}: {
  saving: Saving
  kind: MoveKind
  accounts: Account[]
  onClose: () => void
}) {
  const deposit = kind === 'deposit'
  const choices = accounts.filter((a) => a.area === 'personal' && !a.archived)
  const [amount, setAmount] = useState(
    deposit && saving.plan_amount ? toInput(saving.plan_amount) : '',
  )
  const [accountId, setAccountId] = useState<number | null>(choices[0]?.id ?? null)
  const [movedOn, setMovedOn] = useState(today())
  // The plan's next one by default when it is due; an earlier one is taken as extra.
  const [planned, setPlanned] = useState(saving.due_on !== null && saving.due_on <= today())
  const [problem, setProblem] = useState<string | null>(null)
  const save = useSave((body: object) => api(`/savings/${saving.id}/moves`, 'POST', body))

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 30')
    setProblem(null)
    save.mutate(
      {
        kind,
        amount: cents,
        moved_on: movedOn,
        account_id: accountId,
        planned_for: deposit && planned ? saving.due_on : null,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog
      title={deposit ? `Add to ${saving.name}` : `Take back from ${saving.name}`}
      onClose={onClose}
    >
      <Form
        onSubmit={submit}
        submitLabel={deposit ? 'Add' : 'Take back'}
        pending={save.isPending}
        error={problem ?? save.error?.message}
      >
        <AmountField
          label="Amount ($)"
          value={amount}
          onChange={setAmount}
          hint={saving.hidden ? undefined : `${formatMoney(saving.balance)} is saved there now`}
        />
        <div className="field-row">
          <Field label={deposit ? 'Taken from' : 'Goes into'}>
            <select
              value={accountId ?? ''}
              onChange={(e) => setAccountId(idOrNull(e.target.value))}
            >
              <IdOptions rows={choices} />
              <option value="">Don’t change my balances</option>
            </select>
          </Field>
          <Field label="Date">
            <input
              type="date"
              required
              value={movedOn}
              onChange={(e) => setMovedOn(e.target.value)}
            />
          </Field>
        </div>
        {deposit && saving.due_on && (
          <label className="check">
            <input
              type="checkbox"
              checked={planned}
              onChange={(e) => setPlanned(e.target.checked)}
            />
            This is the planned one for {midSentence(relativeDay(saving.due_on))}
          </label>
        )}
      </Form>
    </Dialog>
  )
}

type Open = { what: 'edit' | MoveKind; saving: Saving }

function SavingCard({ saving, onOpen }: { saving: Saving; onOpen: (open: Open) => void }) {
  const removeMove = useSave((id: number) => api(`/savings/${saving.id}/moves/${id}`, 'DELETE'))
  const due = saving.due_on ? dueLabel(saving.due_on) : null
  return (
    <li className="loan">
      <div className="entry">
        <span className="entry-text">
          <strong dir="auto">{saving.name}</strong>
          <span className="meta">
            {saving.locked && <span className="chip">Locked</span>}
            {due ? planText(saving) : 'No schedule'}
            {due && (
              <span className={due.late ? 'late' : ''}>
                {due.late ? due.text : `Next ${midSentence(due.text)}`}
              </span>
            )}
          </span>
        </span>
        <span className="loan-left">
          {saving.hidden ? <strong>Surprise</strong> : <Money cents={saving.balance} />}
          <span className="meta">{saving.hidden ? 'hidden until you show it' : 'saved'}</span>
        </span>
      </div>
      {saving.note && <p dir="auto">{saving.note}</p>}
      {saving.moves.length > 0 && (
        <details>
          <summary>History ({saving.moves.length})</summary>
          <ul className="rows">
            {[...saving.moves].reverse().map((move) => (
              <li key={move.id} className="entry">
                <span className="entry-text">
                  {relativeDay(move.moved_on)}
                  <span className="meta">{move.account_name ?? 'Outside my accounts'}</span>
                </span>
                {saving.hidden ? (
                  <span className="meta">{move.kind === 'deposit' ? 'Added' : 'Taken back'}</span>
                ) : (
                  <Money cents={move.amount} tone={move.kind === 'deposit' ? 'in' : 'out'} />
                )}
                <button
                  type="button"
                  className="link-btn"
                  disabled={removeMove.isPending}
                  onClick={() => {
                    const what = saving.hidden ? 'this' : `this ${formatMoney(move.amount)}`
                    const question = `Remove ${what}? Your accounts go back to how they were.`
                    if (window.confirm(question)) removeMove.mutate(move.id)
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <ErrorText message={removeMove.error?.message} />
        </details>
      )}
      <div className="loan-actions">
        <button
          type="button"
          className="btn small"
          onClick={() => onOpen({ what: 'deposit', saving })}
        >
          Add money
        </button>
        {saving.balance > 0 && !saving.locked && (
          <button
            type="button"
            className="btn small"
            onClick={() => onOpen({ what: 'withdrawal', saving })}
          >
            Take back
          </button>
        )}
        <button type="button" className="link-btn" onClick={() => onOpen({ what: 'edit', saving })}>
          Edit
        </button>
      </div>
    </li>
  )
}

/** Every saving with its total, history and buttons. */
export function SavingList({ savings, accounts }: { savings: Saving[]; accounts: Account[] }) {
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  return (
    <>
      <ul className="rows">
        {savings.map((saving) => (
          <SavingCard key={saving.id} saving={saving} onOpen={setOpen} />
        ))}
      </ul>
      {open?.what === 'edit' && <SavingDialog saving={open.saving} onClose={close} />}
      {open && open.what !== 'edit' && (
        <MoveDialog saving={open.saving} kind={open.what} accounts={accounts} onClose={close} />
      )}
    </>
  )
}

/** Planned savings that are due, for Today: one tap opens "add" with the plan filled in. */
export function SavingDueRows({ savings, accounts }: { savings: Saving[]; accounts: Account[] }) {
  const [open, setOpen] = useState<Saving | null>(null)
  return (
    <>
      <ul className="rows">
        {savings.map((saving) => {
          const due = dueLabel(saving.due_on ?? today())
          return (
            <li key={saving.id} className="task">
              <span className="task-body">
                <span className="task-title" dir="auto">
                  {saving.name}
                </span>
                <span className="meta">
                  <span className="chip saving">Saving</span>
                  <span className={due.late ? 'late' : ''}>{due.text}</span>
                </span>
              </span>
              <Money cents={saving.plan_amount ?? 0} />
              <button type="button" className="btn small" onClick={() => setOpen(saving)}>
                Add
              </button>
            </li>
          )
        })}
      </ul>
      {open && (
        <MoveDialog
          saving={open}
          kind="deposit"
          accounts={accounts}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
