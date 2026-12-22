import type { Hijri } from '../api/types'

export const HIJRI_MONTHS = [
  'Muharram',
  'Safar',
  'Rabi al-Awwal',
  'Rabi al-Thani',
  'Jumada al-Ula',
  'Jumada al-Thaniya',
  'Rajab',
  'Shaban',
  'Ramadan',
  'Shawwal',
  'Dhu al-Qada',
  'Dhu al-Hijja',
]

/** "13 Rajab 1448" */
export const hijriDate = ({ day, month, year }: Hijri) =>
  `${day} ${HIJRI_MONTHS[month - 1]} ${year}`

/** [1, 3, 4, 5] -> "1, 3–5" */
function ranges(days: number[]): string {
  const runs: [number, number][] = []
  for (const day of days) {
    const last = runs.at(-1)
    if (last && day === last[1] + 1) last[1] = day
    else runs.push([day, day])
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ')
}

/** "27 Rajab", "13–15 of each month", "last 7 days of Ramadan" */
export function hijriDays(days: number[], month: number | null): string {
  const name = month === null ? null : HIJRI_MONTHS[month - 1]
  const from = days[0]
  if (from < 0) {
    // The API sorts them, so these are the first ones: -3, -2 is "3rd and 2nd from the end".
    const whole = days.at(-1) === -1 && days.length === -from
    const which = whole
      ? days.length === 1
        ? 'last day'
        : `last ${days.length} days`
      : `${days.map((d) => -d).join(', ')} days from the end`
    return `${which} of ${name ?? 'each month'}`
  }
  if (days.length === 30) return name ? `all of ${name}` : 'every day'
  return name ? `${ranges(days)} ${name}` : `${ranges(days)} of each month`
}
