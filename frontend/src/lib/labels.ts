import type {
  AccountType,
  BillRepeat,
  LoanKind,
  MoneyArea,
  Repeat,
  TaskArea,
  Transaction,
} from '../api/types'

type Options<T extends string> = readonly { value: T; label: string }[]

export const MONEY_AREAS: Options<MoneyArea> = [
  { value: 'personal', label: 'Personal' },
  { value: 'business', label: 'Business' },
]

export const TASK_AREAS: Options<TaskArea> = [
  { value: 'work', label: 'Work' },
  { value: 'personal', label: 'Personal' },
  { value: 'religious', label: 'Religious' },
]

export const ACCOUNT_TYPES: Options<AccountType> = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'wallet', label: 'Digital wallet' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
]

export const REPEATS: Options<Repeat> = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
]

export const BILL_REPEATS = REPEATS.filter((o) => o.value !== 'none') as Options<BillRepeat>

export const PLAN_REPEATS: Options<Repeat> = [
  { value: 'none', label: 'No schedule' },
  ...BILL_REPEATS,
]

export const LOAN_KINDS: Options<LoanKind> = [
  { value: 'cash', label: 'Cash loan' },
  { value: 'bill', label: 'Unpaid bill' },
]

export const labelOf = <T extends string>(options: Options<T>, value: T) =>
  options.find((o) => o.value === value)?.label ?? value

export type EntryView = { title: string; detail: string; tone?: 'in' | 'out' }

/** How an entry reads in an area's list. A transfer looks different from each of its ends. */
export function describeEntry(row: Transaction, area: MoneyArea): EntryView {
  const who = row.loan_counterparty ?? row.project_name
  switch (row.kind) {
    case 'income':
    case 'expense': {
      const paid = row.kind === 'income' ? `${who} paid` : `Paid ${who}`
      const title = who ? paid : (row.note ?? row.category_name ?? 'No category')
      const category = title === row.category_name ? null : row.category_name
      return {
        title,
        detail: [category, row.account_name].filter(Boolean).join(' · '),
        tone: row.kind === 'income' ? 'in' : 'out',
      }
    }
    case 'loan_in':
      return { title: `Loan: from ${who}`, detail: row.account_name, tone: 'in' }
    case 'loan_out':
      return { title: `Loan: to ${who}`, detail: row.account_name, tone: 'out' }
    case 'saving_out':
      return { title: `Saved: ${row.saving_name}`, detail: row.account_name, tone: 'out' }
    case 'saving_in':
      return { title: `Back from saving: ${row.saving_name}`, detail: row.account_name, tone: 'in' }
    case 'transfer': {
      const route = `${row.account_name} → ${row.transfer_account_name}`
      const title = row.note ?? 'Transfer'
      if (row.area === row.transfer_area) return { title, detail: route }
      return row.area === area
        ? { title, detail: `${route} (${row.transfer_area})`, tone: 'out' }
        : { title, detail: `${row.account_name} (${row.area}) → ${row.transfer_account_name}`, tone: 'in' }
    }
  }
}
