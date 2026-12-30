import { useState } from 'react'
import { api } from '../api/client'
import { useSave } from '../api/queries'
import { potPath } from '../lib/keep'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import type { PlanItem } from '../lib/plan'
import { AmountField, Dialog, Form } from './ui'

/** Set by hand how much is put aside for one item: to start with, to correct, or to take back. */
export function KeptDialog({ item, onClose }: { item: PlanItem; onClose: () => void }) {
  const [amount, setAmount] = useState(item.kept ? toInput(item.kept) : '')
  const [problem, setProblem] = useState<string | null>(null)
  const save = useSave((kept: number) => api(potPath(item)!, 'PUT', { kept }))

  const submit = () => {
    const cents = parseMoney(amount)
    if (cents === null) return setProblem('Type an amount, like 10, or 0 for nothing')
    if (cents > item.amount) return setProblem(`It only needs ${formatMoney(item.amount)}`)
    setProblem(null)
    save.mutate(cents, { onSuccess: onClose })
  }

  return (
    <Dialog title={`Kept for ${item.name}`} onClose={onClose}>
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={save.isPending}
        error={problem ?? save.error?.message}
      >
        <p className="hint">
          How much of the {formatMoney(item.amount)} you have put aside. It stays in your account,
          but it no longer counts as left to spend.
        </p>
        <AmountField label="Kept ($)" value={amount} onChange={setAmount} />
      </Form>
    </Dialog>
  )
}
