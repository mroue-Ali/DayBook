import { expect, test } from 'vitest'
import { formatClock, formatDuration, parseDuration, worth } from './time'

test('durations read as hours and minutes', () => {
  expect(formatDuration(5400)).toBe('1h 30m')
  expect(formatDuration(3900)).toBe('1h 05m')
  expect(formatDuration(300)).toBe('5m')
  expect(formatDuration(20)).toBe('0m')
})

test('a running timer shows seconds', () => {
  expect(formatClock(5025)).toBe('1:23:45')
  expect(formatClock(59)).toBe('0:00:59')
})

test('hours and minutes become seconds', () => {
  expect(parseDuration('1', '30')).toBe(5400)
  expect(parseDuration('', '45')).toBe(2700)
  expect(parseDuration('2', '')).toBe(7200)
  expect(parseDuration('24', '')).toBe(86_400)
})

test('nothing, nonsense and more than a day are refused', () => {
  expect(parseDuration('', '')).toBeNull()
  expect(parseDuration('0', '0')).toBeNull()
  expect(parseDuration('1.5', '')).toBeNull()
  expect(parseDuration('24', '1')).toBeNull()
})

test('time is worth its price, rounded like the server does', () => {
  expect(worth(5400, 2000)).toBe(3000)
  expect(worth(2, 1000)).toBe(1)
  expect(worth(1, 1000)).toBe(0)
})
