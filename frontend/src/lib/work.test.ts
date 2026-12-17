import { expect, test } from 'vitest'
import type { Card } from '../api/types'
import { beforeId, boardKey, boardRef, cardsLost } from './work'

test('a board has a key for its address', () => {
  expect(boardKey({ project_id: 3, list_id: null })).toBe('p3')
  expect(boardKey({ project_id: null, list_id: 12 })).toBe('l12')
  expect(boardRef('p3')).toEqual({ project_id: 3, list_id: null })
  expect(boardRef('l12')).toEqual({ project_id: null, list_id: 12 })
  for (const bad of ['x', 'p', 'p3x', '3', '']) expect(boardRef(bad)).toBeNull()
})

test('where a dropped card goes', () => {
  const column = [1, 2, 3].map((id) => ({ id }) as Card)
  expect(beforeId(column, 3, 1)).toBe(1)
  expect(beforeId(column, 1, 3)).toBe(3)
  expect(beforeId(column, 1, null)).toBeNull()
  expect(beforeId(column, 9, 2)).toBe(2) // from another column
  expect(beforeId(column, 9, null)).toBeNull()
  expect(beforeId([], 9, null)).toBeNull()
})

test('a drop that changes nothing', () => {
  const column = [1, 2, 3].map((id) => ({ id }) as Card)
  expect(beforeId(column, 1, 2)).toBeUndefined() // already right above it
  expect(beforeId(column, 3, null)).toBeUndefined() // already last
  expect(beforeId(column, 2, 2)).toBeUndefined()
})

test('deleting a project always says what happens to its cards', () => {
  expect(cardsLost(3)).toBe('its work cards too (3), ')
  expect(cardsLost(0)).toBe('')
  // Not known: the boards are still loading, or could not be loaded.
  expect(cardsLost(undefined)).toBe('any work cards too, ')
})
