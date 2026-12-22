import type { DayHabit, DayPart, Habit, HabitDay } from '../api/types'
import { shortDay } from './dates'
import { hijriDays } from './hijri'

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

type When = Pick<Habit, 'weekdays' | 'starts_on' | 'hijri_days' | 'hijri_month' | 'hijri_eve'>

/** "Every day", "Mon, Thu", "Thu 10 Dec", "27 Rajab" or "Thu, 1–7 of each month" */
export function whenLabel({ weekdays, starts_on, hijri_days, hijri_month, hijri_eve }: When) {
  const week = weekdays?.length === WEEKDAYS.length ? 'Every day' : weekdayNames(weekdays)
  if (!hijri_days) return week ?? shortDay(starts_on)
  const days = hijriDays(hijri_days, hijri_month)
  return `${hijri_eve ? 'Eve of ' : ''}${week ? `${week}, ` : ''}${days}`
}

const weekdayNames = (weekdays: number[] | null) =>
  weekdays?.map((n) => WEEKDAYS[n]).join(', ')

export const PARTS: { value: DayPart | null; label: string }[] = [
  { value: 'morning', label: 'Dawn and morning' },
  { value: 'noon', label: 'Noon and afternoon' },
  { value: 'night', label: 'Evening and night' },
  { value: null, label: 'Any time' },
]

/** The part of the day it is now, for opening the right group. */
export function partAt(hour: number): DayPart {
  if (hour < 12) return 'morning'
  return hour < 17 ? 'noon' : 'night'
}

/** What is only for this day, in the order of the day; and the daily ones by part. */
export function splitDay(habits: DayHabit[]) {
  const order = (h: DayHabit) => PARTS.findIndex((p) => p.value === h.part)
  const daily = habits.filter((h) => h.daily)
  return {
    special: habits.filter((h) => !h.daily).sort((a, b) => order(a) - order(b)),
    daily,
    parts: PARTS.map((p) => ({ ...p, habits: daily.filter((h) => h.part === p.value) })).filter(
      (p) => p.habits.length > 0,
    ),
  }
}

export const doneOf = (habits: DayHabit[]) =>
  `${habits.filter((h) => h.done).length} of ${habits.length}`

/** "2/3" done up to today, "3" planned after it, nothing for an empty day */
export function dayCount({ day, habits }: Pick<HabitDay, 'day' | 'habits'>, today: string): string {
  if (habits.length === 0) return ''
  if (day > today) return String(habits.length)
  return `${habits.filter((h) => h.done).length}/${habits.length}`
}
