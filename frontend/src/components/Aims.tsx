import { useState } from 'react'
import { api } from '../api/client'
import { useAimCall, useSave } from '../api/queries'
import type { Aim, AimKind } from '../api/types'
import { AIM_KINDS, marked, planHint, progress } from '../lib/aims'
import { shiftDay, shortDay, today } from '../lib/dates'
import { Icon } from './Icon'
import { DeleteButton, Dialog, ErrorText, Field, Form, Segmented } from './ui'

/** New, or a change. With `start` it also goes into Now, which is why it asks for the plan. */
export function AimDialog({
  aim,
  start = false,
  onClose,
}: {
  aim?: Aim
  start?: boolean
  onClose: () => void
}) {
  const [title, setTitle] = useState(aim?.title ?? '')
  const [kind, setKind] = useState<AimKind>(aim?.kind ?? 'gain')
  const [plan, setPlan] = useState(aim?.plan ?? '')
  const needsPlan = start || aim?.state === 'now'

  const save = useSave(async () => {
    const body = { title, kind, plan }
    const saved = aim
      ? await api<Aim>(`/aims/${aim.id}`, 'PUT', body)
      : await api<Aim>('/aims', 'POST', body)
    if (start) await api(`/aims/${saved.id}/start`, 'POST')
  })
  const remove = useSave(() => api(`/aims/${aim?.id}`, 'DELETE'))

  return (
    <Dialog title={start ? 'Start this habit' : aim ? 'Edit habit' : 'New habit'} onClose={onClose}>
      <Form
        onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
        submitLabel={start ? 'Start' : 'Save'}
        pending={save.isPending || remove.isPending}
        error={save.error?.message ?? remove.error?.message}
        aside={
          aim &&
          !start && (
            <DeleteButton
              question={`Delete “${aim.title}” and everything recorded on it?`}
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <Field label="Habit">
          <input
            dir="auto"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        {aim && marked(aim) ? (
          <p className="hint">
            A habit to {aim.kind}. That can’t change once it has days recorded.
          </p>
        ) : (
          <Segmented label="Kind" value={kind} options={AIM_KINDS} onChange={setKind} />
        )}
        <Field
          label={needsPlan ? 'Plan' : 'Plan (can wait until it starts)'}
          hint={
            kind === 'gain'
              ? 'Tie it to a moment that already happens every day.'
              : 'Decide now what you do instead when the urge or the feeling comes.'
          }
        >
          <textarea
            dir="auto"
            rows={2}
            required={needsPlan}
            maxLength={2000}
            placeholder={planHint(kind)}
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}

/** Records a slip on a day, with what set it off. */
export function SlipDialog({ aim, day, onClose }: { aim: Aim; day: string; onClose: () => void }) {
  const [note, setNote] = useState('')
  const save = useAimCall()
  return (
    <Dialog title={day === today() ? 'Slipped today' : 'Slipped yesterday'} onClose={onClose}>
      <Form
        onSubmit={() =>
          save.mutate(
            { path: `/aims/${aim.id}/marks/${day}`, method: 'PUT', body: { note } },
            { onSuccess: onClose },
          )
        }
        submitLabel="Save"
        pending={save.isPending}
        error={save.error?.message}
      >
        <p className="hint" dir="auto">
          {aim.title}. The count starts again. One slip is normal; the plan is for the next time.
        </p>
        <Field label="What set it off? (optional)">
          <textarea
            dir="auto"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}

function NowRow({ aim, onEdit }: { aim: Aim; onEdit?: () => void }) {
  const send = useAimCall()
  const [slip, setSlip] = useState<string | null>(null)
  const now = today()
  const yesterday = shiftDay(now, -1)
  const gain = aim.kind === 'gain'
  const set = (day: string, on: boolean) =>
    send.mutate({ path: `/aims/${aim.id}/marks/${day}`, method: on ? 'PUT' : 'DELETE', body: {} })

  return (
    <li className={`task aim ${gain && aim.today ? 'done' : ''}`}>
      {gain ? (
        <button
          type="button"
          className="tick"
          aria-pressed={aim.today}
          aria-label={`${aim.today ? 'Not done' : 'Done'} today: ${aim.title}`}
          disabled={send.isPending}
          onClick={() => set(now, !aim.today)}
        >
          <Icon name="check" size={14} />
        </button>
      ) : (
        <span className="aim-stop" aria-hidden="true">
          <Icon name="close" size={14} />
        </span>
      )}
      <div className="task-body">
        <span className="task-title" dir="auto">
          {aim.title}
        </span>
        {aim.plan && (
          <span className="meta" dir="auto">
            {aim.plan}
          </span>
        )}
        <span className="meta">
          <strong>{progress(aim)}</strong>
          {aim.can_yesterday &&
            (aim.yesterday ? (
              <button
                type="button"
                className="link-btn"
                disabled={send.isPending}
                onClick={() => set(yesterday, false)}
              >
                {gain ? 'Done yesterday' : 'Slipped yesterday'} · Undo
              </button>
            ) : (
              <button
                type="button"
                className="link-btn"
                disabled={send.isPending}
                onClick={() => (gain ? set(yesterday, true) : setSlip(yesterday))}
              >
                {gain ? 'Did it yesterday' : 'Slipped yesterday'}
              </button>
            ))}
        </span>
      </div>
      {!gain &&
        (aim.today ? (
          <button
            type="button"
            className="link-btn"
            disabled={send.isPending}
            onClick={() => set(now, false)}
          >
            Slipped today · Undo
          </button>
        ) : (
          <button type="button" className="btn small" onClick={() => setSlip(now)}>
            Slipped
          </button>
        ))}
      {aim.ready && (
        <p className="aim-note">
          This one looks kept.{' '}
          <button
            type="button"
            className="link-btn"
            disabled={send.isPending}
            onClick={() => send.mutate({ path: `/aims/${aim.id}/keep` })}
          >
            Move to Kept
          </button>
        </p>
      )}
      {onEdit && (
        <div className="aim-actions">
          {!gain && aim.slips.length > 0 && (
            <details>
              <summary>Slips ({aim.slips.length})</summary>
              <ul className="aim-slips">
                {aim.slips.map((s) => (
                  <li key={s.day}>
                    <span className="muted">{shortDay(s.day)}</span>{' '}
                    <span dir="auto">{s.note ?? '—'}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <button type="button" className="link-btn" onClick={onEdit}>
            Edit
          </button>
          {!aim.ready && (
            <button
              type="button"
              className="link-btn"
              disabled={send.isPending}
              onClick={() => send.mutate({ path: `/aims/${aim.id}/keep` })}
            >
              Move to Kept
            </button>
          )}
          <button
            type="button"
            className="link-btn"
            disabled={send.isPending}
            onClick={() => send.mutate({ path: `/aims/${aim.id}/later` })}
          >
            Back to Later
          </button>
        </div>
      )}
      <ErrorText message={send.error?.message} />
      {slip && <SlipDialog aim={aim} day={slip} onClose={() => setSlip(null)} />}
    </li>
  )
}

/** The habits being worked on, to tick or to mark a slip. With `onEdit` they can be managed too. */
export function NowAims({ aims, onEdit }: { aims: Aim[]; onEdit?: (aim: Aim) => void }) {
  return (
    <ul className="rows">
      {aims.map((aim) => (
        <NowRow key={aim.id} aim={aim} onEdit={onEdit && (() => onEdit(aim))} />
      ))}
    </ul>
  )
}
