import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { ApiError } from './api/client'
import { useMe } from './api/queries'
import { Navigation } from './components/Navigation'
import { QueryState } from './components/ui'
import { useNewDay } from './lib/useNewDay'
import { DiaryPage } from './pages/DiaryPage'
import { HabitsPage } from './pages/HabitsPage'
import { FreelancePage } from './pages/FreelancePage'
import { LoansPage } from './pages/LoansPage'
import { LoginPage } from './pages/LoginPage'
import { MoneyPage } from './pages/MoneyPage'
import { PaymentsPage } from './pages/PaymentsPage'
import { PlanPage } from './pages/PlanPage'
import { SavingsPage } from './pages/SavingsPage'
import { SettingsPage } from './pages/SettingsPage'
import { TodayPage } from './pages/TodayPage'
import { TodosPage } from './pages/TodosPage'

export default function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  useNewDay()
  const me = useMe()
  if (me.error instanceof ApiError && me.error.status === 401) return <LoginPage />
  if (!me.data) return <QueryState queries={[me]} />

  return (
    <div className="shell">
      <Navigation username={me.data.username} />
      <main className="page">
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/money" element={<Navigate to="/money/personal" replace />} />
          <Route path="/money/:area" element={<MoneyPage />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/savings" element={<SavingsPage />} />
          <Route path="/loans" element={<LoansPage />} />
          <Route path="/freelance" element={<FreelancePage />} />
          <Route path="/todos" element={<TodosPage />} />
          <Route path="/todos/:area/:board?" element={<TodosPage />} />
          <Route path="/habits" element={<HabitsPage />} />
          <Route path="/diary/:day?" element={<DiaryPage />} />
          <Route path="/settings" element={<SettingsPage username={me.data.username} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
