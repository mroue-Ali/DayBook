import { useState } from 'react'
import { api } from '../api/client'
import { useAccounts, useCategories, useProjects, useSave, useSessions } from '../api/queries'
import type { Project, WorkSession } from '../api/types'
import { Icon } from '../components/Icon'
import {
  ProjectDialog,
  ProjectPaymentDialog,
  SessionDialog,
} from '../components/ProjectDialogs'
import { Empty, ErrorText, Money, QueryState, Stat } from '../components/ui'
import { monthName, relativeDay, shiftMonth, shortDay, today } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { formatClock, formatDuration, worth } from '../lib/time'
import { secondsSince, useNow } from '../lib/useNow'

type Open =
  | { what: 'new' }
  | { what: 'edit' | 'pay' | 'time'; project: Project }
  | { what: 'session'; project: Project; session: WorkSession }

function groupByDay(rows: WorkSession[]): [string, WorkSession[]][] {
  const days = new Map<string, WorkSession[]>()
  for (const row of rows) days.set(row.worked_on, [...(days.get(row.worked_on) ?? []), row])
  return [...days]
}

/** A month of one project's time, day by day. Finished sessions can be tapped to correct them. */
function ProjectTime({
  project,
  now,
  onOpen,
}: {
  project: Project
  now: number
  onOpen: (open: Open) => void
}) {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const query = useSessions(project.id, month)
  // A running session keeps counting from the moment its numbers were loaded.
  const sessions = (query.data ?? []).map((s) =>
    s.running_since ? { ...s, seconds: s.seconds + secondsSince(query.dataUpdatedAt, now) } : s,
  )
  const seconds = sessions.reduce((sum, s) => sum + s.seconds, 0)
  const value = worth(
    sessions.reduce((sum, s) => sum + s.seconds * s.rate, 0),
    1,
  )

  return (
    <>
      <div className="month">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous month"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <Icon name="left" />
        </button>
        <h3>{monthName(month)}</h3>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next month"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <Icon name="right" />
        </button>
      </div>
      {!query.data ? (
        <QueryState queries={[query]} />
      ) : sessions.length === 0 ? (
        <Empty>No time in {monthName(month)}.</Empty>
      ) : (
        <>
          <p className="month-total">
            {formatDuration(seconds)} · <Money cents={value} />
          </p>
          {groupByDay(sessions).map(([day, rows]) => (
            <div key={day}>
              <h3 className="day-head">
                <span>{shortDay(day)}</span>
                <span>{formatDuration(rows.reduce((sum, s) => sum + s.seconds, 0))}</span>
              </h3>
              <ul className="rows">
                {rows.map((session) => {
                  const text = (
                    <>
                      <span className="entry-text">
                        {session.running_since
                          ? formatClock(session.seconds)
                          : formatDuration(session.seconds)}
                        <span className="meta">
                          {session.running_since && <span className="chip saving">Running</span>}
                          at {formatMoney(session.rate)} an hour
                        </span>
                      </span>
                      <Money cents={worth(session.seconds, session.rate)} />
                    </>
                  )
                  return (
                    <li key={session.id}>
                      {session.running_since ? (
                        <div className="entry">{text}</div>
                      ) : (
                        <button
                          type="button"
                          className="entry"
                          onClick={() => onOpen({ what: 'session', project, session })}
                        >
                          {text}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </>
  )
}

function ProjectCard({
  project,
  loadedAt,
  now,
  onOpen,
}: {
  project: Project
  loadedAt: number
  now: number
  onOpen: (open: Open) => void
}) {
  const [showTime, setShowTime] = useState(false)
  const running = project.running_since !== null
  const toggle = useSave(() => api(`/projects/${project.id}/${running ? 'stop' : 'start'}`, 'POST'))
  const removePayment = useSave((id: number) =>
    api(`/projects/${project.id}/payments/${id}`, 'DELETE'),
  )

  const extra = running ? secondsSince(loadedAt, now) : 0
  const more = worth(extra, project.hourly_rate)
  const pending = project.pending + more
  const clock = running ? secondsSince(Date.parse(project.running_since ?? ''), now) : 0

  return (
    <section className="card project">
      <div className="side-head">
        <div className="entry-text">
          <h2 dir="auto">{project.name}</h2>
          <span className="meta">{formatMoney(project.hourly_rate)} an hour</span>
        </div>
        <div className="loan-left">
          <span className="big">
            <Money cents={Math.abs(pending)} />
          </span>
          <span className="meta">{pending < 0 ? 'paid ahead' : 'pending'}</span>
        </div>
      </div>
      {project.note && <p dir="auto">{project.note}</p>}
      <div className="loan-actions">
        <button
          type="button"
          className={`btn ${running ? 'running' : 'primary'}`}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
        >
          <Icon name={running ? 'stop' : 'play'} size={16} />
          {running ? `Stop ${formatClock(clock)}` : 'Start timer'}
        </button>
        <button type="button" className="btn" onClick={() => onOpen({ what: 'pay', project })}>
          Got paid
        </button>
        <button type="button" className="link-btn" onClick={() => onOpen({ what: 'time', project })}>
          Add time
        </button>
        <button type="button" className="link-btn" onClick={() => onOpen({ what: 'edit', project })}>
          Edit
        </button>
      </div>
      <ErrorText message={toggle.error?.message} />
      <div className="stats">
        <Stat label="Worked">{formatDuration(project.seconds + extra)}</Stat>
        <Stat label="Earned">
          <Money cents={project.earned + more} />
        </Stat>
        <Stat label="Paid">
          <Money cents={project.paid} />
        </Stat>
      </div>
      <details onToggle={(event) => setShowTime(event.currentTarget.open)}>
        <summary>Time by day</summary>
        {showTime && <ProjectTime project={project} now={now} onOpen={onOpen} />}
      </details>
      {project.payments.length > 0 && (
        <details>
          <summary>
            {project.payments.length === 1 ? '1 payment' : `${project.payments.length} payments`}
          </summary>
          <ul className="rows">
            {[...project.payments].reverse().map((payment) => (
              <li key={payment.id} className="entry">
                <span className="entry-text">
                  {relativeDay(payment.paid_on)}
                  <span className="meta">{payment.account_name ?? 'Outside my accounts'}</span>
                </span>
                <Money cents={payment.amount} />
                <button
                  type="button"
                  className="link-btn"
                  disabled={removePayment.isPending}
                  onClick={() => {
                    const question = `Remove this ${formatMoney(payment.amount)} payment? It leaves your account too.`
                    if (window.confirm(question)) removePayment.mutate(payment.id)
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <ErrorText message={removePayment.error?.message} />
        </details>
      )}
    </section>
  )
}

export function FreelancePage() {
  const [open, setOpen] = useState<Open | null>(null)
  const projects = useProjects()
  const accounts = useAccounts()
  const categories = useCategories()
  const now = useNow(projects.data?.some((p) => p.running_since) ?? false)
  const close = () => setOpen(null)

  const ready = projects.data && accounts.data && categories.data
  const active = (projects.data ?? []).filter((p) => !p.archived)
  const archived = (projects.data ?? []).filter((p) => p.archived)

  return (
    <>
      <header className="page-head">
        <h1>Freelance</h1>
        <button type="button" className="btn primary" onClick={() => setOpen({ what: 'new' })}>
          <Icon name="plus" size={18} /> Add project
        </button>
      </header>
      {!ready ? (
        <QueryState queries={[projects, accounts, categories]} />
      ) : (
        <>
          {active.length === 0 && (
            <section className="card">
              <Empty>
                No projects yet. Add one with its price for an hour, then start its timer when you
                work.
              </Empty>
            </section>
          )}
          <div className="columns even">
            {active.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                loadedAt={projects.dataUpdatedAt}
                now={now}
                onOpen={setOpen}
              />
            ))}
          </div>
          {archived.length > 0 && (
            <details className="card">
              <summary>Archived ({archived.length})</summary>
              <ul className="rows">
                {archived.map((project) => (
                  <li key={project.id} className="entry">
                    <span className="entry-text">
                      <span dir="auto">{project.name}</span>
                      <span className="meta">
                        {formatDuration(project.seconds)} · earned {formatMoney(project.earned)} ·
                        paid {formatMoney(project.paid)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setOpen({ what: 'edit', project })}
                    >
                      Edit
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {open?.what === 'pay' && (
            <ProjectPaymentDialog
              project={open.project}
              accounts={accounts.data}
              categories={categories.data}
              onClose={close}
            />
          )}
          {open?.what === 'time' && <SessionDialog project={open.project} onClose={close} />}
          {open?.what === 'session' && (
            <SessionDialog project={open.project} session={open.session} onClose={close} />
          )}
        </>
      )}
      {(open?.what === 'new' || open?.what === 'edit') && (
        <ProjectDialog project={open.what === 'edit' ? open.project : undefined} onClose={close} />
      )}
    </>
  )
}
