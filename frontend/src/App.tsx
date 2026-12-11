import { NavLink, Navigate, Route, Routes } from 'react-router'
import { ApiError } from './api/client'
import { useMe } from './api/queries'
import { Icon, type IconName } from './components/Icon'
import { QueryState } from './components/ui'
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

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Today', icon: 'today' },
  { to: '/money', label: 'Money', icon: 'money' },
  { to: '/plan', label: 'Plan', icon: 'plan' },
  { to: '/payments', label: 'Payments', icon: 'repeat' },
  { to: '/savings', label: 'Savings', icon: 'savings' },
  { to: '/loans', label: 'Loans', icon: 'loans' },
  { to: '/freelance', label: 'Freelance', icon: 'freelance' },
  { to: '/todos', label: 'TODOs', icon: 'todos' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
]

export default function App() {
  const me = useMe()
  if (me.error instanceof ApiError && me.error.status === 401) return <LoginPage />
  if (!me.data) return <QueryState queries={[me]} />

  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <span className="brand">my money</span>
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'}>
            <Icon name={item.icon} />
            {item.label}
          </NavLink>
        ))}
      </nav>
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
          <Route path="/todos/:area" element={<TodosPage />} />
          <Route path="/settings" element={<SettingsPage username={me.data.username} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
