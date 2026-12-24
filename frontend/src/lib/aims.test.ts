import { expect, test } from 'vitest'
import type { Aim } from '../api/types'
import { lists, marked, next, planHint, progress } from './aims'

const aim = (changes: Partial<Aim> = {}): Aim => ({
  id: 1,
  title: 'Cold shower',
  kind: 'gain',
  plan: 'After I wake, I shower cold',
  state: 'now',
  started_on: '2026-12-01',
  kept_on: null,
  today: false,
  yesterday: false,
  can_yesterday: true,
  done: 0,
  of: 0,
  clean_days: null,
  ready: false,
  slips: [],
  ...changes,
})

test('the three lists keep the order they came in', () => {
  const all = [
    aim({ id: 1 }),
    aim({ id: 2, state: 'later' }),
    aim({ id: 3, state: 'kept' }),
    aim({ id: 4, state: 'later' }),
  ]
  const { now, later, kept } = lists(all)
  expect(now.map((a) => a.id)).toEqual([1])
  expect(later.map((a) => a.id)).toEqual([2, 4])
  expect(kept.map((a) => a.id)).toEqual([3])
})

test('how a habit is going', () => {
  expect(progress(aim({ done: 12, of: 14 }))).toBe('12 of 14 days')
  expect(progress(aim({ done: 0, of: 1 }))).toBe('0 of 1 day')
  expect(progress(aim({ kind: 'stop', clean_days: 9 }))).toBe('9 clean days')
  expect(progress(aim({ kind: 'stop', clean_days: 1 }))).toBe('1 clean day')
  expect(progress(aim({ kind: 'stop', clean_days: 0 }))).toBe('0 clean days')
  expect(progress(aim({ state: 'later' }))).toBe('')
  expect(progress(aim({ state: 'kept', kind: 'stop' }))).toBe('')
})

test('the plan is asked for in the shape of its kind', () => {
  expect(planHint('gain')).toBe('After ___, I ___')
  expect(planHint('stop')).toBe('When ___, I ___ instead')
})

test('the next habit is offered only while Now has room', () => {
  const later = aim({ id: 9, state: 'later' })
  expect(next([aim(), aim({ id: 2 }), later, aim({ id: 10, state: 'later' })])).toBe(later)
  expect(next([aim(), aim({ id: 2 }), aim({ id: 3 }), later])).toBeUndefined()
  expect(next([aim()])).toBeUndefined()
})

test('a habit with days marked this time round', () => {
  expect(marked(aim())).toBe(false)
  expect(marked(aim({ done: 1, of: 14 }))).toBe(true)
  expect(marked(aim({ today: true }))).toBe(true)
  expect(marked(aim({ kind: 'stop', slips: [{ day: '2026-11-01', note: null }] }))).toBe(true)
})
