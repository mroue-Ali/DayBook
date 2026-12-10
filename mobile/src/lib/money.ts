// All money is stored in the database as integer minor units (cents).
// It is only ever turned into a decimal for display.

import type { Frequency } from './types';

export const CURRENCY_SYMBOL = '$';

/** 1250 -> "$12.50" */
export function formatMoney(minor: number | null | undefined): string {
  const value = (minor ?? 0) / 100;
  const sign = value < 0 ? '-' : '';
  return (
    sign +
    CURRENCY_SYMBOL +
    Math.abs(value).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

/** 1250 -> "12.50", for prefilling text inputs */
export function toInput(minor: number): string {
  return (minor / 100).toFixed(2);
}

/** "12.5" -> 1250. Returns null if the text isn't a usable positive amount. */
export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[^0-9.,]/g, '').replace(',', '.');
  if (!cleaned) return null;

  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;

  return Math.round(value * 100);
}

/** Today as YYYY-MM-DD in local time (not UTC — toISOString would shift the day). */
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isValidDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(text + 'T00:00:00');
  return !Number.isNaN(d.getTime());
}

/** "2026-07-28" -> "28 Jul 2026" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Negative when the date is in the past. */
export function daysUntil(iso: string): number {
  const due = new Date(iso + 'T00:00:00').getTime();
  const now = new Date(today() + 'T00:00:00').getTime();
  return Math.round((due - now) / 86_400_000);
}

// ---------------------------------------------------------------
// Calendar helpers
//
// Everything below stays in local time and speaks YYYY-MM-DD, so a date never
// slides across a day boundary the way toISOString() makes it.
// ---------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');

/** Local Date at midnight for a YYYY-MM-DD string. */
export function toDate(iso: string): Date {
  return new Date(iso + 'T00:00:00');
}

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function addMonths(iso: string, months: number): string {
  const d = toDate(iso);
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  return toISO(d);
}

/** "2026-07-28" -> "28 Jul" */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = toDate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "Today" / "Yesterday" / "Tomorrow", falling back to a formatted date. */
export function relativeDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const diff = daysUntil(iso);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return formatDate(iso);
}

/** "2026-07" -> "July 2026" */
export function formatMonth(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/** The YYYY-MM the given date falls in. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** First day of a YYYY-MM, and the first day of the month after it. */
export function monthRange(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const end = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { start: `${monthKey}-01`, end };
}

/** `months` on from `iso`, clamped to the end of a shorter month: Jan 31 + 1 -> Feb 28. */
function addMonthsClamped(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, lastDay));
  return toISO(target);
}

/**
 * The due date one period after `due`. Mirrors next_recurring_due() in
 * schema.sql, which is what actually moves the date when a bill is paid —
 * this copy only previews it. Counting from the anchor keeps a bill on the
 * 31st from sliding to the 28th for good after February.
 */
export function nextDue(frequency: Frequency, anchor: string, due: string): string {
  if (frequency === 'weekly') return addDays(due, 7);
  const [ay, am] = anchor.split('-').map(Number);
  const [dy, dm] = due.split('-').map(Number);
  if (frequency === 'monthly') return addMonthsClamped(anchor, (dy - ay) * 12 + (dm - am) + 1);
  return addMonthsClamped(anchor, (dy - ay + 1) * 12);
}

/**
 * Six weeks of cells for a month grid, Monday-first. Days outside the month
 * come back as null so the calendar can leave those slots blank.
 */
export function monthGrid(monthKey: string): (string | null)[] {
  const [y, m] = monthKey.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  // getDay() is Sunday-first; shift so Monday is column 0.
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();

  const cells: (string | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${monthKey}-${pad(d)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export const WEEKDAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;
