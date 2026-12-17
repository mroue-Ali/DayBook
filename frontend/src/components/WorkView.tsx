import { useState } from 'react'
import { Link, NavLink } from 'react-router'
import { api } from '../api/client'
import { useSave, useWork } from '../api/queries'
import type { Board, Card } from '../api/types'
import { boardKey } from '../lib/work'
import { BoardColumns } from './Board'
import { CardDialog, ListDialog } from './CardDialogs'
import { Icon } from './Icon'
import { Empty, ErrorText, QueryState } from './ui'

const hasOpen = (board: Board) => board.cards.some((card) => card.stage !== 'done')

function ArchivedLists({ lists }: { lists: Board[] }) {
  const restore = useSave((list: Board) =>
    api(`/work/lists/${list.list_id}`, 'PATCH', { archived: false }),
  )
  return (
    <details className="card">
      <summary>Archived lists ({lists.length})</summary>
      <ErrorText message={restore.error?.message} />
      <ul className="rows">
        {lists.map((list) => (
          <li key={boardKey(list)} className="entry">
            <span className="entry-text">
              <span dir="auto">{list.name}</span>
              <span className="meta">{list.total === 1 ? '1 card' : `${list.total} cards`}</span>
            </span>
            <button
              type="button"
              className="link-btn"
              disabled={restore.isPending}
              onClick={() => restore.mutate(list)}
              aria-label={`Bring back: ${list.name}`}
            >
              Bring back
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** Work: one board by its key ("p3" or "l12"), or what is open on all of them. */
export function WorkView({ board: key }: { board?: string }) {
  const query = useWork()
  const [card, setCard] = useState<Card | null>(null)
  const [list, setList] = useState<Board | 'new' | null>(null)
  if (!query.data) return <QueryState queries={[query]} />

  const boards = query.data.filter((b) => !b.archived)
  const archived = query.data.filter((b) => b.archived && b.list_id !== null)
  const chosen = boards.find((b) => boardKey(b) === key)
  const open = boards.filter(hasOpen)

  return (
    <div className="stack">
      <nav className="boards" aria-label="Boards">
        <Link to="/todos/work" aria-current={chosen ? undefined : 'page'}>
          All
        </Link>
        {boards.map((b) => (
          <NavLink key={boardKey(b)} to={`/todos/work/${boardKey(b)}`} dir="auto">
            {b.name}
          </NavLink>
        ))}
        <button type="button" className="link-btn" onClick={() => setList('new')}>
          <Icon name="plus" size={16} /> Add list
        </button>
      </nav>
      {chosen ? (
        <section className="card">
          <div className="side-head">
            <h2 dir="auto">{chosen.name}</h2>
            {chosen.list_id !== null ? (
              <button type="button" className="link-btn" onClick={() => setList(chosen)}>
                Edit list
              </button>
            ) : (
              <Link className="text-link" to="/freelance">
                Time and money <Icon name="arrow" size={16} />
              </Link>
            )}
          </div>
          {/* A new board starts fresh: its own column on a phone, no older cards open. */}
          <BoardColumns key={boardKey(chosen)} board={chosen} onOpen={setCard} />
        </section>
      ) : open.length === 0 ? (
        <section className="card">
          <Empty>
            {boards.length === 0
              ? 'No boards yet. Add a list, or a project in Freelance.'
              : 'Nothing open. Choose a board to add a card.'}
          </Empty>
        </section>
      ) : (
        open.map((b) => (
          <section key={boardKey(b)} className="card">
            <h2 className="board-name">
              <Link to={`/todos/work/${boardKey(b)}`} dir="auto">
                {b.name}
              </Link>
            </h2>
            <BoardColumns board={b} openOnly onOpen={setCard} />
          </section>
        ))
      )}
      {archived.length > 0 && <ArchivedLists lists={archived} />}
      {card && <CardDialog card={card} boards={boards} onClose={() => setCard(null)} />}
      {list && (
        <ListDialog list={list === 'new' ? undefined : list} onClose={() => setList(null)} />
      )}
    </div>
  )
}
