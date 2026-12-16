import { api } from '../api/client'
import { useHabitDays, useSave } from '../api/queries'
import type { DayHabit } from '../api/types'
import { Icon } from './Icon'
import { Empty, ErrorText, QueryState } from './ui'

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
