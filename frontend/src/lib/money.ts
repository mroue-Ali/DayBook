// Money is whole cents everywhere. It only becomes a decimal on screen.

const MAX_CENTS = 10 ** 13

/** 125075 -> "$1,250.75" */
export function formatMoney(cents: number): string {
  const abs = Math.abs(cents)
  const dollars = Math.floor(abs / 100).toLocaleString('en-US')
  return `${cents < 0 ? '-' : ''}$${dollars}.${String(abs % 100).padStart(2, '0')}`
}

/** 1250 -> "12.50", for filling in an input */
export function toInput(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

/**
 * "12.5" -> 1250, "1,250" -> 125000, null when it isn't an amount.
 * A comma before exactly three digits separates thousands; before one or two it is a decimal.
 */
export function parseMoney(text: string): number | null {
  let value = text.replace(/[$\s]/g, '')
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(value)) value = value.replaceAll(',', '')
  else value = value.replace(/,(\d{1,2})$/, '.$1')

  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(value)
  if (!match || !(match[1] || match[2])) return null
  const cents = Number(match[1] || 0) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return cents <= MAX_CENTS ? cents : null
}
