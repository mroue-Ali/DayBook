import { useState } from 'react'
import { useHabitMonth } from '../api/queries'
import type { DayHabit, HabitDay } from '../api/types'
import { longDay, monthName, shiftMonth, today } from '../lib/dates'
import { WEEKDAYS, dayCount, monthCells, splitDay } from '../lib/habits'
import { HijriLine } from './Habits'
import { Icon } from './Icon'
import { Empty, QueryState } from './ui'

function notDone(day: string, now: string): string {
  if (day > now) return 'Planned'
  return day === now ? 'Not done yet' : 'Not done'
}

function describe(day: HabitDay, now: string): string {
  const count = dayCount(day, now)
  if (!count) return `${longDay(day.day)}, nothing`
  return `${longDay(day.day)}, ${count.replace('/', ' of ')} ${day.day > now ? 'planned' : 'done'}`
}

function inOrder(habits: DayHabit[]): DayHabit[] {
  const { prayers, special, extras } = splitDay(habits)
  return [...prayers, ...special, ...extras]
}

/** What every day of a month held or will hold. Nothing can be changed from here. */
export function HabitCalendar() {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [chosen, setChosen] = useState<string | null>(null)
  const query = useHabitMonth(month)
  const days = new Map(query.data?.days.map((d) => [d.day, d]))
  const now = query.data?.today ?? today()
  const open = days.get(chosen ?? now)

  const go = (by: number) => {
    setMonth(shiftMonth(month, by))
    setChosen(null)
  }
  return (
    <>
      <div className="month">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous month"
          onClick={() => go(-1)}
        >
          <Icon name="left" />
        </button>
        <h2>{monthName(month)}</h2>
        <button type="button" className="icon-btn" aria-label="Next month" onClick={() => go(1)}>
          <Icon name="right" />
        </button>
      </div>
      {!query.data ? (
        <QueryState queries={[query]} />
      ) : (
        <>
          <div className="calendar">
            {WEEKDAYS.map((name) => (
              <span key={name} className="calendar-head" aria-hidden="true">
                {name}
              </span>
            ))}
            {monthCells(month).map((iso, n) => {
              const day = iso ? days.get(iso) : undefined
              if (!day) return <span key={n} />
              const count = dayCount(day, now)
              const all = day.day <= now && count !== '' && day.habits.every((h) => h.done)
              return (
                <button
                  key={day.day}
                  type="button"
                  className={`calendar-day${all ? ' all' : ''}${day.events.length ? ' known' : ''}`}
                  aria-label={describe(day, now)}
                  aria-pressed={day === open}
                  aria-current={day.day === now ? 'date' : undefined}
                  onClick={() => setChosen(day.day)}
                >
                  <strong>{Number(day.day.slice(8))}</strong>
                  <span>{count}</span>
                </button>
              )
            })}
          </div>
          {open ? (
            <>
              <h3>{longDay(open.day)}</h3>
              <HijriLine day={open} />
              {open.habits.length === 0 && <Empty>Nothing on this day.</Empty>}
              <ul className="rows">
                {inOrder(open.habits).map((habit) => (
                  <li key={habit.id} className={habit.done ? 'task done' : 'task'}>
                    <span className="task-body">
                      <span className="task-title" dir="auto">
                        {habit.title}
                      </span>
                      {habit.notes && (
                        <span className="meta" dir="auto">
                          {habit.notes}
                        </span>
                      )}
                      <span className="meta">
                        {habit.done ? (
                          <span className="with-icon">
                            <Icon name="check" size={13} /> Done
                          </span>
                        ) : (
                          notDone(open.day, now)
                        )}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty>Choose a day to see what it has.</Empty>
          )}
        </>
      )}
    </>
  )
}
