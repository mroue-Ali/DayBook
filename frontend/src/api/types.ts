// Mirrors backend/app/schemas.py. Amounts are cents, days are YYYY-MM-DD.

export type MoneyArea = 'personal' | 'business'
export type AccountType = 'cash' | 'bank' | 'wallet' | 'card' | 'other'
export type CategoryKind = 'income' | 'expense'
export type EntryKind = CategoryKind | 'transfer'
export type LoanDirection = 'i_owe' | 'owed_to_me'
export type LoanKind = 'cash' | 'bill'
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export type BillRepeat = Exclude<Repeat, 'none'>
export type MoveKind = 'deposit' | 'withdrawal'

export type Account = {
  id: number
  area: MoneyArea
  name: string
  type: AccountType
  opening_balance: number
  archived: boolean
  balance: number
}

export type Category = {
  id: number
  area: MoneyArea
  kind: CategoryKind
  name: string
  archived: boolean
}

export type Transaction = {
  id: number
  kind: EntryKind | 'loan_in' | 'loan_out' | 'saving_in' | 'saving_out'
  area: MoneyArea
  account_id: number
  account_name: string
  transfer_account_id: number | null
  transfer_account_name: string | null
  transfer_area: MoneyArea | null
  category_id: number | null
  category_name: string | null
  amount: number
  occurred_on: string
  note: string | null
  loan_id: number | null
  loan_counterparty: string | null
  saving_name: string | null
  project_name: string | null
}

export type TransactionInput = {
  kind: EntryKind
  account_id: number
  transfer_account_id: number | null
  category_id: number | null
  amount: number
  occurred_on: string
  note: string | null
}

export type Summary = { balance: number; income: number; expense: number }

export type LoanPayment = {
  id: number
  amount: number
  paid_on: string
  account_name: string | null
}

export type Loan = {
  id: number
  area: MoneyArea
  direction: LoanDirection
  kind: LoanKind
  counterparty: string
  amount: number
  started_on: string
  due_on: string | null
  /** The day its plan was set, and what was already paid then. */
  plan_from: string | null
  plan_paid: number
  /** Put aside for its next payment. */
  kept: number
  note: string | null
  account_name: string | null
  paid: number
  remaining: number
  settled: boolean
  payments: LoanPayment[]
}

/** A fixed payment: comes back on the same day, like the phone every month. */
export type Bill = {
  id: number
  area: MoneyArea
  name: string
  amount: number
  repeat: BillRepeat
  due_on: string
  /** Put aside for the next one. */
  kept: number
  account_id: number | null
  category_id: number | null
  note: string | null
}

/** Money expected on a schedule, like a salary every Friday. Personal only. */
export type Income = {
  id: number
  name: string
  amount: number
  repeat: BillRepeat
  due_on: string
  account_id: number | null
  category_id: number | null
  note: string | null
}

export type SavingMove = {
  id: number
  kind: MoveKind
  amount: number
  moved_on: string
  account_name: string | null
}

/** My money that someone else keeps. The plan is optional: repeat 'none' means no schedule. */
export type Saving = {
  id: number
  name: string
  plan_amount: number | null
  repeat: Repeat
  due_on: string | null
  /** Put aside for the plan's next one. */
  kept: number
  note: string | null
  /** Money only goes in. */
  locked: boolean
  /** The total isn't shown, for a surprise. */
  hidden: boolean
  balance: number
  moves: SavingMove[]
}

/** Freelance work. `seconds`, `earned` and `pending` include a running timer up to the load. */
export type Project = {
  id: number
  name: string
  hourly_rate: number
  note: string | null
  archived: boolean
  seconds: number
  earned: number
  paid: number
  pending: number
  running_since: string | null
  payments: LoanPayment[]
}

export type WorkSession = {
  id: number
  worked_on: string
  seconds: number
  rate: number
  amount: number
  running_since: string | null
}

export type Task = {
  id: number
  title: string
  notes: string | null
  important: boolean
  due_on: string | null
  repeat: Repeat
}

export type Done = {
  id: number
  task_id: number
  title: string
  repeat: Repeat
  due_on: string | null
  completed_on: string
  can_undo: boolean
}

export type DayPart = 'morning' | 'noon' | 'night'

/** The five daily prayers. */
export type Prayer = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export type Hijri = { year: number; month: number; day: number }

/** Something to do on certain days. With neither weekdays nor Hijri days: once, on `starts_on`. */
export type Habit = {
  id: number
  title: string
  notes: string | null
  /** Monday is 0. */
  weekdays: number[] | null
  starts_on: string
  part: DayPart | null
  prayer: Prayer | null
  /** Repeating ones never show on the Eids, on Ashura, or beside Ramadan's own fast. */
  fast: boolean
  /** Days of a Hijri month (null: of every month); -1 is its last day. */
  hijri_days: number[] | null
  hijri_month: number | null
  /** It shows on the evening before those days. */
  hijri_eve: boolean
  earliest_start: string
  /** It has days that can't change any more, so it can be stopped but not deleted. */
  has_past: boolean
}

export type HabitInput = Omit<Habit, 'id' | 'earliest_start' | 'has_past'>

export type DayHabit = {
  id: number
  title: string
  notes: string | null
  done: boolean
  part: DayPart | null
  prayer: Prayer | null
  /** It comes every day, so it isn't special to this one. */
  daily: boolean
}

export type HabitDay = {
  day: string
  hijri: Hijri | null
  /** What the day is known for. */
  events: string[]
  habits: DayHabit[]
}

export type HabitMonth = { today: string; days: HabitDay[] }

export type AimKind = 'gain' | 'stop'

/** A habit to gain or stop, on the Habits page. `Habit` is a religious act. */
export type Aim = {
  id: number
  title: string
  kind: AimKind
  /** "After ___, I ___". */
  plan: string | null
  state: 'now' | 'later' | 'kept'
  started_on: string | null
  kept_on: string | null
  /** Marked: done for a gain, slipped for a stop. */
  today: boolean
  yesterday: boolean
  can_yesterday: boolean
  /** A gain in Now: the days done of the last `of`. */
  done: number
  of: number
  /** A stop in Now: the days since the last slip. */
  clean_days: number | null
  /** It has held long enough to be offered for Kept. */
  ready: boolean
  slips: { day: string; note: string | null }[]
}

/** What was written about a day. Version 0: nothing ever was. */
export type DiaryDay = { day: string; text: string; version: number }

export type DiaryFound = { day: string; snippet: string }

export type Stage = 'todo' | 'doing' | 'done'

/** A work board is a freelance project or a list. Exactly one of them is set. */
export type BoardRef = { project_id: number | null; list_id: number | null }

export type Card = BoardRef & {
  id: number
  board: string
  title: string
  notes: string | null
  important: boolean
  due_on: string | null
  stage: Stage
  done_on: string | null
}

export type CardInput = BoardRef &
  Pick<Card, 'title'> &
  Partial<Pick<Card, 'notes' | 'important' | 'due_on' | 'stage'>>

export type Board = BoardRef & {
  name: string
  archived: boolean
  /** Every card, also the ones not in `cards`. */
  total: number
  /** Finished too long ago to be in `cards`. */
  older_done: number
  cards: Card[]
}

export type Today = {
  date: string
  personal: Summary
  business: Summary
  i_owe: number
  owed_to_me: number
  loans_due: Loan[]
  bills_due: Bill[]
  saved: number
  savings_due: Saving[]
  freelance_pending: number
  tasks: Task[]
  done_today: Done[]
  cards: Card[]
  cards_done: Card[]
}
