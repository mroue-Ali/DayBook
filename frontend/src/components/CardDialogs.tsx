import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Board, Card, Stage } from '../api/types'
import { STAGES, boardKey, boardRef, inStage } from '../lib/work'
import { DeleteButton, Dialog, Field, Form } from './ui'

export function CardDialog({
  card,
  boards,
  onClose,
}: {
  card: Card
  /** The ones it can move to. */
  boards: Board[]
  onClose: () => void
}) {
  const [title, setTitle] = useState(card.title)
  const [dueOn, setDueOn] = useState(card.due_on ?? '')
  const [important, setImportant] = useState(card.important)
  const [notes, setNotes] = useState(card.notes ?? '')
  const [board, setBoard] = useState(boardKey(card))
  const [stage, setStage] = useState<Stage>(card.stage)

  const save = useSave(async () => {
    await api(`/work/cards/${card.id}`, 'PATCH', {
      title,
      due_on: dueOn || null,
      important,
      notes: notes.trim() || null,
    })
    if (board === boardKey(card) && stage === card.stage) return
    const target = boards.find((b) => boardKey(b) === board)
    await api(`/work/cards/${card.id}/move`, 'POST', {
      ...boardRef(board),
      stage,
      before_id: target ? (inStage(target, stage)[0]?.id ?? null) : null,
    })
  })
  const remove = useSave(() => api(`/work/cards/${card.id}`, 'DELETE'))

  return (
    <Dialog title="Edit card" onClose={onClose}>
      <Form
        onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={save.error?.message ?? remove.error?.message}
        aside={
          <DeleteButton
            question={`Delete “${card.title}”?`}
            onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
          />
        }
      >
        <Field label="What needs doing?">
          <input
            dir="auto"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <div className="field-row">
          <Field label="Board">
            <select value={board} onChange={(e) => setBoard(e.target.value)}>
              {boards.map((b) => (
                <option key={boardKey(b)} value={boardKey(b)}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Column">
            <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
              {STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Date (optional)">
          <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
        </Field>
        <label className="check">
          <input
            type="checkbox"
            checked={important}
            onChange={(e) => setImportant(e.target.checked)}
          />
          Important
        </label>
        <Field label="Notes">
          <textarea
            dir="auto"
            rows={4}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}

export function ListDialog({ list, onClose }: { list?: Board; onClose: () => void }) {
  const navigate = useNavigate()
  const [name, setName] = useState(list?.name ?? '')
  const path = `/work/lists/${list?.list_id}`
  const save = useSave((body: object) =>
    list ? api<Board>(path, 'PATCH', body) : api<Board>('/work/lists', 'POST', body),
  )
  const remove = useSave(() => api(path, 'DELETE'))
  const cards = list?.total === 1 ? '1 card' : `${list?.total} cards`

  return (
    <Dialog title={list ? 'Edit list' : 'New list'} onClose={onClose}>
      <Form
        onSubmit={() =>
          save.mutate(
            { name },
            {
              onSuccess: (saved) => {
                onClose()
                if (!list) void navigate(`/todos/work/${boardKey(saved)}`)
              },
            },
          )
        }
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={save.error?.message ?? remove.error?.message}
        aside={
          list && (
            <>
              <DeleteButton
                question={
                  list.total > 0
                    ? `Delete “${list.name}” and its ${cards}? To keep them, archive it.`
                    : `Delete “${list.name}”?`
                }
                onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
              />
              <button
                type="button"
                className="btn"
                disabled={save.isPending}
                onClick={() => save.mutate({ archived: true }, { onSuccess: onClose })}
              >
                Archive
              </button>
            </>
          )
        }
      >
        <Field label="Name">
          <input
            dir="auto"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}
