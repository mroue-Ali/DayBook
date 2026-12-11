import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { ME } from '../api/queries'
import { Field, Form } from '../components/ui'
import { Brand } from '../components/Brand'
import { Icon } from '../components/Icon'

export function LoginPage() {
  const client = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const login = useMutation({
    mutationFn: () => api<{ username: string }>('/auth/login', 'POST', { username, password }),
    onSuccess: (me) => client.setQueryData(ME, me),
  })
  return (
    <main className="login">
      <div className="login-panel card">
        <div className="login-sky">
          <Brand />
        </div>
        <h1>Welcome back</h1>
        <Form
          onSubmit={() => login.mutate()}
          submitLabel="Sign in"
          pending={login.isPending}
          error={login.error?.message}
        >
          <Field label="Username">
            <input
              required
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
          <div className="field">
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <span className="password-input">
              <input
                id="password"
                required
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(!visible)}
              >
                <Icon name={visible ? 'hidden' : 'eye'} />
              </button>
            </span>
          </div>
        </Form>
      </div>
    </main>
  )
}
