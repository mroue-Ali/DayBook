import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import { useHabitDays, useHabitWeek, useHabits, useSave, useTick } from '../api/queries'
import type { DayHabit, DayPart, Habit, HabitDay, HabitInput, Prayer } from '../api/types'
import { longDay, midSentence, relativeDay, today } from '../lib/dates'
import {
  EVERY_DAY,
  PARTS,
  PRAYERS,
  TOGETHER,
  WEEKDAYS,
  doneOf,
  partAt,
  splitDay,
  weekRows,
  whenLabel,
} from '../lib/habits'
import { HIJRI_MONTHS, hijriDate } from '../lib/hijri'
import { Icon } from './Icon'
import { DeleteButton, Dialog, Empty, ErrorText, Field, Form, QueryState, Segmented } from './ui'

/** `day` makes it tickable. Without it the habit is only shown. */
function HabitRow({ habit, day }: { habit: DayHabit; day?: string }) {
  const tick = useTick()
  const text = (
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
  )
  return (
    <li className={habit.done ? 'task done' : 'task'}>
      {day ? (
        <button
          type="button"
          className="habit"
          aria-pressed={habit.done}
          onClick={() => tick.mutate({ ids: [habit.id], day, done: !habit.done })}
        >
          <span className="tick">
            <Icon name="check" size={16} />
          </span>
          {text}
        </button>
      ) : (
        text
      )}
      <ErrorText message={tick.error?.message} />
    </li>
  )
}

function Rows({ habits, day }: { habits: DayHabit[]; day?: string }) {
  return (
    <ul className="rows">
      {habits.map((habit) => (
        <HabitRow key={habit.id} habit={habit} day={day} />
      ))}
    </ul>
  )
}

const allDone = (habits: DayHabit[]) => habits.every((h) => h.done)

/** A big button for each prayer, and one for each two that are often prayed together. */
function Prayers({ habits, day }: { habits: DayHabit[]; day: string }) {
  const tick = useTick()
  const set = (chosen: DayHabit[]) =>
    tick.mutate({ ids: chosen.map((h) => h.id), day, done: !allDone(chosen) })
  const pairs = TOGETHER.map((pair) => ({
    label: pair.label,
    habits: habits.filter((h) => h.prayer && pair.prayers.includes(h.prayer)),
  })).filter((pair) => pair.habits.length === 2)
  return (
    <>
      <div className="prayers" role="group" aria-label="Prayers">
        {habits.map((habit) => (
          <button
            key={habit.id}
            type="button"
            aria-pressed={habit.done}
            onClick={() => set([habit])}
          >
            <span className="prayer-mark">
              <Icon name="check" size={22} />
            </span>
            {PRAYERS.find((p) => p.value === habit.prayer)?.label}
          </button>
        ))}
      </div>
      {pairs.length > 0 && (
        <div className="together" role="group" aria-label="Prayed together">
          {pairs.map((pair) => (
            <button
              key={pair.label}
              type="button"
              className="btn small"
              aria-pressed={allDone(pair.habits)}
              onClick={() => set(pair.habits)}
            >
              {pair.label}
            </button>
          ))}
        </div>
      )}
      <ErrorText message={tick.error?.message} />
    </>
  )
}

/** The daily acts beside the prayers, one part of the day at a time. */
function Extras({ habits, day }: { habits: DayHabit[]; day: string }) {
  const { parts } = splitDay(habits)
  const [chosen, setChosen] = useState<string>(() => partAt(new Date().getHours()))
  const nameOf = (part: DayPart | null) => part ?? 'any'
  const open = parts.find((p) => nameOf(p.value) === chosen) ?? parts[0]
  if (!open) return <Empty>No other daily acts. Add one in Manage.</Empty>
  return (
    <>
      <Segmented
        label="Part of the day"
        value={nameOf(open.value)}
        options={parts.map((p) => ({
          value: nameOf(p.value),
          label: `${p.short} ${p.habits.filter((h) => h.done).length}/${p.habits.length}`,
        }))}
        onChange={setChosen}
      />
      <Rows habits={open.habits} day={day} />
    </>
  )
}

/** The Hijri date, and what the day is known for. */
export function HijriLine({ day }: { day: HabitDay }) {
  if (!day.hijri) return null
  return (
    <p className="hijri">
      <span className="meta">{hijriDate(day.hijri)}</span>
      {day.events.map((event) => (
        <strong key={event} dir="auto">
          {event}
        </strong>
      ))}
    </p>
  )
}

