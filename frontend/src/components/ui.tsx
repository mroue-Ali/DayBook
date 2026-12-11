import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { formatMoney } from '../lib/money'
import { Icon } from './Icon'

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    // showModal() focuses the close button, and it overrides React's autoFocus.
    dialog?.querySelector<HTMLElement>('input, textarea')?.focus()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      // Escape: let the page remove the dialog, so its state goes with it.
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  )
}

/** The shared form shell: fields, the error under them, then the buttons. */
export function Form({
  onSubmit,
  submitLabel,
  pending,
  error,
  aside,
  children,
}: {
  onSubmit: () => void
  submitLabel: string
  pending: boolean
  error?: string | null
  aside?: ReactNode
  children: ReactNode
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!pending) onSubmit()
  }
  return (
    <form className="form" onSubmit={submit}>
      {children}
      <ErrorText message={error} />
      <div className="form-actions">
        {aside}
        <button type="submit" className="btn primary" disabled={pending}>
          {pending ? 'Please wait…' : submitLabel}
        </button>
      </div>
    </form>
  )
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export function AmountField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  )
}

/** The options of a select whose values are ids, with an optional "none" choice first. */
export function IdOptions({
  rows,
  none,
}: {
  rows: { id: number; name: string }[]
  none?: string
}) {
  return (
    <>
      {none && <option value="">{none}</option>}
      {rows.map((row) => (
        <option key={row.id} value={row.id}>
          {row.name}
        </option>
      ))}
    </>
  )
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** A delete button that asks once more before doing it. */
export function DeleteButton({
  label = 'Delete',
  question,
  onConfirm,
  disabled,
}: {
  label?: string
  question: string
  onConfirm: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="btn danger"
      disabled={disabled}
      onClick={() => {
        if (window.confirm(question)) onConfirm()
      }}
    >
      {label}
    </button>
  )
}

export function ErrorText({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <p className="error-text" role="alert">
      {message}
    </p>
  )
}

/** Loading and failure for a query, so pages only write the case with data. */
export function QueryState({
  queries,
}: {
  queries: { isPending: boolean; error: Error | null; refetch: () => unknown }[]
}) {
  const failed = queries.find((q) => q.error)
  if (failed?.error) {
    return (
      <div className="empty">
        <ErrorText message={failed.error.message} />
        <button
          type="button"
          className="btn"
          onClick={() => queries.forEach((q) => void q.refetch())}
        >
          Try again
        </button>
      </div>
    )
  }
  return <p className="empty">Loading…</p>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

export function Money({ cents, tone }: { cents: number; tone?: 'in' | 'out' }) {
  const sign = tone === 'in' ? '+' : tone === 'out' ? '−' : ''
  return (
    <span className={`money ${tone ?? ''}`}>
      {sign}
      {formatMoney(cents)}
    </span>
  )
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{children}</span>
    </div>
  )
}
