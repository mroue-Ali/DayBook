import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Brand } from './Brand'
import { Icon, type IconName } from './Icon'
import { Dialog } from './ui'

type Destination = { to: string; label: string; icon: IconName }

const today: Destination = { to: '/', label: 'Today', icon: 'overview' }
const money: Destination = { to: '/money', label: 'Money', icon: 'money' }
const plan: Destination = { to: '/plan', label: 'Plan', icon: 'plan' }
const tasks: Destination = { to: '/todos', label: 'Tasks', icon: 'todos' }
const finance: Destination[] = [
  { to: '/payments', label: 'Payments', icon: 'repeat' },
  { to: '/savings', label: 'Savings', icon: 'pig' },
  { to: '/loans', label: 'Loans', icon: 'loans' },
]
const freelance: Destination = { to: '/freelance', label: 'Freelance', icon: 'briefcase' }
const habits: Destination = { to: '/habits', label: 'Habits', icon: 'habits' }
const diary: Destination = { to: '/diary', label: 'Diary', icon: 'diary' }
const settings: Destination = { to: '/settings', label: 'Settings', icon: 'settings' }
const more = [habits, diary, ...finance, freelance, settings]

function links(items: Destination[], onClick?: () => void) {
  return items.map(({ to, label, icon }) => (
    <NavLink key={to} to={to} end={to === '/'} onClick={onClick}>
      <Icon name={icon} />
      {label}
    </NavLink>
  ))
}

export function Navigation({ username }: { username: string }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const close = () => setOpen(false)
  return (
    <>
      <nav className="nav" aria-label="Main">
        <Link to="/" className="home">
          <Brand />
        </Link>
        {links([today])}
        <span className="nav-group">Finances</span>
        {links([money, plan, ...finance])}
        <span className="nav-group">Workspace</span>
        {links([freelance, tasks, habits, diary])}
        <div className="nav-footer">
          {links([settings])}
          <Link to="/settings" className="profile">
            <span className="avatar">{Array.from(username)[0]?.toUpperCase()}</span>
            <strong dir="auto">{username}</strong>
            <Icon name="right" size={16} />
          </Link>
        </div>
      </nav>
      <nav className="mobile-nav" aria-label="Mobile">
        {links([today, money, plan, tasks])}
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          className={more.some((item) => pathname.startsWith(item.to)) ? 'active' : ''}
          onClick={() => setOpen(true)}
        >
          <Icon name="more" />
          More
        </button>
      </nav>
      {open && (
        <Dialog title="More" onClose={close}>
          <nav className="more-links" aria-label="More pages">
            {links(more, close)}
          </nav>
        </Dialog>
      )}
    </>
  )
}
