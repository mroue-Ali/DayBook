import type { Board, BoardRef, Card, Stage } from '../api/types'

export const STAGES: readonly { value: Stage; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'doing', label: 'Doing' },
  { value: 'done', label: 'Done' },
]

/** A board in an address or a select: "p3" is a freelance project, "l12" a list. */
export const boardKey = ({ project_id, list_id }: BoardRef) =>
  project_id === null ? `l${list_id}` : `p${project_id}`

export function boardRef(key: string): BoardRef | null {
  const match = /^([pl])(\d+)$/.exec(key)
  if (!match) return null
  const id = Number(match[2])
  return match[1] === 'p' ? { project_id: id, list_id: null } : { project_id: null, list_id: id }
}

export const inStage = (board: Board, stage: Stage) =>
  board.cards.filter((card) => card.stage === stage)

/**
 * The card that `moving` lands above when it is dropped on `target` in this column, or null
 * for the end. Undefined when it is already there.
 */
export function beforeId(
  column: Card[],
  moving: number,
  target: number | null,
): number | null | undefined {
  if (target === moving) return undefined
  const at = column.findIndex((card) => card.id === moving)
  if (at !== -1 && (column[at + 1]?.id ?? null) === target) return undefined
  return target
}

/** For the question before a project is deleted. The count is undefined while it isn't known. */
export function cardsLost(count: number | undefined): string {
  if (count === undefined) return 'any work cards too, '
  return count > 0 ? `its work cards too (${count}), ` : ''
}
