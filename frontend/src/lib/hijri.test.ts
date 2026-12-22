import { expect, test } from 'vitest'
import { hijriDate, hijriDays } from './hijri'

test('a Hijri date', () => {
  expect(hijriDate({ year: 1448, month: 7, day: 13 })).toBe('13 Rajab 1448')
})

test('which Hijri days', () => {
  expect(hijriDays([27], 7)).toBe('27 Rajab')
  expect(hijriDays([13, 14, 15], null)).toBe('13–15 of each month')
  expect(hijriDays([1, 3, 4, 5], 1)).toBe('1, 3–5 Muharram')
  expect(hijriDays([-7, -6, -5, -4, -3, -2, -1], 9)).toBe('last 7 days of Ramadan')
  expect(hijriDays([-1], 2)).toBe('last day of Safar')
  expect(hijriDays([-3, -2], 8)).toBe('3, 2 days from the end of Shaban')
  expect(hijriDays(Array.from({ length: 30 }, (_, n) => n + 1), 9)).toBe('all of Ramadan')
})
