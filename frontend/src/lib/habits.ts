import type { Habit, HabitDay } from '../api/types'
import { shortDay } from './dates'

/** Monday first, like the numbers the API uses. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const EVERY_DAY = WEEKDAYS.map((_, n) => n)

/** The days of a "2026-12" month, after one null for each empty square before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const [year, m] = month.split('-').map(Number)
  const before = (new Date(year, m - 1, 1).getDay() + 6) % 7
  const length = new Date(year, m, 0).getDate()
  return [
    ...Array<null>(before).fill(null),
    ...Array.from({ length }, (_, n) => `${month}-${String(n + 1).padStart(2, '0')}`),
  ]
}

/** "Every day", "Mon, Thu" or "Thu 10 Dec" */
export function whenLabel({ weekdays, starts_on }: Pick<Habit, 'weekdays' | 'starts_on'>) {
  if (!weekdays) return shortDay(starts_on)
  if (weekdays.length === WEEKDAYS.length) return 'Every day'
  return weekdays.map((n) => WEEKDAYS[n]).join(', ')
}

/** "2/3" done up to today, "3" planned after it, nothing for an empty day */
export function dayCount({ day, habits }: HabitDay, today: string): string {
  if (habits.length === 0) return ''
  if (day > today) return String(habits.length)
  return `${habits.filter((h) => h.done).length}/${habits.length}`
}
