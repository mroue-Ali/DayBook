import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useDone, useTasks } from '../api/queries'
import type { Task } from '../api/types'
import { HabitCalendar } from '../components/HabitCalendar'
import { DayChecklist, HabitDialog, HabitList, HabitWeek, HijriSetting } from '../components/Habits'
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

const RELIGIOUS_VIEWS = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Week' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'manage', label: 'Manage' },
] as const

type ReligiousTab = (typeof RELIGIOUS_VIEWS)[number]['value']

function ReligiousView({ view, onAdd }: { view: ReligiousTab; onAdd: () => void }) {
  const navigate = useNavigate()
  return (
    <div className="stack religious">
      <Segmented
        label="View"
        value={view}
        options={RELIGIOUS_VIEWS}
        onChange={(next) =>
          navigate(next === 'today' ? '/todos/religious' : `/todos/religious/${next}`)
        }
      />
      {view === 'today' && <DayChecklist />}
      {view === 'week' && <HabitWeek />}
      {view === 'calendar' && (
        <section className="card">
          <HabitCalendar />
        </section>
      )}
      {view === 'manage' && (
        <>
          <section className="card">
            <div className="side-head">
              <h2>My habits</h2>
              <button type="button" className="btn small" onClick={onAdd}>
                <Icon name="plus" size={16} /> Add habit
              </button>
            </div>
            <HabitList />
          </section>
          <section className="card">
            <h2>Hijri date</h2>
            <HijriSetting />
          </section>
        </>
      )}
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
        {tab === 'personal' && (
          <button type="button" className="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> Add task
          </button>
        )}
      </header>
      {tab === 'work' && <WorkView board={params.board} />}
      {tab === 'personal' && <PersonalView />}
      {tab === 'religious' && (
        <ReligiousView
          view={RELIGIOUS_VIEWS.find((v) => v.value === params.board)?.value ?? 'today'}
          onAdd={() => setAdding(true)}
        />
      )}
      {adding &&
        (tab === 'religious' ? <HabitDialog onClose={close} /> : <TaskDialog onClose={close} />)}
    </>
  )
}
