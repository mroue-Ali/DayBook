import { Link } from 'react-router'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import type { Board, Card } from '../api/types'
import { dueLabel } from '../lib/dates'
import { boardKey, inStage } from '../lib/work'
import { Icon } from './Icon'
import { ErrorText } from './ui'

function DueCard({ card }: { card: Card }) {
  const finish = useSave(() =>
    api(`/work/cards/${card.id}/move`, 'POST', {
      project_id: card.project_id,
      list_id: card.list_id,
      stage: 'done',
    }),
  )
  const due = card.due_on ? dueLabel(card.due_on) : null
  return (
    <li className="task">
      <button
        type="button"
        className="tick"
        disabled={finish.isPending}
        onClick={() => finish.mutate()}
        aria-label={`Done: ${card.title}`}
      >
        <Icon name="check" size={14} />
      </button>
      <Link className="task-body" to={`/todos/work/${boardKey(card)}`}>
        <span className="task-title" dir="auto">
          {card.title}
        </span>
        <span className="meta">
          {card.important && <span className="chip important">Important</span>}
          <span className="chip work" dir="auto">
            {card.board}
          </span>
          {due && <span className={due.late ? 'late' : ''}>{due.text}</span>}
        </span>
      </Link>
      <ErrorText message={finish.error?.message} />
    </li>
  )
}

/** Work that is due or late, from every board. */
export function DueCards({ cards }: { cards: Card[] }) {
  if (cards.length === 0) return null
  return (
    <ul className="rows">
      {cards.map((card) => (
        <DueCard key={card.id} card={card} />
      ))}
    </ul>
  )
}

/** Cards finished today. Undo puts one back on top of To do. */
export function DoneCards({ cards, boards }: { cards: Card[]; boards: Board[] }) {
  const undo = useSave((card: Card) => {
    const board = boards.find((b) => boardKey(b) === boardKey(card))
    return api(`/work/cards/${card.id}/move`, 'POST', {
      project_id: card.project_id,
      list_id: card.list_id,
      stage: 'todo',
      before_id: board ? (inStage(board, 'todo')[0]?.id ?? null) : null,
    })
  })
  if (cards.length === 0) return null
  return (
    <>
      <ErrorText message={undo.error?.message} />
      <ul className="rows">
        {cards.map((card) => (
          <li key={card.id} className="task done">
            <span className="tick" aria-hidden="true">
              <Icon name="check" size={14} />
            </span>
            <span className="task-body">
              <span className="task-title" dir="auto">
                {card.title}
              </span>
              <span className="meta" dir="auto">
                {card.board}
              </span>
            </span>
            <button
              type="button"
              className="link-btn"
              disabled={undo.isPending}
              onClick={() => undo.mutate(card)}
              aria-label={`Undo: ${card.title}`}
            >
              Undo
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
