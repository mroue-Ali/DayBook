import { expect, test } from 'vitest'
import type { DayHabit } from '../api/types'
import { dayCount, monthCells, partAt, splitDay, weekRows, whenLabel, withTick } from './habits'

test('a month starts under its own weekday, Monday first', () => {
  const december = monthCells('2026-12') // the 1st is a Tuesday
  expect(december.slice(0, 2)).toEqual([null, '2026-12-01'])
  expect(december).toHaveLength(32)
  expect(december.at(-1)).toBe('2026-12-31')
  expect(monthCells('2027-02')[0]).toBe('2027-02-01') // a Monday
  expect(monthCells('2026-11').slice(5, 7)).toEqual([null, '2026-11-01']) // a Sunday
})

test('when a habit happens', () => {
  const once = {
    starts_on: '2026-12-10',
    weekdays: null,
    hijri_days: null,
    hijri_month: null,
    hijri_eve: false,
  }
  expect(whenLabel({ ...once, weekdays: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day')
  expect(whenLabel({ ...once, weekdays: [0, 3] })).toBe('Mon, Thu')
  expect(whenLabel(once)).toBe('Thu 10 Dec')
  const eve = { ...once, hijri_days: [27], hijri_month: 7, hijri_eve: true }
  expect(whenLabel(eve)).toBe('Eve of 27 Rajab')
  expect(whenLabel({ ...once, weekdays: [3], hijri_days: [1, 2] })).toBe(
    'Thu, 1–2 of each month',
  )
})

const row = (more: Partial<DayHabit>): DayHabit => ({
  id: 1,
  title: 'x',
  notes: null,
  done: false,
  part: null,
  prayer: null,
  daily: true,
  ...more,
})

test('a day is split into prayers, what is only for it, and the other daily ones by part', () => {
  const day = splitDay([
    row({ id: 1, part: 'night' }),
    row({ id: 2, part: 'night', daily: false }),
    row({ id: 3 }),
    row({ id: 4, part: 'morning', daily: false }),
    row({ id: 5, part: 'morning' }),
    row({ id: 6, part: 'night', prayer: 'isha' }),
    row({ id: 7, part: 'morning', prayer: 'fajr' }),
  ])
  expect(day.prayers.map((h) => h.id)).toEqual([7, 6])
  expect(day.special.map((h) => h.id)).toEqual([4, 2])
  expect(day.parts.map((p) => [p.label, p.habits.map((h) => h.id)])).toEqual([
    ['Dawn and morning', [5]],
    ['Evening and night', [1]],
    ['Any time', [3]],
  ])
})

test('the part of the day by the hour', () => {
  expect([0, 11, 12, 16, 17, 23].map(partAt)).toEqual([
    'morning',
    'morning',
    'noon',
    'noon',
    'night',
    'night',
  ])
})

test('a day says how much was done, and a later one how much is planned', () => {
  const day = (iso: string, ...done: boolean[]) => ({
    day: iso,
    habits: done.map((d, id) => row({ id, done: d })),
  })
  const now = '2026-12-17'
  expect(dayCount(day('2026-12-16'), now)).toBe('')
  expect(dayCount(day('2026-12-16', true, false, true), now)).toBe('2/3')
  expect(dayCount(day(now, false), now)).toBe('0/1')
  expect(dayCount(day('2026-12-18', false, false, false), now)).toBe('3')
})

const on = (day: string, ...habits: DayHabit[]) => ({ day, hijri: null, events: [], habits })

test('a tick changes only its day', () => {
  const days = [on('2026-12-21', row({})), on('2026-12-22', row({}), row({ id: 2 }), row({ id: 3 }))]
  const after = withTick(days, { ids: [1, 2], day: '2026-12-22', done: true })
  expect(after.map((d) => d.habits.map((h) => h.done))).toEqual([[false], [true, true, false]])
})

test('the week has a row for each daily act, also when it was changed on the way', () => {
  const rows = weekRows([
    on('2026-12-20', row({ id: 9, title: 'Gone' })),
    on(
      '2026-12-21',
      row({ id: 1, title: 'Fajr prayer', prayer: 'fajr', done: true }),
      row({ id: 2, title: 'Quran', done: true }),
    ),
    on(
      '2026-12-22',
      row({ id: 3, title: 'Quran' }),
      row({ id: 4, title: 'Fast', daily: false }),
      row({ id: 5, title: 'صلاة الفجر', prayer: 'fajr' }),
    ),
  ])
  expect(rows.map((r) => [r.habit.id, r.cells])).toEqual([
    [5, [null, true, false]],
    [3, [null, true, false]],
  ])
  expect(weekRows([])).toEqual([])
})
