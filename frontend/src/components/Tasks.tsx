import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Board, Done, Repeat, Task } from '../api/types'
import { dueLabel, relativeDay, today } from '../lib/dates'
import { REPEATS, labelOf } from '../lib/labels'
import { boardKey, boardRef } from '../lib/work'
import { Icon } from './Icon'
import { DeleteButton, Dialog, ErrorText, Field, Form } from './ui'

const PERSONAL = 'personal'

/**
 * One line to type a task into. Anything more is set by opening it afterwards. With `boards`
 * it can also be a card on one of them.
 */
export function QuickAdd({ dueOn, boards = [] }: { dueOn: string | null; boards?: Board[] }) {
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState(PERSONAL)
  // A board can be archived or deleted while it is chosen.
  const where = boards.some((board) => boardKey(board) === chosen) ? chosen : PERSONAL
  const save = useSave(() => {
    const ref = boardRef(where)
    return ref
      ? api('/work/cards', 'POST', { ...ref, title, due_on: dueOn })
      : api('/tasks', 'POST', { title, due_on: dueOn })
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || save.isPending) return
    save.mutate(undefined, { onSuccess: () => setTitle('') })
  }
  return (
    <form className="quick-add" onSubmit={submit}>
      <input
        dir="auto"
        aria-label="New task"
        placeholder={dueOn ? 'Add a task for today' : 'Add a task'}
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {boards.length > 0 && (
        <select aria-label="Where" value={where} onChange={(e) => setChosen(e.target.value)}>
          <option value={PERSONAL}>Personal</option>
          {boards.map((board) => (
            <option key={boardKey(board)} value={boardKey(board)}>
              {board.name}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className="btn" disabled={save.isPending}>
        Add
      </button>
      <ErrorText message={save.error?.message} />
    </form>
  )
}

function TaskRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const complete = useSave(() =>
    api(`/tasks/${task.id}/complete`, 'POST', { due_on: task.due_on }),
  )
  const due = task.due_on ? dueLabel(task.due_on) : null
  return (
    <li className="task">
      <button
        type="button"
        className="tick"
        disabled={complete.isPending}
        onClick={() => complete.mutate()}
        aria-label={`Done: ${task.title}`}
      >
        <Icon name="check" size={14} />
      </button>
      <button type="button" className="task-body" onClick={onOpen}>
        <span className="task-title" dir="auto">
          {task.title}
        </span>
        <span className="meta">
          {task.important && <span className="chip important">Important</span>}
          {due && <span className={due.late ? 'late' : ''}>{due.text}</span>}
          {task.repeat !== 'none' && (
            <span className="with-icon">
              <Icon name="repeat" size={13} />
              {labelOf(REPEATS, task.repeat)}
            </span>
          )}
        </span>
      </button>
      <ErrorText message={complete.error?.message} />
    </li>
  )
}

export function TaskList({ tasks }: { tasks: Task[] }) {
  const [open, setOpen] = useState<Task | null>(null)
  return (
    <>
      <ul className="rows">
        {tasks.map((task) => (
          // The date is part of the key: a repeating task's next date is a new row to tick.
          <TaskRow
            key={`${task.id}:${task.due_on}`}
            task={task}
            onOpen={() => setOpen(task)}
          />
        ))}
      </ul>
      {open && <TaskDialog task={open} onClose={() => setOpen(null)} />}
    </>
  )
}

export function DoneList({ rows }: { rows: Done[] }) {
  const undo = useSave((taskId: number) => api(`/tasks/${taskId}/undo`, 'POST'))
  return (
    <>
      <ErrorText message={undo.error?.message} />
      <ul className="rows">
        {rows.map((row) => (
          <li key={row.id} className="task done">
            <span className="tick" aria-hidden="true">
              <Icon name="check" size={14} />
            </span>
            <span className="task-body">
              <span className="task-title" dir="auto">
                {row.title}
              </span>
              <span className="meta">{relativeDay(row.completed_on)}</span>
            </span>
            {row.can_undo && (
              <button
                type="button"
                className="link-btn"
                disabled={undo.isPending}
                onClick={() => undo.mutate(row.task_id)}
                aria-label={`Undo: ${row.title}`}
              >
                Undo
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

export function TaskDialog({
  task,
  onClose,
}: {
  task?: Task
  onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [dueOn, setDueOn] = useState(task?.due_on ?? '')
  const [repeat, setRepeat] = useState<Repeat>(task?.repeat ?? 'none')
  const [important, setImportant] = useState(task?.important ?? false)
  const [notes, setNotes] = useState(task?.notes ?? '')

  const save = useSave((body: object) =>
    task ? api(`/tasks/${task.id}`, 'PATCH', body) : api('/tasks', 'POST', body),
  )
  const remove = useSave(() => api(`/tasks/${task?.id}`, 'DELETE'))

  const submit = () =>
    save.mutate(
      { title, due_on: dueOn || null, repeat, important, notes: notes.trim() || null },
      { onSuccess: onClose },
    )

  return (
    <Dialog title={task ? 'Edit task' : 'New task'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={save.error?.message ?? remove.error?.message}
        aside={
          task && (
            <DeleteButton
              question={
                task.repeat === 'none'
                  ? `Delete “${task.title}”?`
                  : `Delete “${task.title}” and its history? It won’t come back on later dates.`
              }
              onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
            />
          )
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
          <Field label={repeat === 'none' ? 'Date (optional)' : 'Next date'}>
            <input
              type="date"
              required={repeat !== 'none'}
              value={dueOn}
              onChange={(e) => setDueOn(e.target.value)}
            />
          </Field>
          <Field label="Repeat">
            <select
              value={repeat}
              onChange={(e) => {
                const next = e.target.value as Repeat
                setRepeat(next)
                if (next !== 'none' && !dueOn) setDueOn(today())
              }}
            >
              {REPEATS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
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
            rows={3}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}
