import { useState } from 'react'
import { useAimCall, useAims } from '../api/queries'
import type { Aim } from '../api/types'
import { AimDialog, NowAims } from '../components/Aims'
import { Icon } from '../components/Icon'
import { Empty, ErrorText, QueryState } from '../components/ui'
import { AIM_KINDS, lists, MOST_NOW, next } from '../lib/aims'
import { midSentence, relativeDay } from '../lib/dates'
import { labelOf } from '../lib/labels'

type Open = { aim?: Aim; start?: boolean }

export function HabitsPage() {
  const aims = useAims()
  const send = useAimCall()
  const [open, setOpen] = useState<Open | null>(null)

  const head = (
    <header className="page-head">
      <h1>Habits</h1>
      <button type="button" className="btn primary" onClick={() => setOpen({})}>
        <Icon name="plus" size={18} /> Add habit
      </button>
    </header>
  )
  const dialog = open && <AimDialog {...open} onClose={() => setOpen(null)} />
  if (!aims.data) {
    return (
      <>
        {head}
        <QueryState queries={[aims]} />
        {dialog}
      </>
    )
  }

  const { now, later, kept } = lists(aims.data)
  const offered = next(aims.data)
  const full = now.length >= MOST_NOW
  /** Into Now. It asks for the plan first when there is none. */
  const start = (aim: Aim) =>
    aim.plan ? send.mutate({ path: `/aims/${aim.id}/start` }) : setOpen({ aim, start: true })
  const move = (index: number, by: number) => {
    const ids = later.map((aim) => aim.id)
    ;[ids[index], ids[index + by]] = [ids[index + by], ids[index]]
    send.mutate({ path: '/aims/order', method: 'PUT', body: { ids } })
  }

  return (
    <>
      {head}
      <div className="stack habits-page">
        <ErrorText message={send.error?.message} />
        {aims.data.length === 0 && (
          <Empty>
            Add the habits you want to gain or stop. Start with one to three; the rest wait in
            Later.
          </Empty>
        )}
        {(now.length > 0 || offered) && (
          <section className="card">
            <h2>
              Now <span className="count">{now.length}</span>
            </h2>
            <NowAims aims={now} onEdit={(aim) => setOpen({ aim })} />
            {offered && (
              <p className="aim-note">
                {now.length === 0 ? 'Start with: ' : 'Room for one more: '}
                <strong dir="auto">{offered.title}</strong>{' '}
                <button
                  type="button"
                  className="btn small"
                  disabled={send.isPending}
                  onClick={() => start(offered)}
                >
                  Start
                </button>
              </p>
            )}
          </section>
        )}
        {later.length > 0 && (
          <section className="card">
            <h2>
              Later <span className="count">{later.length}</span>
            </h2>
            <ul className="rows">
              {later.map((aim, index) => (
                <li key={aim.id} className="task aim">
                  <button type="button" className="task-body" onClick={() => setOpen({ aim })}>
                    <span className="task-title" dir="auto">
                      {aim.title}
                    </span>
                    <span className="meta">
                      <span className={`chip ${aim.kind}`}>{labelOf(AIM_KINDS, aim.kind)}</span>
                      {aim.plan && <span dir="auto">{aim.plan}</span>}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move up: ${aim.title}`}
                    disabled={index === 0 || send.isPending}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move down: ${aim.title}`}
                    disabled={index === later.length - 1 || send.isPending}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={full || send.isPending}
                    title={full ? 'Three at a time is enough' : undefined}
                    onClick={() => start(aim)}
                  >
                    Start
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {kept.length > 0 && (
          <section className="card">
            <h2>
              Kept <span className="count">{kept.length}</span>
            </h2>
            <ul className="rows">
              {kept.map((aim) => (
                <li key={aim.id} className="task aim">
                  <button type="button" className="task-body" onClick={() => setOpen({ aim })}>
                    <span className="task-title" dir="auto">
                      {aim.title}
                    </span>
                    <span className="meta">
                      Kept since {aim.kept_on && midSentence(relativeDay(aim.kept_on))}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    disabled={send.isPending}
                    onClick={() => send.mutate({ path: `/aims/${aim.id}/later` })}
                  >
                    Back to Later
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={full || send.isPending}
                    title={full ? 'Three at a time is enough' : undefined}
                    onClick={() => start(aim)}
                  >
                    Start again
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {dialog}
    </>
  )
}
