import { Link } from 'react-router'
import { api } from '../api/client'
import { useAccounts, useCategories, useProjects, useSave, useToday } from '../api/queries'
import type { Summary } from '../api/types'
import { BillRows } from '../components/Bills'
import { Icon } from '../components/Icon'
import { SavingDueRows } from '../components/Savings'
import { DoneList, QuickAdd, TaskList } from '../components/Tasks'
import { Empty, ErrorText, Money, QueryState, Stat } from '../components/ui'
import { dueLabel, longDay } from '../lib/dates'
import { formatClock, worth } from '../lib/time'
import { secondsSince, useNow } from '../lib/useNow'

/** The freelance timer, when one is running: what it is for, how long, and a way to stop it. */
function RunningTimer() {
  const projects = useProjects()
  const project = projects.data?.find((p) => p.running_since)
  const now = useNow(project !== undefined)
  const stop = useSave(() => api(`/projects/${project?.id}/stop`, 'POST'))
  if (!project) return null
  const clock = secondsSince(Date.parse(project.running_since ?? ''), now)
  return (
    <section className="card timer-card">
      <div className="entry-text">
        <span className="meta">Working on</span>
        <Link to="/freelance" dir="auto">
          <strong>{project.name}</strong>
        </Link>
        <span className="meta">
          <Money cents={worth(clock, project.hourly_rate)} tone="in" /> so far
        </span>
      </div>
      <button
        type="button"
        className="btn running"
        disabled={stop.isPending}
        onClick={() => stop.mutate()}
      >
        <Icon name="stop" size={16} /> Stop {formatClock(clock)}
      </button>
      <ErrorText message={stop.error?.message} />
    </section>
  )
}

function AreaCard({ to, title, summary }: { to: string; title: string; summary: Summary }) {
  return (
    <Link className="card area-card" to={to}>
      <h2>{title}</h2>
      <span className="big">
        <Money cents={summary.balance} />
      </span>
      <span className="meta">
        This month <Money cents={summary.income} tone="in" /> <Money cents={summary.expense} tone="out" />
      </span>
    </Link>
  )
}

export function TodayPage() {
  const query = useToday()
  const accounts = useAccounts()
  const categories = useCategories()
  if (!query.data) return <QueryState queries={[query]} />
  const data = query.data
  const toPay = data.bills_due.length + data.savings_due.length
  return (
    <>
      <header className="page-head">
        <h1>{longDay(data.date)}</h1>
      </header>
      <div className="columns">
        <section className="card">
          <h2>To do today</h2>
          <QuickAdd area={null} dueOn={data.date} />
          {data.tasks.length > 0 ? (
            <TaskList tasks={data.tasks} showArea />
          ) : (
            <Empty>Nothing left for today.</Empty>
          )}
          {data.done_today.length > 0 && (
            <>
              <h3>Done today</h3>
              <DoneList rows={data.done_today} />
            </>
          )}
        </section>
        <div className="stack">
          <RunningTimer />
          {toPay > 0 && accounts.data && categories.data && (
            <section className="card">
              <h2>To pay</h2>
              <BillRows
                bills={data.bills_due}
                accounts={accounts.data}
                categories={categories.data}
                showArea
              />
              <SavingDueRows savings={data.savings_due} accounts={accounts.data} />
            </section>
          )}
          <AreaCard to="/money/personal" title="Personal money" summary={data.personal} />
          <AreaCard to="/money/business" title="Business money" summary={data.business} />
          <section className="card">
            <h2>
              <Link to="/loans">Owed and saved</Link>
            </h2>
            <div className="stats">
              <Stat label="I owe">
                <Money cents={data.i_owe} />
              </Stat>
              <Stat label="Owed to me">
                <Money cents={data.owed_to_me} />
              </Stat>
            </div>
            <div className="stats">
              <Stat label="Saved">
                <Link to="/money/personal">
                  <Money cents={data.saved} />
                </Link>
              </Stat>
              <Stat label="Freelance pending">
                <Link to="/freelance">
                  <Money cents={data.freelance_pending} />
                </Link>
              </Stat>
            </div>
            {data.loans_due.length > 0 && (
              <ul className="rows">
                {data.loans_due.map((loan) => {
                  const due = dueLabel(loan.due_on ?? data.date)
                  return (
                    <li key={loan.id} className="entry">
                      <span className="entry-text">
                        <span dir="auto">{loan.counterparty}</span>
                        <span className="meta">
                          {loan.direction === 'i_owe' ? 'I pay' : 'They pay me'} ·{' '}
                          <span className={due.late ? 'late' : ''}>{due.text}</span>
                        </span>
                      </span>
                      <Money cents={loan.remaining} />
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
