import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Autosave, Conflict } from './autosave'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** A server that answers when told to. */
function server() {
  const calls: { text: string; version: number; ok: (v: number) => void; fail: (e: Error) => void }[] =
    []
  const send = (text: string, version: number) =>
    new Promise<number>((ok, fail) => void calls.push({ text, version, ok, fail }))
  return { calls, send }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

test('saves once, after the writing stops', async () => {
  const { calls, send } = server()
  const page = new Autosave({ text: '', version: 0 }, send)
  page.change('a')
  await vi.advanceTimersByTimeAsync(900)
  page.change('ab')
  await vi.advanceTimersByTimeAsync(900)
  expect(calls).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(100)
  expect(calls.map((c) => [c.text, c.version])).toEqual([['ab', 0]])
  expect(page.state).toBe('saving')
  calls[0].ok(1)
  await settle()
  expect(page.state).toBe('saved')
})

test('what is written during a save goes out after it, on the new version', async () => {
  const { calls, send } = server()
  const page = new Autosave({ text: '', version: 0 }, send)
  page.change('a')
  page.flush()
  page.change('ab')
  page.flush()
  expect(calls).toHaveLength(1)
  calls[0].ok(1)
  await settle()
  await vi.advanceTimersByTimeAsync(1000)
  expect(calls[1]).toMatchObject({ text: 'ab', version: 1 })
})

test('writing it back as it was needs no save', () => {
  const { calls, send } = server()
  const page = new Autosave({ text: 'a', version: 1 }, send)
  page.change('ab')
  page.change('a')
  page.flush()
  expect(calls).toHaveLength(0)
  expect(page.state).toBe('saved')
})

test('a failed save is tried again', async () => {
  const { calls, send } = server()
  const page = new Autosave({ text: '', version: 0 }, send)
  page.change('a')
  page.flush()
  calls[0].fail(new Error('offline'))
  await settle()
  expect(page.state).toBe('failed')
  await vi.advanceTimersByTimeAsync(5000)
  expect(calls[1]).toMatchObject({ text: 'a', version: 0 })
  calls[1].ok(1)
  await settle()
  expect(page.state).toBe('saved')
})

test('a conflict stops saving until one text is chosen', async () => {
  const { calls, send } = server()
  const page = new Autosave({ text: 'old', version: 1 }, send)
  page.change('mine')
  page.flush()
  calls[0].fail(new Conflict())
  await settle()
  expect(page.state).toBe('conflict')
  page.change('mine too')
  await vi.advanceTimersByTimeAsync(10_000)
  expect(calls).toHaveLength(1)

  page.keepMine({ text: 'theirs', version: 5 })
  expect(calls[1]).toMatchObject({ text: 'mine too', version: 5 })
  calls[1].ok(6)
  await settle()
  expect([page.state, page.text]).toEqual(['saved', 'mine too'])
})

test('takes a newer page only when nothing is unsaved', () => {
  const page = new Autosave({ text: 'a', version: 1 }, server().send)
  page.receive({ text: 'b', version: 2 })
  expect(page.text).toBe('b')
  page.receive({ text: 'a', version: 1 })
  expect(page.text).toBe('b')
  page.change('mine')
  page.receive({ text: 'c', version: 3 })
  expect(page.text).toBe('mine')
})
