import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { today } from './dates'

/** Loads everything again when the day changes, so a page left open doesn't show yesterday. */
export function useNewDay() {
  const client = useQueryClient()
  useEffect(() => {
    let day = today()
    const check = () => {
      if (today() === day) return
      day = today()
      void client.invalidateQueries()
    }
    const id = window.setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [client])
}
