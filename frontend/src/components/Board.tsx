import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { api } from '../api/client'
import { useAllDone, useSave } from '../api/queries'
import type { Board, Card, Stage } from '../api/types'
import { dueLabel, relativeDay } from '../lib/dates'
import { STAGES, beforeId, inStage } from '../lib/work'
import { Icon } from './Icon'
import { ErrorText, QueryState, Segmented } from './ui'

function CardFace({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const due = card.due_on && card.stage !== 'done' ? dueLabel(card.due_on) : null
  return (
    <button type="button" className="work-card" onClick={onOpen}>
      <span dir="auto">{card.title}</span>
      <span className="meta">
        {card.important && <span className="chip important">Important</span>}
        {due && <span className={due.late ? 'late' : ''}>{due.text}</span>}
        {card.done_on && <span>{relativeDay(card.done_on)}</span>}
        {card.notes && <span>Notes</span>}
      </span>
    </button>
  )
}

function AddCard({ board, stage }: { board: Board; stage: Stage }) {
  const [title, setTitle] = useState('')
  const save = useSave(() =>
    api('/work/cards', 'POST', {
      project_id: board.project_id,
      list_id: board.list_id,
      stage,
      title,
    }),
  )
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || save.isPending) return
    save.mutate(undefined, { onSuccess: () => setTitle('') })
  }
  return (
    <form className="add-card" onSubmit={submit}>
      <input
        dir="auto"
        aria-label="New card"
        placeholder="Add a card"
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button type="submit" className="icon-btn" aria-label="Add card" disabled={save.isPending}>
        <Icon name="plus" size={18} />
      </button>
      <ErrorText message={save.error?.message} />
    </form>
  )
}

/** The finished cards that are too old for the board itself. */
function OlderDone({ board, onOpen }: { board: Board; onOpen: (card: Card) => void }) {
  const query = useAllDone(board)
  if (!query.data) return <QueryState queries={[query]} />
  const shown = new Set(board.cards.map((card) => card.id))
  return (
    <ul className="work-cards">
      {query.data
        .filter((card) => !shown.has(card.id))
        .map((card) => (
          <li key={card.id}>
            <CardFace card={card} onOpen={() => onOpen(card)} />
          </li>
        ))}
    </ul>
  )
}

type Spot = { stage: Stage; card: number | null }

/**
 * A board's columns. Cards are dragged with a mouse; on a phone they move from their dialog.
 * `openOnly` leaves out Done and adding, for the view of every board at once.
 */
export function BoardColumns({
  board,
  openOnly = false,
  onOpen,
}: {
  board: Board
  openOnly?: boolean
  onOpen: (card: Card) => void
}) {
  // Only one column fits on a phone.
  const [visible, setVisible] = useState<Stage>('todo')
  const [older, setOlder] = useState(false)
  // The ref is there at once, so even a quick drop finds it. The state is for how it looks.
  const dragged = useRef<Card | null>(null)
  const [dragging, setDragging] = useState<Card | null>(null)
  const [over, setOver] = useState<Spot | null>(null)
  const move = useSave(({ card, spot }: { card: Card; spot: Spot }) =>
    api(`/work/cards/${card.id}/move`, 'POST', {
      project_id: board.project_id,
      list_id: board.list_id,
      stage: spot.stage,
      before_id: spot.card,
    }),
  )
  const stages = openOnly ? STAGES.filter((s) => s.value !== 'done') : STAGES

  const pick = (card: Card | null) => {
    dragged.current = card
    setDragging(card)
    setOver(null)
  }
  // Both dragenter and dragover have to be accepted, or a quick drop is refused.
  const hover = (event: DragEvent, spot: Spot) => {
    if (!dragged.current) return
    event.preventDefault()
    event.stopPropagation()
    if (over?.stage !== spot.stage || over.card !== spot.card) setOver(spot)
  }
  const drop = (event: DragEvent, spot: Spot) => {
    const card = dragged.current
    if (!card) return
    event.preventDefault()
    event.stopPropagation()
    pick(null)
    // Done is ordered by day, so there is no place to choose inside it.
    if (spot.stage === 'done') {
      if (card.stage !== 'done') move.mutate({ card, spot: { ...spot, card: null } })
      return
    }
    const before = beforeId(inStage(board, spot.stage), card.id, spot.card)
    if (before !== undefined) move.mutate({ card, spot: { ...spot, card: before } })
  }

  return (
    <>
      {!openOnly && (
        <div className="stage-switch">
          <Segmented
            label="Column"
            value={visible}
            options={STAGES.map((s) => ({
              value: s.value,
              label: `${s.label} ${inStage(board, s.value).length}`,
            }))}
            onChange={setVisible}
          />
        </div>
      )}
      <ErrorText message={move.error?.message} />
      <div className={openOnly ? 'board open-only' : 'board'}>
        {stages.map(({ value: stage, label }) => {
          const cards = inStage(board, stage)
          const classes = ['board-column']
          if (stage === visible) classes.push('visible')
          if (cards.length === 0) classes.push('empty')
          if (over?.stage === stage && (over.card === null || stage === 'done')) {
            classes.push('drop')
          }
          const end: Spot = { stage, card: null }
          return (
            <section
              key={stage}
              className={classes.join(' ')}
              aria-label={label}
              onDragEnter={(e) => hover(e, end)}
              onDragOver={(e) => hover(e, end)}
              onDrop={(e) => drop(e, end)}
            >
              <h3>
                {label} <span className="count">{cards.length}</span>
              </h3>
              {!openOnly && <AddCard board={board} stage={stage} />}
              <ul className="work-cards">
                {cards.map((card) => {
                  const spot: Spot = { stage, card: card.id }
                  const target = stage !== 'done' && over?.card === card.id
                  return (
                    <li
                      key={card.id}
                      draggable
                      className={
                        target ? 'drop' : dragging?.id === card.id ? 'dragging' : undefined
                      }
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move'
                        // Firefox starts a drag only when it carries something.
                        e.dataTransfer.setData('text/plain', card.title)
                        pick(card)
                      }}
                      onDragEnd={() => pick(null)}
                      onDragEnter={(e) => hover(e, spot)}
                      onDragOver={(e) => hover(e, spot)}
                      onDrop={(e) => drop(e, spot)}
                    >
                      <CardFace card={card} onOpen={() => onOpen(card)} />
                    </li>
                  )
                })}
              </ul>
              {stage === 'done' && !openOnly && board.older_done > 0 && (
                <>
                  {older && <OlderDone board={board} onOpen={onOpen} />}
                  <button type="button" className="link-btn" onClick={() => setOlder(!older)}>
                    {older ? 'Hide older' : `Show older (${board.older_done})`}
                  </button>
                </>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}
