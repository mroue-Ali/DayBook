import { describe, expect, test } from 'vitest'
import { formatMoney, parseMoney, toInput } from './money'

describe('parseMoney', () => {
  test.each([
    ['12.50', 1250],
    ['12.5', 1250],
    ['12,5', 1250],
    ['12', 1200],
    ['.5', 50],
    ['$ 1,250', 125000],
    ['1,250.75', 125075],
    ['1,234,567', 123456700],
    ['0.29', 29], // 0.29 * 100 is 28.999… in floating point
    ['0', 0],
  ])('%s', (text, cents) => expect(parseMoney(text)).toBe(cents))

  test.each(['', 'abc', '1.2.3', '12.345', '1,25,0', '-5', '99999999999999'])('refuses %j', (text) =>
    expect(parseMoney(text)).toBeNull(),
  )
})

test('formatMoney', () => {
  expect(formatMoney(125075)).toBe('$1,250.75')
  expect(formatMoney(-5)).toBe('-$0.05')
  expect(formatMoney(0)).toBe('$0.00')
})

test('toInput round-trips', () => {
  for (const cents of [0, 5, 1250, 123456789]) expect(parseMoney(toInput(cents))).toBe(cents)
})
