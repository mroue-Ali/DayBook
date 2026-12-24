import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import {
  useAccounts,
  useAims,
  useCategories,
  useProjects,
  useSave,
  useSavings,
  useToday,
  useTransactions,
  useWork,
} from '../api/queries'
import type { MoneyArea, Summary, Today, Transaction } from '../api/types'
import { Activity } from '../components/Activity'
import { EntryDialog } from '../components/EntryDialog'
import { NowAims } from '../components/Aims'
import { SpecialToday } from '../components/Habits'
import { Icon, type IconName } from '../components/Icon'
import { DueCards, DoneCards } from '../components/DueCards'
import { LeftToSpend } from '../components/LeftToSpend'
import { DoneList, QuickAdd, TaskList } from '../components/Tasks'
import { Upcoming } from '../components/Upcoming'
import { ErrorText, Money, QueryState } from '../components/ui'
import { lists } from '../lib/aims'
import { longDay } from '../lib/dates'
import { MONEY_AREAS, labelOf } from '../lib/labels'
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

function Balance({ area, summary, month }: { area: MoneyArea; summary: Summary; month: string }) {
  return (
    <Link className={`balance ${area}`} to={`/money/${area}`}>
      <span className="balance-name">
        <Icon name={area === 'personal' ? 'money' : 'briefcase'} size={21} />
        {labelOf(MONEY_AREAS, area)} balance
      </span>
      <span className="open-balance">
        <Icon name="up" size={17} />
      </span>
      <strong className="balance-value">
        <Money cents={summary.balance} />
      </strong>
      <span className="flows" aria-label={month}>
        <span>
          <span className="flow-label">
            <Icon name="down" size={15} />
            Income
          </span>
          <Money cents={summary.income} />
        </span>
        <span>
          <span className="flow-label">
            <Icon name="up" size={15} />
            Expenses
          </span>
          <Money cents={summary.expense} />
        </span>
      </span>
      <span className="flow-period">{month}</span>
    </Link>
  )
}

function Metric({
  to,
  label,
  icon,
  cents,
}: {
  to: string
  label: string
  icon: IconName
  cents?: number
}) {
  return (
    <Link to={to}>
      <span className={`symbol ${icon}`}>
        <Icon name={icon} size={21} />
      </span>
      <span className="metric-text">
        <span className="meta">{label}</span>
        {cents === undefined ? '—' : <Money cents={cents} />}
      </span>
    </Link>
  )
}

export function TodayPage() {
  const query = useToday()
  if (!query.data) return <QueryState queries={[query]} />
  return <Overview data={query.data} />
}

function Overview({ data }: { data: Today }) {
  const [area, setArea] = useState<MoneyArea>('personal')
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)
  const [hidden, setHidden] = useState(false)
  const accounts = useAccounts()
  const categories = useCategories()
  const savings = useSavings()
  const work = useWork()
  const habits = lists(useAims().data ?? []).now
  const entries = useTransactions(area, data.date.slice(0, 7))
  const doneToday = data.done_today.length + data.cards_done.length
  const ready = accounts.data && categories.data
  const month = new Date(data.date + 'T00:00:00').toLocaleString('en', { month: 'long' })
  const totalSaved = savings.data?.reduce(
    (sum, item) => (item.hidden ? sum : sum + item.balance),
    0,
  )

  return (
    <>
      <header className="page-head today-head">
        <div>
          <h1>Today</h1>
          <p className="date-line">{longDay(data.date)}</p>
        </div>
        <button
          type="button"
          className="icon-btn privacy"
          aria-pressed={hidden}
          title={hidden ? 'Show amounts' : 'Hide amounts'}
          aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
          onClick={() => setHidden(!hidden)}
        >
          <Icon name={hidden ? 'hidden' : 'eye'} />
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() => setEditing('new')}
          disabled={!ready}
        >
          <Icon name="plus" size={18} /> Add entry
        </button>
      </header>
      <div className={`stack overview${hidden ? ' masked' : ''}`}>
        <LeftToSpend month={month} />
        <div className="balances">
          <Balance area="personal" summary={data.personal} month={month} />
          <Balance area="business" summary={data.business} month={month} />
        </div>
        <div className="card metrics">
          <Metric
            to="/savings"
            label={savings.data?.some((s) => s.hidden) ? 'Visible savings' : 'Saved'}
            icon="pig"
            cents={totalSaved}
          />
          <Metric to="/loans" label="I owe" icon="up" cents={data.i_owe} />
          <Metric to="/loans" label="Owed to me" icon="down" cents={data.owed_to_me} />
          <Metric
            to="/freelance"
            label="Freelance pending"
            icon="briefcase"
            cents={data.freelance_pending}
          />
        </div>
        <RunningTimer />
        <div className="columns dashboard">
          <section className="card recent">
            <div className="side-head">
              <h2>Recent activity</h2>
              <select
                aria-label="Activity area"
                value={area}
                onChange={(e) => setArea(e.target.value as MoneyArea)}
              >
                {MONEY_AREAS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
              <Link to={`/money/${area}`} className="text-link">
                View all <Icon name="arrow" size={16} />
              </Link>
            </div>
            {!entries.data || !ready ? (
              <QueryState queries={[entries, accounts, categories]} />
            ) : entries.data.length ? (
              <Activity area={area} rows={entries.data.slice(0, 6)} onEdit={setEditing} showDate />
            ) : (
              <div className="activity-empty">
                <span className="symbol">
                  <Icon name="receipt" size={25} />
                </span>
                <strong>
                  No {area} entries in {month}
                </strong>
                <button type="button" className="text-link" onClick={() => setEditing('new')}>
                  <Icon name="plus" size={16} /> Add an entry
                </button>
              </div>
            )}
          </section>
          <div className="stack">
            {ready && (
              <Upcoming data={data} accounts={accounts.data} categories={categories.data} />
            )}
            <section className="card daily">
              <div className="side-head">
                <h2>Religious</h2>
                <Link className="text-link" to="/todos/religious">
                  Checklist <Icon name="arrow" size={16} />
                </Link>
              </div>
              <SpecialToday />
            </section>
            {habits.length > 0 && (
              <section className="card daily">
                <div className="side-head">
                  <h2>Habits</h2>
                  <Link className="text-link" to="/habits">
                    All habits <Icon name="arrow" size={16} />
                  </Link>
                </div>
                <NowAims aims={habits} />
              </section>
            )}
            <section className="card daily">
              <div className="side-head">
                <h2>
                  Today’s tasks <span className="count">{data.tasks.length + data.cards.length}</span>
                </h2>
                <Link className="text-link" to="/todos">
                  All tasks <Icon name="arrow" size={16} />
                </Link>
              </div>
              <QuickAdd dueOn={data.date} boards={work.data?.filter((b) => !b.archived)} />
              <DueCards cards={data.cards} />
              <TaskList tasks={data.tasks} />
              {doneToday > 0 && (
                <details>
                  <summary>Completed today ({doneToday})</summary>
                  <DoneCards cards={data.cards_done} boards={work.data ?? []} />
                  <DoneList rows={data.done_today} />
                </details>
              )}
            </section>
          </div>
        </div>
      </div>
      {editing && ready && (
        <EntryDialog
          area={area}
          chooseArea
          onCreated={setArea}
          entry={editing === 'new' ? undefined : editing}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
