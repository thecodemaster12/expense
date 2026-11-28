import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import type { GroupInput } from '../../../shared/schemas/group.ts'
import * as api from '../../lib/api.ts'
import { accountsQuery, categoriesQuery, invalidateMoney } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { ConfirmDialog } from '../../ui/ConfirmDialog.tsx'
import { useToast } from '../../ui/toast-context.ts'
import { FormHeader } from './FormHeader.tsx'
import { GroupForm } from './GroupForm.tsx'
import { fromGroup } from './group-form.ts'
import { useClose } from './useClose.ts'

/** Edit or delete a whole group. Its items change only here (decisions/0006-group-expense.md). */
export function GroupEditPage() {
  const id = Number(useParams().id)
  const close = useClose('/transactions')
  const queryClient = useQueryClient()
  const toast = useToast()
  const accounts = useQuery(accountsQuery)
  const categories = useQuery(categoriesQuery)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const remove = useMutation({
    mutationFn: () => api.deleteGroup(id),
    onSuccess: () => {
      toast({ message: `Deleted ${group.data?.title ?? 'group'}` })
      close()
      void invalidateMoney(queryClient)
    },
    onError: () => toast({ message: "Couldn't delete. Try again." }),
  })

  // Stop fetching once deleted, so the page doesn't flash "not found" on its way out.
  const group = useQuery({
    queryKey: ['transactions', 'group', id],
    queryFn: () => api.getGroup(id),
    enabled: Number.isInteger(id) && !remove.isSuccess,
    retry: false,
  })

  const save = useMutation({
    mutationFn: (input: GroupInput) => api.updateGroup(id, input),
    onSuccess: (g) => {
      void invalidateMoney(queryClient)
      toast({ message: `Updated ${g.title}` })
      close()
    },
    onError: (e) => {
      if (e instanceof api.ApiError && e.status === 400) setServerErrors(e.fields)
      else toast({ message: "Couldn't save. Try again." })
    },
  })

  if (group.isError || !Number.isInteger(id)) {
    return (
      <>
        <FormHeader title="Edit group" onClose={close} />
        <p className="mt-4 text-muted">
          This group doesn't exist anymore.{' '}
          <Link to="/transactions" className="font-semibold text-primary underline">
            Back to Transactions
          </Link>
        </p>
      </>
    )
  }

  return (
    <>
      <FormHeader title="Edit group" onClose={close} />
      {group.data && accounts.data && categories.data ? (
        <div className="max-w-md">
          <GroupForm
            accounts={accounts.data}
            categories={categories.data}
            initial={fromGroup(group.data)}
            saving={save.isPending}
            serverErrors={serverErrors}
            submitLabel="Save changes"
            onSubmit={(input) => {
              setServerErrors({})
              save.mutate(input)
            }}
          />
          <Button variant="secondary" className="mt-3 w-full text-expense" onClick={() => setConfirming(true)}>
            <Trash2 size={16} aria-hidden /> Delete group
          </Button>
          <ConfirmDialog
            open={confirming}
            title={`Delete ${group.data.title} and its ${group.data.items.length} items?`}
            confirmLabel="Delete"
            busy={remove.isPending}
            onConfirm={() => remove.mutate()}
            onCancel={() => setConfirming(false)}
          />
        </div>
      ) : (
        <p className="mt-4 text-muted">Loading…</p>
      )}
    </>
  )
}
