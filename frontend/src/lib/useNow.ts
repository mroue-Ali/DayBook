import { useEffect, useState } from 'react'

/** The time now in milliseconds, refreshed every second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [active])
  return now
}

/** Whole seconds a running timer has added since its numbers were loaded at `loadedAt`. */
export const secondsSince = (loadedAt: number, now: number) =>
  Math.max(0, Math.floor((now - loadedAt) / 1000))
