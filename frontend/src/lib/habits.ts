import type { DayHabit, DayPart, Habit, HabitDay, Prayer } from '../api/types'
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

export const PARTS: { value: DayPart | null; label: string; short: string }[] = [
  { value: 'morning', label: 'Dawn and morning', short: 'Dawn' },
  { value: 'noon', label: 'Noon and afternoon', short: 'Noon' },
  { value: 'night', label: 'Evening and night', short: 'Night' },
  { value: null, label: 'Any time', short: 'Any time' },
]

/** The part of the day it is now, for opening the right group. */
export function partAt(hour: number): DayPart {
  if (hour < 12) return 'morning'
  return hour < 17 ? 'noon' : 'night'
}

export const PRAYERS: { value: Prayer; label: string }[] = [
  { value: 'fajr', label: 'Fajr' },
  { value: 'dhuhr', label: 'Dhuhr' },
  { value: 'asr', label: 'Asr' },
  { value: 'maghrib', label: 'Maghrib' },
  { value: 'isha', label: 'Isha' },
]

/** Often prayed one after the other. */
export const TOGETHER: { label: string; prayers: Prayer[] }[] = [
  { label: 'Dhuhr and Asr', prayers: ['dhuhr', 'asr'] },
  { label: 'Maghrib and Isha', prayers: ['maghrib', 'isha'] },
]

/** The prayers, what is only for this day in the order of the day, and the other daily ones. */
export function splitDay(habits: DayHabit[]) {
  const order = (h: DayHabit) => PARTS.findIndex((p) => p.value === h.part)
  const nth = (h: DayHabit) => PRAYERS.findIndex((p) => p.value === h.prayer)
  const others = habits.filter((h) => !h.prayer)
  const extras = others.filter((h) => h.daily)
  return {
    prayers: habits.filter((h) => h.prayer).sort((a, b) => nth(a) - nth(b)),
    special: others.filter((h) => !h.daily).sort((a, b) => order(a) - order(b)),
    extras,
    parts: PARTS.map((p) => ({ ...p, habits: extras.filter((h) => h.part === p.value) })).filter(
      (p) => p.habits.length > 0,
    ),
  }
}

export type Tick = { ids: number[]; day: string; done: boolean }

export const withTick = (days: HabitDay[], { ids, day, done }: Tick): HabitDay[] =>
  days.map((d) =>
    d.day === day
      ? { ...d, habits: d.habits.map((h) => (ids.includes(h.id) ? { ...h, done } : h)) }
      : d,
  )

/** A row for each prayer and daily act of the last day; null where a day didn't have it. A
 * changed habit is another one with the same name, so they are matched by what they are. */
export function weekRows(days: HabitDay[]) {
  const last = days.at(-1)
  if (!last) return []
  const { prayers, extras } = splitDay(last.habits)
  const same = (a: DayHabit, b: DayHabit) =>
    a.id === b.id || (a.prayer ? a.prayer === b.prayer : !b.prayer && a.title === b.title)
  return [...prayers, ...extras].map((habit) => ({
    habit,
    cells: days.map((d) => d.habits.find((h) => same(habit, h))?.done ?? null),
  }))
}

export const doneOf = (habits: DayHabit[]) =>
  `${habits.filter((h) => h.done).length} of ${habits.length}`

/** "2/3" done up to today, "3" planned after it, nothing for an empty day */
export function dayCount({ day, habits }: Pick<HabitDay, 'day' | 'habits'>, today: string): string {
  if (habits.length === 0) return ''
  if (day > today) return String(habits.length)
  return `${habits.filter((h) => h.done).length}/${habits.length}`
}
