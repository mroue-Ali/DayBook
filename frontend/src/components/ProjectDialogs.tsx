import { useState } from 'react'
import { api } from '../api/client'
import { useSave, useWork } from '../api/queries'
import type { Account, Category, Project, WorkSession } from '../api/types'
import { today } from '../lib/dates'
import { idOrNull } from '../lib/ids'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import { formatDuration, parseDuration } from '../lib/time'
import { AmountField, DeleteButton, Dialog, Field, Form, IdOptions } from './ui'

export function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const boards = useWork()
  const cards = boards.data?.find((b) => b.project_id === project?.id)?.total ?? 0
  const [name, setName] = useState(project?.name ?? '')
  const [rate, setRate] = useState(project ? toInput(project.hourly_rate) : '')
  const [note, setNote] = useState(project?.note ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: object) =>
    project ? api(`/projects/${project.id}`, 'PATCH', body) : api('/projects', 'POST', body),
  )
  const remove = useSave(() => api(`/projects/${project?.id}`, 'DELETE'))

  const submit = () => {
    const cents = parseMoney(rate)
    if (!cents) return setProblem('Type the price for one hour, like 15')
    setProblem(null)
    save.mutate({ name, hourly_rate: cents, note: note.trim() || null }, { onSuccess: onClose })
  }

  return (
    <Dialog title={project ? 'Edit project' : 'New project'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          project && (
            <>
              <DeleteButton
                question={
                  `Delete “${project.name}”? Its time and payments are removed, ` +
                  (cards > 0 ? `its work cards too (${cards}), ` : '') +
                  'and the income they recorded leaves your accounts. To keep them, archive it.'
                }
                onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
              />
              <button
                type="button"
                className="btn"
                disabled={save.isPending}
                onClick={() => save.mutate({ archived: !project.archived }, { onSuccess: onClose })}
              >
                {project.archived ? 'Bring back' : 'Archive'}
              </button>
            </>
          )
        }
      >
        <Field label="Project or client">
          <input
            dir="auto"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <AmountField
          label="Price for one hour ($)"
          value={rate}
          onChange={setRate}
          hint={project && 'A new price applies to time recorded from now on.'}
        />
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

/** Time typed in by hand, or a finished session being corrected. */
export function SessionDialog({
  project,
  session,
  onClose,
}: {
  project: Project
  session?: WorkSession
  onClose: () => void
}) {
  const start = session?.seconds ?? 0
  const [day, setDay] = useState(session?.worked_on ?? today())
  const [hours, setHours] = useState(session ? String(Math.floor(start / 3600)) : '')
  const [minutes, setMinutes] = useState(session ? String(Math.floor(start / 60) % 60) : '')
  const [problem, setProblem] = useState<string | null>(null)

  const path = `/projects/${project.id}/sessions`
  const save = useSave((body: object) =>
    session ? api(`${path}/${session.id}`, 'PATCH', body) : api(path, 'POST', body),
  )
  const remove = useSave(() => api(`${path}/${session?.id}`, 'DELETE'))

  const submit = () => {
    const seconds = parseDuration(hours, minutes)
    if (!seconds) return setProblem('Type how long, like 1 hour and 30 minutes (a day at most)')
    setProblem(null)
    // Seconds the timer counted stay if the hours and minutes were left alone.
    const unchanged = session && seconds === Math.floor(start / 60) * 60
    save.mutate({ worked_on: day, seconds: unchanged ? start : seconds }, { onSuccess: onClose })
  }

  return (
    <Dialog title={session ? 'Correct time' : `Add time to ${project.name}`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          session && (
            <DeleteButton
              question={`Remove these ${formatDuration(session.seconds)}?`}
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <div className="field-row">
          <Field label="Hours">
            <input
              className="amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </Field>
          <Field label="Minutes">
            <input
              className="amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Day"
          hint={`At ${formatMoney(session?.rate ?? project.hourly_rate)} an hour.`}
        >
          <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
      </Form>
    </Dialog>
  )
}

/** The client paid: income in the account it landed in, and less pending on the project. */
export function ProjectPaymentDialog({
  project,
  accounts,
  categories,
  onClose,
}: {
  project: Project
  accounts: Account[]
  categories: Category[]
  onClose: () => void
}) {
  const choices = accounts
    .filter((a) => !a.archived)
    .map((a) => ({ ...a, name: a.area === 'personal' ? a.name : `${a.name} (business)` }))
  const [amount, setAmount] = useState(project.pending > 0 ? toInput(project.pending) : '')
  const [paidOn, setPaidOn] = useState(today())
  const [accountId, setAccountId] = useState<number | null>(choices[0]?.id ?? null)
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const save = useSave((body: object) => api(`/projects/${project.id}/payments`, 'POST', body))

  const area = choices.find((a) => a.id === accountId)?.area
  const categoryChoices = categories.filter(
    (c) => c.area === area && c.kind === 'income' && !c.archived,
  )

  const submit = () => {
    const cents = parseMoney(amount)
    if (!cents) return setProblem('Type an amount, like 100')
    setProblem(null)
    save.mutate(
      {
        amount: cents,
        paid_on: paidOn,
        account_id: accountId,
        category_id: categoryChoices.some((c) => c.id === categoryId) ? categoryId : null,
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog title={`${project.name} paid me`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save payment"
        pending={save.isPending}
        error={problem ?? save.error?.message}
      >
        <AmountField
          label="Amount ($)"
          value={amount}
          onChange={setAmount}
          hint={
            project.pending > 0
              ? `${formatMoney(project.pending)} is pending`
              : 'Nothing is pending, so this counts as paid ahead'
          }
        />
        <Field label="Received in">
          <select value={accountId ?? ''} onChange={(e) => setAccountId(idOrNull(e.target.value))}>
            <IdOptions rows={choices} />
            <option value="">Don’t change my balances</option>
          </select>
        </Field>
        {accountId !== null && (
          <Field label="Category">
            <select
              value={categoryId ?? ''}
              onChange={(e) => setCategoryId(idOrNull(e.target.value))}
            >
              <IdOptions rows={categoryChoices} none="No category" />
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
