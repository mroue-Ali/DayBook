// Time worked is whole seconds everywhere. It only becomes hours and minutes on screen.

const pad = (n: number) => String(n).padStart(2, '0')

/** 5400 -> "1h 30m", 300 -> "5m", 20 -> "0m" */
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}h ${pad(minutes % 60)}m` : `${minutes}m`
}

/** 5025 -> "1:23:45", for a timer that is running */
export function formatClock(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  return `${hours}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

/** Hours and minutes typed into two boxes -> seconds, or null when they aren't a length of time. */
export function parseDuration(hours: string, minutes: string): number | null {
  if (!/^\d*$/.test(hours.trim()) || !/^\d*$/.test(minutes.trim())) return null
  const seconds = Number(hours || 0) * 3600 + Number(minutes || 0) * 60
  return seconds > 0 && seconds <= 86_400 ? seconds : null
}

/** What `seconds` of work is worth at `rate` cents an hour, in whole cents. */
export const worth = (seconds: number, rate: number) => Math.floor((seconds * rate + 1800) / 3600)
