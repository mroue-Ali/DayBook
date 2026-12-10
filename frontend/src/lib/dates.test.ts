import { expect, test } from 'vitest'
import { dueLabel, relativeDay, shiftMonth, toISO, midSentence } from './dates'

test('toISO uses the local day, not UTC', () => {
  expect(toISO(new Date(2026, 11, 3, 0, 30))).toBe('2026-12-03')
  expect(toISO(new Date(2026, 11, 3, 23, 30))).toBe('2026-12-03')
})

test('shiftMonth crosses years', () => {
  expect(shiftMonth('2026-12', 1)).toBe('2027-01')
  expect(shiftMonth('2026-01', -1)).toBe('2025-12')
})

test('relativeDay', () => {
  expect(relativeDay('2026-12-03', '2026-12-03')).toBe('Today')
  expect(relativeDay('2026-12-04', '2026-12-03')).toBe('Tomorrow')
  expect(relativeDay('2026-12-02', '2026-12-03')).toBe('Yesterday')
  expect(relativeDay('2026-12-20', '2026-12-03')).toBe('20 Dec')
  expect(relativeDay('2027-01-20', '2026-12-03')).toBe('20 Jan 2027')
})

test('dueLabel says how late something is', () => {
  expect(dueLabel('2026-12-03', '2026-12-03')).toEqual({ text: 'Today', late: false })
  expect(dueLabel('2026-12-02', '2026-12-03')).toEqual({ text: '1 day late', late: true })
  expect(dueLabel('2026-11-30', '2026-12-03')).toEqual({ text: '3 days late', late: true })
})

test('day words are lowered inside a sentence, dates are not', () => {
  expect(midSentence('Today')).toBe('today')
  expect(midSentence('14 Dec')).toBe('14 Dec')
})
