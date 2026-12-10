import { useState } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type {
  Account,
  Category,
  EntryKind,
  MoneyArea,
  Transaction,
  TransactionInput,
} from '../api/types'
import { today } from '../lib/dates'
import { parseMoney, toInput } from '../lib/money'
import { DeleteButton, Dialog, Field, Form, Segmented } from './ui'

const KINDS = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
] as const

/** Add an entry, or edit one that was typed in by hand (loan entries belong to their loan). */
export function EntryDialog({
  area,
  entry,
  accounts,
  categories,
  onClose,
}: {
  area: MoneyArea
  entry?: Transaction
  accounts: Account[]
  categories: Category[]
  onClose: () => void
}) {
  // An edited entry may sit on an account or category that was archived since.
  const usable = accounts.filter(
    (a) => !a.archived || a.id === entry?.account_id || a.id === entry?.transfer_account_id,
  )
  // A transfer opened from its far end keeps the area it was made in.
  const entryArea = entry?.area ?? area
  const own = usable.filter((a) => a.area === entryArea)

  const [kind, setKind] = useState<EntryKind>((entry?.kind as EntryKind | undefined) ?? 'expense')
  const [amount, setAmount] = useState(entry ? toInput(entry.amount) : '')
  const [accountId, setAccountId] = useState(entry?.account_id ?? own[0]?.id)
  const [toId, setToId] = useState(entry?.transfer_account_id ?? undefined)
  const [categoryId, setCategoryId] = useState(entry?.category_id ?? null)
  const [day, setDay] = useState(entry?.occurred_on ?? today())
  const [note, setNote] = useState(entry?.note ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: TransactionInput) =>
    entry ? api(`/transactions/${entry.id}`, 'PUT', body) : api('/transactions', 'POST', body),
  )
  const remove = useSave(() => api(`/transactions/${entry?.id}`, 'DELETE'))

  const isTransfer = kind === 'transfer'
  const destinations = usable.filter((a) => a.id !== accountId)
  const destination = destinations.find((a) => a.id === toId) ?? destinations[0]
  const choices = categories.filter(
    (c) =>
      c.area === entryArea && c.kind === kind && (!c.archived || c.id === entry?.category_id),
  )

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 12.50')
    if (accountId === undefined) return setProblem('Add an account first')
    if (isTransfer && !destination) return setProblem('Add a second account to transfer to')
    setProblem(null)
    save.mutate(
      {
        kind,
        account_id: accountId,
        transfer_account_id: isTransfer ? destination.id : null,
        category_id: choices.some((c) => c.id === categoryId) ? categoryId : null,
        amount: cents,
        occurred_on: day,
        note: note.trim() || null,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog title={entry ? 'Edit entry' : 'New entry'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          entry && (
            <DeleteButton
              question="Delete this entry? Its money goes back to how it was before."
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <Segmented label="Kind of entry" value={kind} options={KINDS} onChange={setKind} />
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
        <div className="field-row">
          <Field label={isTransfer ? 'From' : 'Account'}>
            <select value={accountId} onChange={(e) => setAccountId(Number(e.target.value))}>
              {own.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          {isTransfer ? (
            <Field label="To">
              <select value={destination?.id} onChange={(e) => setToId(Number(e.target.value))}>
                {destinations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.area === entryArea ? a.name : `${a.name} (${a.area})`}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Category">
              <select
                value={categoryId ?? ''}
                onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">No category</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <Field label="Date">
          <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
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
