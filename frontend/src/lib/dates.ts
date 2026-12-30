// Days are YYYY-MM-DD strings in local time. toISOString() would shift them to UTC.

const pad = (n: number) => String(n).padStart(2, '0')

export function toISO(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const today = () => toISO(new Date())

const toDate = (iso: string) => new Date(`${iso}T00:00:00`)

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  toDate(iso).toLocaleDateString('en-GB', options)

export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000)
}

/** "Today", "Tomorrow", "20 Dec", or "20 Jan 2027" in another year */
export function relativeDay(iso: string, now = today()): string {
  const days = daysBetween(now, iso)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  const sameYear = iso.slice(0, 4) === now.slice(0, 4)
  return format(iso, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })
}

/** "Today" -> "today" for the middle of a sentence; "14 Dec" stays as it is. */
export const midSentence = (day: string) =>
  day.replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase())

export function dueLabel(iso: string, now = today()): { text: string; late: boolean } {
  const late = daysBetween(iso, now)
  if (late <= 0) return { text: relativeDay(iso, now), late: false }
  return { text: late === 1 ? '1 day late' : `${late} days late`, late: true }
}

/** "Thursday 3 December" */
export const longDay = (iso: string) =>
  format(iso, { weekday: 'long', day: 'numeric', month: 'long' })

/** "Thu 3 Dec" */
export const shortDay = (iso: string) =>
  format(iso, { weekday: 'short', day: 'numeric', month: 'short' })

/** "2026-12" -> "December 2026" */
export const monthName = (month: string) =>
  format(`${month}-01`, { month: 'long', year: 'numeric' })

export function shiftDay(day: string, by: number): string {
  const date = toDate(day)
  date.setDate(date.getDate() + by)
  return toISO(date)
}

export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split('-').map(Number)
  return toISO(new Date(year, m - 1 + by, 1)).slice(0, 7)
}

/** The days until the end of the month, counting `now` itself. */
export function daysLeftInMonth(now = today()): number {
  const [year, month, day] = now.split('-').map(Number)
  return new Date(year, month, 0).getDate() - day + 1
}
