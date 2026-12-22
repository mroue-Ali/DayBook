import type { QueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../api/client'
import { ME } from '../api/queries'
import type { DiaryDay } from '../api/types'
import { Autosave, Conflict } from './autosave'

// Every day opened since the app loaded. They outlive the page, so text that isn't saved yet
// is still there, and still being saved, after going somewhere else.
const pages = new Map<string, Autosave>()

const unsaved = () => [...pages.values()].some((page) => page.state !== 'saved')

function guard() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pages.forEach((page) => page.flush())
  })
  window.addEventListener('beforeunload', (event) => {
    if (unsaved()) event.preventDefault()
  })
}

function sender(day: string, client: QueryClient) {
  const key = [`/diary/${day}`]
  return async (text: string, version: number) => {
    try {
      const saved = await api<DiaryDay>(key[0], 'PUT', { text, version })
      client.setQueryData(key, saved)
      void client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith('/diary?'),
      })
      return saved.version
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: key })
        throw new Conflict()
      }
      // Signed out: checking /me again brings up the login form. This keeps trying meanwhile.
      const signedIn = client.getQueryState(ME)?.status === 'success'
      if (signedIn && error instanceof ApiError && error.status === 401) {
        void client.resetQueries({ queryKey: ME })
      }
      throw error
    }
  }
}

export function openPage(loaded: DiaryDay, client: QueryClient): Autosave {
  if (pages.size === 0) guard()
  let page = pages.get(loaded.day)
  if (!page) {
    page = new Autosave(loaded, sender(loaded.day, client))
    pages.set(loaded.day, page)
  }
  return page
}
