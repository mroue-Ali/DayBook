import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Done, Repeat, Task, TaskArea } from '../api/types'
import { dueLabel, relativeDay, today } from '../lib/dates'
import { REPEATS, TASK_AREAS, labelOf } from '../lib/labels'
import { Icon } from './Icon'
import { DeleteButton, Dialog, ErrorText, Field, Form } from './ui'

/** One line to type a TODO into. Anything more is set by opening it afterwards. */
export function QuickAdd({ area, dueOn }: { area: TaskArea | null; dueOn: string | null }) {
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<TaskArea>('personal')
  const save = useSave((body: object) => api('/tasks', 'POST', body))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || save.isPending) return
    save.mutate(
      { title, area: area ?? chosen, due_on: dueOn },
      { onSuccess: () => setTitle('') },
    )
  }
  return (
    <form className="quick-add" onSubmit={submit}>
      <input
        dir="auto"
        aria-label="New TODO"
        placeholder={dueOn ? 'Add something for today' : 'Add a TODO'}
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {area === null && (
        <select
          aria-label="Area"
          value={chosen}
          onChange={(e) => setChosen(e.target.value as TaskArea)}
        >
          {TASK_AREAS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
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

function TaskRow({ task, showArea, onOpen }: { task: Task; showArea: boolean; onOpen: () => void }) {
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
          {showArea && <span className={`chip ${task.area}`}>{labelOf(TASK_AREAS, task.area)}</span>}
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

export function TaskList({ tasks, showArea }: { tasks: Task[]; showArea: boolean }) {
  const [open, setOpen] = useState<Task | null>(null)
  return (
    <>
      <ul className="rows">
        {tasks.map((task) => (
          // The date is part of the key: a repeating TODO's next date is a new row to tick.
          <TaskRow
            key={`${task.id}:${task.due_on}`}
            task={task}
            showArea={showArea}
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
  area: startArea = 'personal',
  onClose,
}: {
  task?: Task
  area?: TaskArea
  onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [area, setArea] = useState(task?.area ?? startArea)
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
      { title, area, due_on: dueOn || null, repeat, important, notes: notes.trim() || null },
      { onSuccess: onClose },
    )

  return (
    <Dialog title={task ? 'Edit TODO' : 'New TODO'} onClose={onClose}>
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
        <Field label="Area">
          <select value={area} onChange={(e) => setArea(e.target.value as TaskArea)}>
            {TASK_AREAS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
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
