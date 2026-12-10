import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useDone, useTasks } from '../api/queries'
import type { Task } from '../api/types'
import { Icon } from '../components/Icon'
import { DoneList, QuickAdd, TaskDialog, TaskList } from '../components/Tasks'
import { Empty, QueryState, Segmented } from '../components/ui'
import { today } from '../lib/dates'
import { TASK_AREAS } from '../lib/labels'

const FILTERS = [{ value: 'all', label: 'All' }, ...TASK_AREAS] as const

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

export function TodosPage() {
  const navigate = useNavigate()
  const params = useParams()
  const area = TASK_AREAS.find((o) => o.value === params.area)?.value ?? null
  const [adding, setAdding] = useState(false)
  const tasks = useTasks(area)
  const done = useDone(area)

  return (
    <>
      <header className="page-head">
        <h1>TODOs</h1>
        <Segmented
          label="Area"
          value={area ?? 'all'}
          options={FILTERS}
          onChange={(next) => navigate(next === 'all' ? '/todos' : `/todos/${next}`)}
        />
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Add TODO
        </button>
      </header>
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
      {adding && <TaskDialog area={area ?? undefined} onClose={() => setAdding(false)} />}
    </>
  )
}
