import { useQueryClient } from '@tanstack/react-query'
import { useDeferredValue, useEffect, useState, useSyncExternalStore } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useDiaryDay, useDiaryMonth, useDiarySearch } from '../api/queries'
import type { DiaryDay, DiaryFound } from '../api/types'
import { Icon } from '../components/Icon'
import { Empty, QueryState } from '../components/ui'
import type { SaveState } from '../lib/autosave'
import { longDay, monthName, relativeDay, shiftDay, shiftMonth, today } from '../lib/dates'
import { openPage } from '../lib/diary'

const STATES: Record<SaveState, string> = {
  saved: 'Saved',
  waiting: 'Writing…',
  saving: 'Saving…',
  failed: 'Not saved yet. Trying again…',
  conflict: 'Not saved',
}

function Writer({ loaded, fetching }: { loaded: DiaryDay; fetching: boolean }) {
  const client = useQueryClient()
  const [page] = useState(() => openPage(loaded, client))
  useSyncExternalStore(page.subscribe, page.snapshot)
  useEffect(() => page.receive(loaded), [page, loaded])
  useEffect(() => () => page.flush(), [page])
  const { text, state } = page

  return (
    <>
      <textarea
        className="diary-text"
        dir="auto"
        aria-label={`Diary for ${longDay(loaded.day)}`}
        placeholder="اكتب عن يومك…"
        maxLength={200_000}
        value={text}
        onChange={(e) => page.change(e.target.value)}
      />
      <p className={state === 'failed' || state === 'conflict' ? 'late' : 'hint'} role="status">
        {state === 'saved' && !text ? 'Saved as you write' : STATES[state]}
      </p>
      {state === 'conflict' && (
        <div className="diary-conflict">
          <p>This day was changed on another device. This is what’s there now:</p>
          <blockquote dir="auto">{loaded.text || 'Nothing: it was emptied.'}</blockquote>
          <div className="hijri-move">
            <button
              type="button"
              className="btn small"
              disabled={fetching}
              onClick={() => page.keepMine(loaded)}
            >
              Keep what I wrote
            </button>
            <button
              type="button"
              className="btn small"
              disabled={fetching}
              onClick={() => page.take(loaded)}
            >
              Use the other one
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function Days({ rows, day }: { rows: DiaryFound[]; day: string }) {
  return (
    <ul className="rows">
      {rows.map((row) => (
        <li key={row.day}>
          <Link
            className="task-body diary-day"
            to={`/diary/${row.day}`}
            aria-current={row.day === day ? 'page' : undefined}
          >
            <strong>{relativeDay(row.day)}</strong>
            <span className="meta" dir="auto">
              {row.snippet}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function MonthDays({ day }: { day: string }) {
  const [month, setMonth] = useState(day.slice(0, 7))
  const query = useDiaryMonth(month)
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
        <h2>{monthName(month)}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next month"
          disabled={month >= today().slice(0, 7)}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <Icon name="right" />
        </button>
      </div>
      {!query.data ? (
        <QueryState queries={[query]} />
      ) : query.data.length === 0 ? (
        <Empty>Nothing written this month.</Empty>
      ) : (
        <Days rows={query.data} day={day} />
      )}
    </>
  )
}

function Found({ q, day }: { q: string; day: string }) {
  const query = useDiarySearch(q)
  if (!query.data) return <QueryState queries={[query]} />
  if (query.data.length === 0) return <Empty>No day has that.</Empty>
  return <Days rows={query.data} day={day} />
}

export function DiaryPage() {
  const navigate = useNavigate()
  const { day = '' } = useParams()
  const now = today()
  // The address keeps the day, so writing past midnight stays on the page it started on.
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || day > now) return <Navigate to={`/diary/${now}`} replace />
  const go = (to: string) => navigate(`/diary/${to}`)

  return (
    <>
      <header className="page-head">
        <h1>Diary</h1>
        {day !== now && (
          <button type="button" className="btn" onClick={() => go(now)}>
            Today
          </button>
        )}
      </header>
      <div className="columns">
        <section className="card">
          <div className="month diary-head">
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous day"
              onClick={() => go(shiftDay(day, -1))}
            >
              <Icon name="left" />
            </button>
            <h2>{longDay(day)}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next day"
              disabled={day === now}
              onClick={() => go(shiftDay(day, 1))}
            >
              <Icon name="right" />
            </button>
            <input
              type="date"
              aria-label="Go to a day"
              value={day}
              max={now}
              onChange={(e) => e.target.value && go(e.target.value)}
            />
          </div>
          <Day key={day} day={day} />
        </section>
        <Side day={day} />
      </div>
    </>
  )
}

function Day({ day }: { day: string }) {
  const query = useDiaryDay(day)
  if (!query.data) return <QueryState queries={[query]} />
  return <Writer loaded={query.data} fetching={query.isFetching} />
}

function Side({ day }: { day: string }) {
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  return (
    <section className="card diary-side">
      <label className="search">
        <Icon name="search" size={18} />
        <input
          type="search"
          dir="auto"
          aria-label="Search the diary"
          placeholder="Search the diary"
          maxLength={200}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {q ? <Found q={q} day={day} /> : <MonthDays key={day.slice(0, 7)} day={day} />}
    </section>
  )
}
