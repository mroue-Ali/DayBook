import { expect, test } from 'vitest'
import type { HabitDay } from '../api/types'
import { dayCount, monthCells, whenLabel } from './habits'

test('a month starts under its own weekday, Monday first', () => {
  const december = monthCells('2026-12') // the 1st is a Tuesday
  expect(december.slice(0, 2)).toEqual([null, '2026-12-01'])
  expect(december).toHaveLength(32)
  expect(december.at(-1)).toBe('2026-12-31')
  expect(monthCells('2027-02')[0]).toBe('2027-02-01') // a Monday
  expect(monthCells('2026-11').slice(5, 7)).toEqual([null, '2026-11-01']) // a Sunday
})

test('when a habit happens', () => {
  const starts_on = '2026-12-10'
  expect(whenLabel({ weekdays: [0, 1, 2, 3, 4, 5, 6], starts_on })).toBe('Every day')
  expect(whenLabel({ weekdays: [0, 3], starts_on })).toBe('Mon, Thu')
  expect(whenLabel({ weekdays: null, starts_on })).toBe('Thu 10 Dec')
})

test('a day says how much was done, and a later one how much is planned', () => {
  const day = (iso: string, ...done: boolean[]): HabitDay => ({
    day: iso,
    habits: done.map((d, id) => ({ id, title: 'x', notes: null, done: d })),
  })
  const now = '2026-12-17'
  expect(dayCount(day('2026-12-16'), now)).toBe('')
  expect(dayCount(day('2026-12-16', true, false, true), now)).toBe('2/3')
  expect(dayCount(day(now, false), now)).toBe('0/1')
  expect(dayCount(day('2026-12-18', false, false, false), now)).toBe('3')
})