/** Today and nothing else: the prayers, what is only for today, and the extras. */
export function DayChecklist() {
  const query = useHabitDays()
  if (!query.data) return <QueryState queries={[query]} />
  const [now] = query.data
  const { prayers, special, extras } = splitDay(now.habits)
  return (
    <>
      <section className="card">
        <h2>{longDay(now.day)}</h2>
        <HijriLine day={now} />
        {prayers.length > 0 && <Prayers habits={prayers} day={now.day} />}
      </section>
      <section className="card">
        <h2>Only today</h2>
        {special.length === 0 ? (
          <Empty>Nothing special today.</Empty>
        ) : (
          <Rows habits={special} day={now.day} />
        )}
      </section>
      <section className="card extras">
        <div className="side-head">
          <h2>Extras</h2>
          {extras.length > 0 && <span className="meta">{doneOf(extras)}</span>}
        </div>
        <Extras habits={now.habits} day={now.day} />
      </section>
      <Link className="text-link" to="/todos/religious/week">
        Fill in yesterday <Icon name="arrow" size={16} />
      </Link>
    </>
  )
}

const CELLS = { done: 'Done', open: 'Not done', none: 'Not on this day' }

/** The last seven days at a glance, and yesterday, which can still be filled in. */
export function HabitWeek() {
  const query = useHabitWeek()
  if (!query.data) return <QueryState queries={[query]} />
  const days = query.data
  const rows = weekRows(days)
  const yesterday = days[days.length - 2]
  const { prayers, special, extras } = splitDay(yesterday.habits)
  return (
    <>
      <section className="card">
        <h2>Last seven days</h2>
        {rows.length === 0 ? (
          <Empty>No daily acts. Add one in Manage.</Empty>
        ) : (
          <table className="week">
            <thead>
              <tr>
                <td />
                {days.map((d) => (
                  <th key={d.day} scope="col" aria-label={longDay(d.day)}>
                    {longDay(d.day).slice(0, 2)}
                    <span>{Number(d.day.slice(8))}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ habit, cells }) => (
                <tr key={habit.id}>
                  <th scope="row" dir="auto">
                    {PRAYERS.find((p) => p.value === habit.prayer)?.label ?? habit.title}
                  </th>
                  {cells.map((done, n) => {
                    const state = done === null ? 'none' : done ? 'done' : 'open'
                    return (
                      <td key={days[n].day}>
                        <span className={`dot ${state}`} role="img" aria-label={CELLS[state]} />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card extras">
        <h2>Yesterday</h2>
        <p className="hint">Fill in what you did after midnight or forgot to tick.</p>
        {yesterday.habits.length === 0 && <Empty>Nothing on this day.</Empty>}
        {prayers.length > 0 && <Prayers habits={prayers} day={yesterday.day} />}
        {special.length > 0 && (
          <>
            <h3>Only yesterday</h3>
            <Rows habits={special} day={yesterday.day} />
          </>
        )}
        {extras.length > 0 && (
          <>
            <h3>Extras</h3>
            <Extras habits={yesterday.habits} day={yesterday.day} />
          </>
        )}
      </section>
    </>
  )
}

/** For the landing page: the prayers, what isn't daily today and tomorrow, and a line for the
 * rest. */
export function SpecialToday() {
  const query = useHabitDays()
  if (!query.data) return <QueryState queries={[query]} />
  const [now, next] = query.data
  const { prayers, special, extras } = splitDay(now.habits)
  const coming = splitDay(next.habits).special
  return (
    <>
      <HijriLine day={now} />
      {prayers.length > 0 && <Prayers habits={prayers} day={now.day} />}
      <h3>Only today</h3>
      {special.length === 0 ? (
        <Empty>Nothing special today.</Empty>
      ) : (
        <Rows habits={special} day={now.day} />
      )}
      {extras.length > 0 && (
        <Link className="every-day" to="/todos/religious">
          <span>Extras</span>
          <span className="meta">{doneOf(extras)}</span>
        </Link>
      )}
      {(coming.length > 0 || next.events.length > 0) && (
        <>
          <h3>Tomorrow</h3>
          <HijriLine day={next} />
          <Rows habits={coming} />
        </>
      )}
    </>
  )
}

/** Makes the Hijri date follow the sighting, from today on. */
export function HijriSetting() {
  const query = useHabitDays()
  const move = useSave((by: number) => api('/habits/hijri', 'POST', { by }))
  if (!query.data) return <QueryState queries={[query]} />
  const { hijri } = query.data[0]
  if (!hijri) return null
  return (
    <>
      <p>
        Today is <strong>{hijriDate(hijri)}</strong>.
      </p>
      <p className="hint">
        Sightings can differ by a day. A change applies from today on; past days stay as they were.
      </p>
      <div className="hijri-move">
        <button
          type="button"
          className="btn small"
          disabled={move.isPending}
          onClick={() => move.mutate(-1)}
        >
          One day earlier
        </button>
        <button
          type="button"
          className="btn small"
          disabled={move.isPending}
          onClick={() => move.mutate(1)}
        >
          One day later
        </button>
      </div>
      <ErrorText message={move.error?.message} />
    </>
  )
}

const LISTS: { title: string; has: (habit: Habit) => boolean }[] = [
  { title: 'Every day', has: (h) => !h.hijri_days && h.weekdays?.length === EVERY_DAY.length },
  {
    title: 'On weekdays',
    has: (h) => !h.hijri_days && !!h.weekdays && h.weekdays.length < EVERY_DAY.length,
  },
  { title: 'By the Hijri month', has: (h) => !!h.hijri_days && h.hijri_month === null },
  { title: 'Special days', has: (h) => h.hijri_month !== null },
  { title: 'One date', has: (h) => !h.hijri_days && !h.weekdays },
]

/** The current and upcoming habits. Tap one to change or stop it. */
export function HabitList() {
  const query = useHabits()
  const [open, setOpen] = useState<Habit | null>(null)
  if (!query.data) return <QueryState queries={[query]} />
  const lists = LISTS.map((list) => ({ ...list, habits: query.data.filter(list.has) })).filter(
    (list) => list.habits.length > 0,
  )
  if (lists.length === 0) {
    return <Empty>No habits yet. Add one, like a page of Quran every day.</Empty>
  }
  return (
    <>
      {lists.map((list) => (
        <details key={list.title} className="day-part">
          <summary>
            <strong>{list.title}</strong>
            <span>{list.habits.length}</span>
          </summary>
          <ul className="rows">
            {list.habits.map((habit) => (
              <li key={habit.id}>
                <button type="button" className="entry" onClick={() => setOpen(habit)}>
                  <span className="entry-text">
                    <span dir="auto">{habit.title}</span>
                    <span className="meta">
                      {whenLabel(habit)}
                      {(habit.weekdays || habit.hijri_days) && habit.starts_on > today() && (
                        <span>from {midSentence(relativeDay(habit.starts_on))}</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {open && <HabitDialog habit={open} onClose={() => setOpen(null)} />}
    </>
  )
}

type When = 'daily' | 'weekdays' | 'once' | 'hijri'

function whenOf(habit?: Habit): When {
  if (!habit) return 'daily'
  if (habit.hijri_days) return 'hijri'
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
  const [part, setPart] = useState<DayPart | null>(habit?.part ?? null)
  const [prayer, setPrayer] = useState<Prayer | null>(habit?.prayer ?? null)
  const [fast, setFast] = useState(habit?.fast ?? false)
  const [hijriMonth, setHijriMonth] = useState(habit?.hijri_month ?? null)
  const [hijriDay, setHijriDay] = useState(habit?.hijri_days?.[0] ?? 1)
  const [eve, setEve] = useState(habit?.hijri_eve ?? false)
  // Several days, days from the month's end, or a weekday too: shown, and kept as they are.
  const fixed =
    habit?.hijri_days &&
    (habit.hijri_days.length > 1 || habit.hijri_days[0] < 0 || habit.weekdays)
      ? habit
      : null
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
        part,
        prayer,
        fast,
        ...(when === 'hijri'
          ? fixed
            ? {
                weekdays: fixed.weekdays,
                hijri_days: fixed.hijri_days,
                hijri_month: fixed.hijri_month,
                hijri_eve: fixed.hijri_eve,
              }
            : { weekdays: null, hijri_days: [hijriDay], hijri_month: hijriMonth, hijri_eve: eve }
          : {
              weekdays: { daily: EVERY_DAY, weekdays, once: null }[when],
              hijri_days: null,
              hijri_month: null,
              hijri_eve: false,
            }),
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
            <option value="hijri">{fixed ? whenLabel(fixed) : 'Hijri date'}</option>
            <option value="once">One date</option>
          </select>
        </Field>
        {when === 'hijri' && !fixed && (
          <>
            <div className="field-row">
              <Field label="Hijri day">
                <select value={hijriDay} onChange={(e) => setHijriDay(Number(e.target.value))}>
                  {Array.from({ length: 30 }, (_, n) => (
                    <option key={n} value={n + 1}>
                      {n + 1}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Hijri month">
                <select
                  value={hijriMonth ?? ''}
                  onChange={(e) => setHijriMonth(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Every month</option>
                  {HIJRI_MONTHS.map((name, n) => (
                    <option key={name} value={n + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <label className="check">
              <input type="checkbox" checked={eve} onChange={() => setEve(!eve)} />
              It’s for the night before
            </label>
          </>
        )}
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
        <Field label="Part of the day">
          <select
            value={part ?? ''}
            onChange={(e) => setPart((e.target.value || null) as DayPart | null)}
          >
            {PARTS.map(({ value, label }) => (
              <option key={label} value={value ?? ''}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Prayer button">
          <select
            value={prayer ?? ''}
            onChange={(e) => setPrayer((e.target.value || null) as Prayer | null)}
          >
            <option value="">None</option>
            {PRAYERS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <label className="check">
          <input type="checkbox" checked={fast} onChange={() => setFast(!fast)} />
          It’s a fast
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
        {hasPast && (
          <p className="hint">
            Changes start today, or tomorrow if today is ticked. Earlier days stay as they were.
          </p>
        )}
      </Form>
    </Dialog>
  )
}
