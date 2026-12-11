import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../api/client'
import { ME, useAccounts, useCategories, useSave } from '../api/queries'
import type { Account, AccountType, Category, CategoryKind, MoneyArea } from '../api/types'
import {
  DeleteButton,
  Dialog,
  ErrorText,
  Field,
  Form,
  Money,
  QueryState,
  Segmented,
} from '../components/ui'
import { ACCOUNT_TYPES, MONEY_AREAS, labelOf } from '../lib/labels'
import { parseMoney, toInput } from '../lib/money'

function AccountDialog({
  area,
  account,
  onClose,
}: {
  area: MoneyArea
  account?: Account
  onClose: () => void
}) {
  const start = account?.opening_balance ?? 0
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'cash')
  const [opening, setOpening] = useState(`${start < 0 ? '-' : ''}${toInput(Math.abs(start))}`)
  const [problem, setProblem] = useState<string | null>(null)
  const save = useSave((body: object) =>
    account ? api(`/accounts/${account.id}`, 'PATCH', body) : api('/accounts', 'POST', body),
  )
  const remove = useSave(() => api(`/accounts/${account?.id}`, 'DELETE'))

  const submit = () => {
    const negative = opening.trim().startsWith('-')
    const cents = parseMoney(opening.trim().replace(/^-/, ''))
    if (cents === null) return setProblem('Type an amount, like 250 or 0')
    setProblem(null)
    const body = { name, type, opening_balance: negative ? -cents : cents }
    save.mutate(account ? body : { ...body, area }, { onSuccess: onClose })
  }

  return (
    <Dialog title={account ? 'Edit account' : `New ${area} account`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending || remove.isPending}
        error={problem ?? save.error?.message ?? remove.error?.message}
        aside={
          account && (
            <>
              <DeleteButton
                question={`Delete the account ${account.name}? This only works if it was never used.`}
                onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
              />
              <button
                type="button"
                className="btn"
                disabled={save.isPending}
                onClick={() => save.mutate({ archived: !account.archived }, { onSuccess: onClose })}
              >
                {account.archived ? 'Bring back' : 'Archive'}
              </button>
            </>
          )
        }
      >
        <Field label="Name">
          <input
            dir="auto"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Type">
          <select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {ACCOUNT_TYPES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Opening balance ($)" hint="What it held before the first entry here.">
          <input
            className="amount"
            autoComplete="off"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}

function CategoryRow({ category }: { category: Category }) {
  const update = useSave((body: object) => api(`/categories/${category.id}`, 'PATCH', body))
  const remove = useSave(() => api(`/categories/${category.id}`, 'DELETE'))
  const rename = () => {
    const name = window.prompt('New name', category.name)
    if (name?.trim() && name !== category.name) update.mutate({ name })
  }
  return (
    <li className="entry">
      <span className="entry-text">
        <span dir="auto" className={category.archived ? 'muted' : ''}>
          {category.name}
          {category.archived && ' (archived)'}
        </span>
        <ErrorText message={update.error?.message ?? remove.error?.message} />
      </span>
      <button type="button" className="link-btn" onClick={rename}>
        Rename
      </button>
      <button
        type="button"
        className="link-btn"
        onClick={() => update.mutate({ archived: !category.archived })}
      >
        {category.archived ? 'Bring back' : 'Archive'}
      </button>
      <button type="button" className="link-btn" onClick={() => remove.mutate()}>
        Delete
      </button>
    </li>
  )
}

function Categories({ area, rows }: { area: MoneyArea; rows: Category[] }) {
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [name, setName] = useState('')
  const add = useSave((body: object) => api('/categories', 'POST', body))
  return (
    <section className="card">
      <div className="side-head">
        <h2>Categories</h2>
        <Segmented
          label="Kind of category"
          value={kind}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
          onChange={setKind}
        />
      </div>
      <form
        className="quick-add"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) add.mutate({ area, kind, name }, { onSuccess: () => setName('') })
        }}
      >
        <input
          dir="auto"
          aria-label="New category"
          placeholder={`New ${kind} category`}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="btn" disabled={add.isPending}>
          Add
        </button>
        <ErrorText message={add.error?.message} />
      </form>
      <ul className="rows">
        {rows
          .filter((c) => c.area === area && c.kind === kind)
          .map((c) => (
            <CategoryRow key={c.id} category={c} />
          ))}
      </ul>
    </section>
  )
}

function PasswordForm() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const change = useMutation({
    mutationFn: () =>
      api('/auth/password', 'POST', { current_password: current, new_password: next }),
    onSuccess: () => {
      setCurrent('')
      setNext('')
    },
  })
  return (
    <Form
      onSubmit={() => change.mutate()}
      submitLabel="Change password"
      pending={change.isPending}
      error={change.error?.message}
    >
      <Field label="Current password">
        <input
          type="password"
          required
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </Field>
      <Field label="New password" hint="At least 12 characters. Other browsers are signed out.">
        <input
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </Field>
      {change.isSuccess && <p role="status">Password changed.</p>}
    </Form>
  )
}

export function SettingsPage({ username }: { username: string }) {
  const client = useQueryClient()
  const [params] = useSearchParams()
  const [area, setArea] = useState<MoneyArea>(params.get('area') === 'business' ? 'business' : 'personal')
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const accounts = useAccounts()
  const categories = useCategories()
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', 'POST'),
    onSuccess: () => {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== ME[0] })
      return client.resetQueries({ queryKey: ME })
    },
  })

  return (
    <>
      <header className="page-head">
        <h1>Settings</h1>
        <Segmented label="Area" value={area} options={MONEY_AREAS} onChange={setArea} />
      </header>
      {!accounts.data || !categories.data ? (
        <QueryState queries={[accounts, categories]} />
      ) : (
        <div className="columns even">
          <section className="card">
            <div className="side-head">
              <h2>Accounts</h2>
              <button type="button" className="btn" onClick={() => setEditing('new')}>
                Add account
              </button>
            </div>
            <ul className="rows">
              {accounts.data
                .filter((a) => a.area === area)
                .map((a) => (
                  <li key={a.id}>
                    <button type="button" className="entry" onClick={() => setEditing(a)}>
                      <span className="entry-text">
                        <span dir="auto" className={a.archived ? 'muted' : ''}>
                          {a.name}
                          {a.archived && ' (archived)'}
                        </span>
                        <span className="meta">{labelOf(ACCOUNT_TYPES, a.type)}</span>
                      </span>
                      <Money cents={a.balance} />
                    </button>
                  </li>
                ))}
            </ul>
          </section>
          <Categories key={area} area={area} rows={categories.data} />
        </div>
      )}
      <section className="card narrow">
        <div className="side-head">
          <h2>Signed in as {username}</h2>
          <button
            type="button"
            className="btn"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            Sign out
          </button>
        </div>
        <ErrorText message={logout.error?.message} />
        <PasswordForm />
      </section>
      {editing && (
        <AccountDialog
          area={area}
          account={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
