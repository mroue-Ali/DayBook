import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useDone, useTasks } from '../api/queries'
import type { Task, TaskArea } from '../api/types'
import { HabitCalendar } from '../components/HabitCalendar'
import { HabitChecklist, HabitDialog, HabitList } from '../components/Habits'
import { Icon } from '../components/Icon'
import { DoneList, QuickAdd, TaskDialog, TaskList } from '../components/Tasks'
import { Empty, QueryState, Segmented } from '../components/ui'
import { today } from '../lib/dates'
import { TASK_AREAS } from '../lib/labels'

const TABS = [
  { value: 'all', label: 'All' },
  ...TASK_AREAS,
  { value: 'religious', label: 'Religious' },
] as const

function group(tasks: Task[]): { title: string; tasks: Task[] }[] {
  const now = today()
  const due = (test: (day: string) => boolean) => tasks.filter((t) => t.due_on && test(t.due_on))
  return [
    { title: 'Late', tasks: due((day) => day < now) },
    { title: 'Today', tasks: due((day) => day === now) },
    { title: 'Coming up', tasks: due((day) => day > now) },
    { title: 'No date', tasks: tasks.filter((t) => !t.due_on) },
  ].filter((g) => g.tasks.length > 0)
}

function TaskView({ area }: { area: TaskArea | null }) {
  const tasks = useTasks(area)
  const done = useDone(area)

  return (
    <>
      <section className="card">
        <QuickAdd area={area} dueOn={null} />
        {!tasks.data ? (
          <QueryState queries={[tasks]} />
        ) : tasks.data.length === 0 ? (
          <Empty>Nothing to do here.</Empty>
        ) : (
          group(tasks.data).map((g) => (
            <div key={g.title}>
              <h3>{g.title}</h3>
              <TaskList tasks={g.tasks} showArea={area === null} />
            </div>
          ))
        )}
      </section>
      {done.data && done.data.length > 0 && (
        <details className="card">
          <summary>Done lately</summary>
          <DoneList rows={done.data} />
        </details>
      )}
    </>
  )
}

function ReligiousView() {
  return (
    <div className="columns habits">
      <div className="stack">
        <section className="card">
          <HabitChecklist />
        </section>
        <section className="card">
          <h2>My habits</h2>
          <HabitList />
        </section>
      </div>
      <section className="card">
        <HabitCalendar />
      </section>
    </div>
  )
}

export function TodosPage() {
  const navigate = useNavigate()
  const params = useParams()
  const tab = TABS.find((o) => o.value === params.area)?.value ?? 'all'
  const area = TASK_AREAS.find((o) => o.value === tab)?.value ?? null
  const religious = tab === 'religious'
  const [adding, setAdding] = useState(false)
  const close = () => setAdding(false)

  return (
    <>
      <header className="page-head">
        <h1>Tasks</h1>
        <Segmented
          label="Section"
          value={tab}
          options={TABS}
          onChange={(next) => navigate(next === 'all' ? '/todos' : `/todos/${next}`)}
        />
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> {religious ? 'Add habit' : 'Add task'}
        </button>
      </header>
      {religious ? <ReligiousView /> : <TaskView area={area} />}
      {adding &&
        (religious ? (
          <HabitDialog onClose={close} />
        ) : (
          <TaskDialog area={area ?? undefined} onClose={close} />
        ))}
    </>
  )
}
