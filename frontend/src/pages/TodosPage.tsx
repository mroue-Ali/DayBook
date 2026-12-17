import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useDone, useTasks } from '../api/queries'
import type { Task } from '../api/types'
import { HabitCalendar } from '../components/HabitCalendar'
import { HabitChecklist, HabitDialog, HabitList } from '../components/Habits'
import { Icon } from '../components/Icon'
import { DoneList, QuickAdd, TaskDialog, TaskList } from '../components/Tasks'
import { WorkView } from '../components/WorkView'
import { Empty, QueryState, Segmented } from '../components/ui'
import { today } from '../lib/dates'

const TABS = [
  { value: 'work', label: 'Work' },
  { value: 'personal', label: 'Personal' },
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

function PersonalView() {
  const tasks = useTasks()
  const done = useDone()

  return (
    <>
      <section className="card">
        <QuickAdd dueOn={null} />
        {!tasks.data ? (
          <QueryState queries={[tasks]} />
        ) : tasks.data.length === 0 ? (
          <Empty>Nothing to do here.</Empty>
        ) : (
          group(tasks.data).map((g) => (
            <div key={g.title}>
              <h3>{g.title}</h3>
              <TaskList tasks={g.tasks} />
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
  const tab = TABS.find((o) => o.value === params.area)?.value
  const [adding, setAdding] = useState(false)
  if (!tab) return <Navigate to="/todos/work" replace />
  const close = () => setAdding(false)

  return (
    <>
      <header className="page-head">
        <h1>Tasks</h1>
        <Segmented
          label="Section"
          value={tab}
          options={TABS}
          onChange={(next) => navigate(`/todos/${next}`)}
        />
        {tab !== 'work' && (
          <button type="button" className="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> {tab === 'religious' ? 'Add habit' : 'Add task'}
          </button>
        )}
      </header>
      {tab === 'work' && <WorkView board={params.board} />}
      {tab === 'personal' && <PersonalView />}
      {tab === 'religious' && <ReligiousView />}
      {adding &&
        (tab === 'religious' ? <HabitDialog onClose={close} /> : <TaskDialog onClose={close} />)}
    </>
  )
}
