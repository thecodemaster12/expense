import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { formatTaka } from '../../../shared/money.ts'
import * as api from '../../lib/api.ts'
import { accountsQuery, categoriesQuery, invalidateMoney } from '../../lib/queries.ts'
import { useToast } from '../../ui/toast-context.ts'
import { FormHeader } from './FormHeader.tsx'
import { useClose } from './useClose.ts'
import { newForm } from './form.ts'
import { GroupForm } from './GroupForm.tsx'
import { newGroupForm } from './group-form.ts'
import { lastAccountId, rememberAccount } from './lastAccount.ts'
import { describe } from './list.ts'
import { TransactionForm } from './TransactionForm.tsx'

export function AddPage() {
  const close = useClose()
  const queryClient = useQueryClient()
  const toast = useToast()
  const accounts = useQuery(accountsQuery)
  const categories = useQuery(categoriesQuery)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [grouped, setGrouped] = useState(false)

  function undo(remove: () => Promise<void>) {
    remove()
      .then(() => invalidateMoney(queryClient))
      .then(() => toast({ message: 'Undone' }))
      .catch(() => toast({ message: "Couldn't undo. Delete it from Transactions." }))
  }

  const save = useMutation({
    mutationFn: api.createTransaction,
    onSuccess: (t) => {
      rememberAccount(t.accountId)
      void invalidateMoney(queryClient)
      const verb = t.type === 'transfer' ? 'Moved' : 'Saved'
      toast({
        message: `${verb} ${describe(t, accounts.data, categories.data)}`,
        action: { label: 'Undo', onClick: () => undo(() => api.deleteTransaction(t.id)) },
      })
      close()
    },
    onError,
  })

  const saveGroup = useMutation({
    mutationFn: api.createGroup,
    onSuccess: (g) => {
      rememberAccount(g.accountId)
      void invalidateMoney(queryClient)
      const total = g.items.reduce((sum, i) => sum + i.amount, 0)
      toast({
        message: `Saved ${g.title} · ${formatTaka(total)}`,
        action: { label: 'Undo', onClick: () => undo(() => api.deleteGroup(g.id)) },
      })
      close()
    },
    onError,
  })

  function onError(e: Error) {
    if (e instanceof api.ApiError && e.status === 400) setServerErrors(e.fields)
    else toast({ message: "Couldn't save. Try again." })
  }

  return (
    <>
      <FormHeader title="Add" onClose={close} />
      <button
        type="button"
        role="switch"
        aria-checked={grouped}
        onClick={() => {
          setGrouped((g) => !g)
          setServerErrors({})
        }}
        className="mt-4 flex w-full max-w-md items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 text-left"
      >
        <span>
          <span className="block text-label font-semibold">Several items (group)</span>
          <span className="block text-body-sm text-muted">One shop visit, e.g. Shopno, with each item listed</span>
        </span>
        <span className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${grouped ? 'bg-primary' : 'bg-border-input'}`} aria-hidden>
          <span className={`size-5 rounded-full bg-white shadow-card transition-transform ${grouped ? 'translate-x-5' : ''}`} />
        </span>
      </button>
      {accounts.data && categories.data && grouped ? (
        <GroupForm
          accounts={accounts.data}
          categories={categories.data}
          initial={newGroupForm(accounts.data, lastAccountId())}
          saving={saveGroup.isPending}
          serverErrors={serverErrors}
          submitLabel="Save group"
          onSubmit={(input) => {
            setServerErrors({})
            saveGroup.mutate(input)
          }}
        />
      ) : accounts.data && categories.data ? (
        <TransactionForm
          accounts={accounts.data}
          categories={categories.data}
          initial={newForm(accounts.data, lastAccountId())}
          saving={save.isPending}
          serverErrors={serverErrors}
          submitLabel="Save"
          onSubmit={(input) => {
            setServerErrors({})
            save.mutate(input)
          }}
        />
      ) : accounts.isError || categories.isError ? (
        <p className="mt-4 text-expense">Couldn't load accounts. Check your connection and reopen.</p>
      ) : (
        <p className="mt-4 text-muted">Loading…</p>
      )}
    </>
  )
}
