import { useState } from 'react'
import { api } from '../api/client'
import { useHabitDays, useHabits, useSave } from '../api/queries'
import type { DayHabit, Habit, HabitInput } from '../api/types'
import { midSentence, relativeDay, today } from '../lib/dates'
import { EVERY_DAY, WEEKDAYS, whenLabel } from '../lib/habits'
import { Icon } from './Icon'
import { DeleteButton, Dialog, Empty, ErrorText, Field, Form, QueryState } from './ui'

/** `day` makes it tickable. Without it the habit is only shown. */
function HabitRow({ habit, day }: { habit: DayHabit; day?: string }) {
  const toggle = useSave(() =>
    api(`/habits/${habit.id}/ticks/${day}`, habit.done ? 'DELETE' : 'PUT'),
  )
  return (
    <li className={habit.done ? 'task done' : 'task'}>
      {day && (
        <button
          type="button"
          className="tick"
          aria-pressed={habit.done}
          aria-label={`Done: ${habit.title}`}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
        >
          <Icon name="check" size={14} />
        </button>
      )}
      <span className="task-body">
        <span className="task-title" dir="auto">
          {habit.title}
        </span>
        {habit.notes && (
          <span className="meta" dir="auto">
            {habit.notes}
          </span>
        )}
      </span>
      <ErrorText message={toggle.error?.message} />
    </li>
  )
}

/** What today and tomorrow hold. Only today can be ticked. */
export function HabitChecklist() {
  const query = useHabitDays()
  if (!query.data) return <QueryState queries={[query]} />
  const [now, next] = query.data
  return (
    <>
      <h3>Today</h3>
      {now.habits.length === 0 && <Empty>Nothing today.</Empty>}
      <ul className="rows">
        {now.habits.map((habit) => (
          <HabitRow key={habit.id} habit={habit} day={now.day} />
        ))}
      </ul>
      <h3>Tomorrow</h3>
      {next.habits.length === 0 && <Empty>Nothing tomorrow.</Empty>}
      <ul className="rows">
        {next.habits.map((habit) => (
          <HabitRow key={habit.id} habit={habit} />
        ))}
      </ul>
    </>
  )
}

/** The current and upcoming habits. Tap one to change or stop it. */
export function HabitList() {
  const query = useHabits()
  const [open, setOpen] = useState<Habit | null>(null)
  if (!query.data) return <QueryState queries={[query]} />
  if (query.data.length === 0) {
    return <Empty>No habits yet. Add one, like a page of Quran every day.</Empty>
  }
  return (
    <>
      <ul className="rows">
        {query.data.map((habit) => (
          <li key={habit.id}>
            <button type="button" className="entry" onClick={() => setOpen(habit)}>
              <span className="entry-text">
                <span dir="auto">{habit.title}</span>
                <span className="meta">
                  {whenLabel(habit)}
                  {habit.weekdays && habit.starts_on > today() && (
                    <span>from {midSentence(relativeDay(habit.starts_on))}</span>
                  )}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <HabitDialog habit={open} onClose={() => setOpen(null)} />}
    </>
  )
}

type When = 'daily' | 'weekdays' | 'once'

function whenOf(habit?: Habit): When {
  if (!habit) return 'daily'
  if (!habit.weekdays) return 'once'
  return habit.weekdays.length === EVERY_DAY.length ? 'daily' : 'weekdays'
}

export function HabitDialog({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const [title, setTitle] = useState(habit?.title ?? '')
  const [when, setWhen] = useState(() => whenOf(habit))
  const [weekdays, setWeekdays] = useState(() =>
    whenOf(habit) === 'weekdays' ? (habit?.weekdays ?? []) : [],
  )
  // A start that has passed can't be chosen again, so it is neither shown nor offered.
  const [startsOn, setStartsOn] = useState(
    habit?.has_past ? '' : (habit?.starts_on ?? today()),
  )
  const [notes, setNotes] = useState(habit?.notes ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useSave((body: HabitInput) =>
    habit ? api(`/habits/${habit.id}`, 'PUT', body) : api('/habits', 'POST', body),
  )
  const stop = useSave(() => api(`/habits/${habit?.id}`, 'DELETE'))
  const hasPast = habit?.has_past ?? false
  const asksDate = when === 'once' || !hasPast

  const submit = () => {
    if (when === 'weekdays' && weekdays.length === 0) {
      setProblem('Choose at least one day')
      return
    }
    setProblem(null)
    save.mutate(
      {
        title,
        notes: notes.trim() || null,
        weekdays: { daily: EVERY_DAY, weekdays, once: null }[when],
        starts_on: asksDate ? startsOn : (habit?.starts_on ?? today()),
      },
      { onSuccess: onClose },
    )
  }
  const toggle = (day: number) =>
    setWeekdays(
      weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day],
    )

  return (
    <Dialog title={habit ? 'Edit habit' : 'New habit'} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || stop.isPending}
        error={problem ?? save.error?.message ?? stop.error?.message}
        aside={
          habit && (
            <DeleteButton
              label={hasPast ? 'Stop' : 'Delete'}
              question={
                hasPast
                  ? `Stop “${habit.title}”? Its past days stay in the calendar.`
                  : `Delete “${habit.title}”?`
              }
              onConfirm={() => stop.mutate(undefined, { onSuccess: onClose })}
            />
          )
        }
      >
        <Field label="What is it?">
          <input
            dir="auto"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="When">
          <select value={when} onChange={(e) => setWhen(e.target.value as When)}>
            <option value="daily">Every day</option>
            <option value="weekdays">Chosen days</option>
            <option value="once">One date</option>
          </select>
        </Field>
        {when === 'weekdays' && (
          <div className="weekdays" role="group" aria-label="Days">
            {WEEKDAYS.map((name, day) => (
              <label key={name} className="check">
                <input
                  type="checkbox"
                  checked={weekdays.includes(day)}
                  onChange={() => toggle(day)}
                />
                {name}
              </label>
            ))}
          </div>
        )}
        {asksDate && (
          <Field label={when === 'once' ? 'Date' : 'Starts on'}>
            <input
              type="date"
              required
              min={habit?.earliest_start ?? today()}
              value={startsOn}
              onChange={(e) => setStartsOn(e.target.value)}
            />
          </Field>
        )}
        <Field label="Notes">
          <textarea
            dir="auto"
            rows={3}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        {hasPast && (
          <p className="hint">
            Changes start today, or tomorrow if today is ticked. Earlier days stay as they were.
          </p>
        )}
      </Form>
    </Dialog>
  )
}
