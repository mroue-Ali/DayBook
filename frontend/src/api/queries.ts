import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type Tick, withTick } from '../lib/habits'
import { leftToSpend } from '../lib/spend'
import { api } from './client'
import type {
  Account,
  Aim,
  Bill,
  Board,
  BoardRef,
  Card,
  Category,
  DiaryDay,
  DiaryFound,
  Done,
  Habit,
  HabitDay,
  HabitMonth,
  Income,
  Loan,
  MoneyArea,
  Project,
  Saving,
  Summary,
  Task,
  Today,
  Transaction,
  WorkSession,
} from './types'

export const ME = ['me']

export const useMe = () =>
  useQuery({
    queryKey: ME,
    queryFn: () => api<{ username: string }>('/auth/me'),
    staleTime: Infinity,
  })

const useGet = <T>(path: string) => useQuery({ queryKey: [path], queryFn: () => api<T>(path) })

export const useToday = () => useGet<Today>('/today')
export const useAccounts = () => useGet<Account[]>('/accounts')
export const useCategories = () => useGet<Category[]>('/categories')
export const useLoans = () => useGet<Loan[]>('/loans')
export const useBills = () => useGet<Bill[]>('/bills')
export const useSavings = () => useGet<Saving[]>('/savings')
export const useIncomes = () => useGet<Income[]>('/incomes')
/** What I can still spend until the next salary. No `data` until everything it needs has loaded. */
export function useLeftToSpend() {
  const day = useToday()
  const bills = useBills()
  const loans = useLoans()
  const savings = useSavings()
  const incomes = useIncomes()
  const data =
    day.data && bills.data && loans.data && savings.data && incomes.data
      ? leftToSpend(
          day.data.personal.balance,
          { bills: bills.data, loans: loans.data, savings: savings.data },
          incomes.data,
          day.data.date,
        )
      : undefined
  return { data, queries: [day, bills, loans, savings, incomes] }
}

export const useProjects = () => useGet<Project[]>('/projects')
export const useSessions = (projectId: number, month: string) =>
  useGet<WorkSession[]>(`/projects/${projectId}/sessions?month=${month}`)
export const useSummary = (area: MoneyArea, month: string) =>
  useGet<Summary>(`/summary?area=${area}&month=${month}`)
export const useTransactions = (area: MoneyArea, month: string) =>
  useGet<Transaction[]>(`/transactions?area=${area}&month=${month}`)

export const useTasks = () => useGet<Task[]>('/tasks')
export const useDone = () => useGet<Done[]>('/tasks/done')

export const useWork = () => useGet<Board[]>('/work')
/** Every finished card of a board. */
export const useAllDone = ({ project_id, list_id }: BoardRef) =>
  useGet<Card[]>(`/work/done?${list_id === null ? `project_id=${project_id}` : `list_id=${list_id}`}`)

export const useHabits = () => useGet<Habit[]>('/habits')
/** Today and tomorrow. */
export const useHabitDays = () => useGet<HabitDay[]>('/habits/today')
/** The last seven days, today last. */
export const useHabitWeek = () => useGet<HabitDay[]>('/habits/week')
export const useHabitMonth = (month: string) =>
  useGet<HabitMonth>(`/habits/days?month=${month}`)

export const useAims = () => useGet<Aim[]>('/aims')

export const useDiaryDay = (day: string) => useGet<DiaryDay>(`/diary/${day}`)
export const useDiaryMonth = (month: string) => useGet<DiaryFound[]>(`/diary?month=${month}`)
/** A POST, so what is searched for stays out of the access logs. */
export const useDiarySearch = (q: string) =>
  useQuery({
    queryKey: ['/diary?search', q],
    queryFn: () => api<DiaryFound[]>('/diary/search', 'POST', { q }),
    placeholderData: (previous) => previous,
  })

/**
 * A change on the server. Everything on screen is loaded again afterwards: one entry moves
 * balances, totals, loans and Today at once, and there is little enough data to just ask.
 */
export function useSave<Input = void, Output = unknown>(save: (input: Input) => Promise<Output>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: save,
    onSettled: () => client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== ME[0] }),
  })
}

const TICK = ['tick']
const isHabits = (q: { queryKey: readonly unknown[] }) => String(q.queryKey[0]).startsWith('/habits')

/** Ticks a habit on a day. It shows at once; the requests go out one after the other. */
export function useTick() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: TICK,
    scope: { id: TICK[0] },
    mutationFn: ({ id, day, done }: Tick) =>
      api(`/habits/${id}/ticks/${day}`, done ? 'PUT' : 'DELETE'),
    onMutate: async (tick) => {
      await client.cancelQueries({ predicate: isHabits })
      for (const path of ['/habits/today', '/habits/week']) {
        client.setQueryData<HabitDay[]>([path], (days) => days && withTick(days, tick))
      }
    },
    // While others wait, what the server has is older than what is shown.
    onSettled: () =>
      client.isMutating({ mutationKey: TICK }) === 1
        ? client.invalidateQueries({ predicate: isHabits })
        : undefined,
  })
}

type AimCall = { path: string; method?: 'POST' | 'PUT' | 'DELETE'; body?: object }

/** One change to a habit to gain or stop: `send.mutate({ path: '/aims/3/start' })`. */
export const useAimCall = () =>
  useSave(({ path, method = 'POST', body }: AimCall) => api(path, method, body))
