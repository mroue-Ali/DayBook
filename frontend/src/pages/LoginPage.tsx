import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { ME } from '../api/queries'
import { Field, Form } from '../components/ui'

export function LoginPage() {
  const client = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const login = useMutation({
    mutationFn: () => api<{ username: string }>('/auth/login', 'POST', { username, password }),
    onSuccess: (me) => client.setQueryData(ME, me),
  })
  return (
    <main className="login">
      <h1>my money</h1>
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
        <Field label="Password">
          <input
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </Form>
    </main>
  )
}
