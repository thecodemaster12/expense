import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { dayLabel, monthLabel, monthOf, todayDhaka } from '../../../shared/date.ts'
import type { GroupInfo, Transaction, TransactionQuery, TransactionType } from '../../../shared/schemas/transaction.ts'
import * as api from '../../lib/api.ts'
import { accountsQuery, categoriesQuery, invalidateMoney } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { ConfirmDialog } from '../../ui/ConfirmDialog.tsx'
import { Money } from '../../ui/Money.tsx'
import { Select } from '../../ui/Input.tsx'
import { MonthSwitcher } from '../../ui/MonthSwitcher.tsx'
import { SegmentedControl } from '../../ui/SegmentedControl.tsx'
import { useToast } from '../../ui/toast-context.ts'
import { BalanceCard } from './BalanceCard.tsx'
import { GroupRow } from './GroupRow.tsx'
import { balanceAccount, describe, foldGroups, groupByDay, readFilters, writeFilters } from './list.ts'
import { TransactionRow } from './TransactionRow.tsx'

const typeOptions: { value: TransactionType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
]

export function TransactionsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params, monthOf(todayDhaka()))
  // replace: filter tweaks don't pile up in Back history
  const update = (patch: Partial<TransactionQuery>) => setParams(writeFilters({ ...filters, ...patch }), { replace: true })

  const accounts = useQuery(accountsQuery)
  const categories = useQuery(categoriesQuery)
  const list = useInfiniteQuery({
    queryKey: ['transactions', 'list', filters],
    queryFn: ({ pageParam }) => api.listTransactions({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })

  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const remove = useMutation({
    mutationFn: (t: Transaction) => api.deleteTransaction(t.id),
    onSuccess: (_, t) => {
      setDeleting(null)
      void invalidateMoney(queryClient)
      toast({ message: `Deleted ${describe(t, accounts.data, categories.data)}` })
    },
    onError: () => toast({ message: "Couldn't delete. Try again." }),
  })

  // Groups start collapsed; long-press a group to delete it with all its items.
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const toggle = (id: number) => setExpanded((open) => new Set(open.has(id) ? [...open].filter((x) => x !== id) : [...open, id]))
  type GroupToDelete = { id: number; title: string; count: number }
  const [deletingGroup, setDeletingGroup] = useState<GroupToDelete | null>(null)
  const removeGroup = useMutation({
    mutationFn: (g: GroupToDelete) => api.deleteGroup(g.id),
    onSuccess: (_, g) => {
      setDeletingGroup(null)
      void invalidateMoney(queryClient)
      toast({ message: `Deleted ${g.title}` })
    },
    onError: () => toast({ message: "Couldn't delete. Try again." }),
  })
  const groups = Object.assign({}, ...(list.data?.pages.map((p) => p.groups) ?? [])) as Record<number, GroupInfo>
  const category = (id: number | null) => categories.data?.find((c) => c.id === id)

  const accountName = (id: number | null) => accounts.data?.find((a) => a.id === id)?.name ?? ''
  const categoryOptions = (categories.data ?? []).filter((c) => !filters.type || c.kind === filters.type)
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const left = balanceAccount(accounts.data, filters.accountId)

  function setType(value: TransactionType | 'all') {
    const type = value === 'all' ? undefined : value
    const category = categories.data?.find((c) => c.id === filters.categoryId)
    const keepCategory = category && type !== 'transfer' && (!type || category.kind === type)
    update({ type, categoryId: keepCategory ? filters.categoryId : undefined })
  }

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-headline-sm lg:text-headline">Transactions</h1>
        <MonthSwitcher month={filters.month} onChange={(month) => update({ month })} />
      </div>
      {left && <BalanceCard account={left} />}

      <div className="mt-4 space-y-2">
        <SegmentedControl label="Type" options={typeOptions} value={filters.type ?? 'all'} onChange={setType} />
        <div className="grid grid-cols-2 gap-2">
          <Select
            aria-label="Account"
            className="h-10 w-full"
            value={filters.accountId ?? ''}
            onChange={(e) => update({ accountId: Number(e.target.value) || undefined })}
          >
            <option value="">All accounts</option>
            {accounts.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          {filters.type !== 'transfer' && (
            <Select
              aria-label="Category"
              className="h-10 w-full"
              value={filters.categoryId ?? ''}
              onChange={(e) => update({ categoryId: Number(e.target.value) || undefined })}
            >
              <option value="">All categories</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      {list.isPending ? (
        <p className="mt-6 text-muted">Loading…</p>
      ) : list.isError ? (
        <p className="mt-6 text-expense">Couldn't load entries. Check your connection.</p>
      ) : items.length === 0 ? (
        <p className="mt-6 text-muted">No entries for {monthLabel(filters.month)}.</p>
      ) : (
        <div className="mt-6 space-y-6">
          {groupByDay(items).map((group) => (
            <section key={group.date}>
              <div className="flex items-baseline justify-between px-1 pb-2">
                <h2 className="font-mono text-mono-label uppercase text-muted">{dayLabel(group.date)}</h2>
                {group.spent > 0 && (
                  <span className="text-body-sm text-muted">
                    Spent <Money amount={group.spent} />
                  </span>
                )}
              </div>
              <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface shadow-card">
                {foldGroups(group.items).map((row) =>
                  row.kind === 'single' ? (
                    <TransactionRow
                      key={row.t.id}
                      t={row.t}
                      category={category(row.t.categoryId)}
                      accountName={accountName}
                      onOpen={() => navigate(`/transactions/${row.t.id}/edit`)}
                      onLongPress={() => setDeleting(row.t)}
                    />
                  ) : (
                    <GroupRow
                      key={`g${row.groupId}-${row.items[0].id}`}
                      info={groups[row.groupId]}
                      items={row.items}
                      expanded={expanded.has(row.groupId)}
                      category={category}
                      accountName={accountName}
                      onToggle={() => toggle(row.groupId)}
                      onOpen={() => navigate(`/groups/${row.groupId}/edit`)}
                      onLongPress={() =>
                        setDeletingGroup({ id: row.groupId, title: groups[row.groupId]?.title ?? 'group', count: groups[row.groupId]?.count ?? row.items.length })
                      }
                    />
                  ),
                )}
              </ul>
            </section>
          ))}

          {list.hasNextPage && (
            <Button variant="secondary" className="w-full" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
              {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!deleting}
        title={deleting ? `Delete ${describe(deleting, accounts.data, categories.data)}?` : ''}
        confirmLabel="Delete"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      />
      <ConfirmDialog
        open={!!deletingGroup}
        title={deletingGroup ? `Delete ${deletingGroup.title} and its ${deletingGroup.count} items?` : ''}
        confirmLabel="Delete"
        busy={removeGroup.isPending}
        onConfirm={() => deletingGroup && removeGroup.mutate(deletingGroup)}
        onCancel={() => setDeletingGroup(null)}
      />
    </div>
  )
}
