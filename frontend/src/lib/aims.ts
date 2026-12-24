import type { Aim, AimKind } from '../api/types'

/** How many habits can be worked on at once. The server refuses more. */
export const MOST_NOW = 3

export const AIM_KINDS: { value: AimKind; label: string }[] = [
  { value: 'gain', label: 'Gain' },
  { value: 'stop', label: 'Stop' },
]

export function lists(aims: Aim[]) {
  const of = (state: Aim['state']) => aims.filter((aim) => aim.state === state)
  return { now: of('now'), later: of('later'), kept: of('kept') }
}

const days = (count: number, word = 'day') => `${count} ${word}${count === 1 ? '' : 's'}`

/** How a habit in Now is going. Nothing for the others. */
export function progress(aim: Aim): string {
  if (aim.state !== 'now') return ''
  if (aim.kind === 'gain') return `${aim.done} of ${days(aim.of)}`
  return days(aim.clean_days ?? 0, 'clean day')
}

export const planHint = (kind: AimKind) =>
  kind === 'gain' ? 'After ___, I ___' : 'When ___, I ___ instead'

/** The first habit waiting, while Now has room for it. */
export function next(aims: Aim[]): Aim | undefined {
  const { now, later } = lists(aims)
  return now.length < MOST_NOW ? later[0] : undefined
}

/** Whether days are recorded on it, as far as the page can tell: its kind can't change then. */
export const marked = (aim: Aim) =>
  aim.done > 0 || aim.today || aim.yesterday || aim.slips.length > 0
