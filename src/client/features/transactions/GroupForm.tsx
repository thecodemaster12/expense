import { Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { formatTaka } from '../../../shared/money.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Category } from '../../../shared/schemas/category.ts'
import { fieldErrors } from '../../../shared/schemas/common.ts'
import { groupInput, MAX_GROUP_ITEMS, type GroupInput } from '../../../shared/schemas/group.ts'
import { Button } from '../../ui/Button.tsx'
import { Chip } from '../../ui/Chip.tsx'
import { Field } from '../../ui/Field.tsx'
import { Input, Select } from '../../ui/Input.tsx'
import { DateField } from './DateField.tsx'
import { categoriesFor } from './form.ts'
import { addItem, discountError, groupDiscount, groupTotal, removeItem, toGroupInput, updateItem, type GroupFormState } from './group-form.ts'

type Props = {
  accounts: Account[]
  categories: Category[]
  initial: GroupFormState
  saving: boolean
  /** Field errors from the API (`items.0.amount` etc.); shown until the next submit. */
  serverErrors: Record<string, string>
  submitLabel: string
  onSubmit: (input: GroupInput) => void
}

/** Group expense ("Shopno"): title, account and date once, then item rows. Shared by Add and Edit group. */
export function GroupForm({ accounts, categories, initial, saving, serverErrors, submitLabel, onSubmit }: Props) {
  const [form, setForm] = useState(initial)
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({})
  const errors = { ...serverErrors, ...clientErrors }
  /** Applies an edit and clears the errors of the fields it touched (like the single-entry form). */
  const edit = (fields: string[], change: (f: GroupFormState) => GroupFormState) => {
    setForm(change)
    setClientErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => !fields.includes(key))))
  }

  const active = accounts.filter((a) => !a.archived || a.id === initial.accountId)
  // Expense categories, most-used first; archived ones stay only if a saved item already uses them.
  const chosen = new Set(initial.items.map((i) => i.categoryId))
  const expenseCategories = [
    ...categoriesFor(categories, 'expense'),
    ...categories.filter((c) => c.kind === 'expense' && c.archived && chosen.has(c.id)),
  ]
  const total = groupTotal(form)
  const discount = groupDiscount(form)

  function submit(e: FormEvent) {
    e.preventDefault()
    const result = groupInput.safeParse(toGroupInput(form))
    const discountProblem = discountError(form)
    if (!result.success || discountProblem) {
      return setClientErrors({ ...(result.success ? {} : fieldErrors(result.error)), ...(discountProblem ? { discount: discountProblem } : {}) })
    }
    setClientErrors({})
    onSubmit(result.data)
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 max-w-md space-y-6">
      <Field label="Title" error={errors.title}>
        <Input
          aria-label="Title"
          aria-invalid={!!errors.title}
          value={form.title}
          maxLength={60}
          placeholder="e.g. Shopno"
          onChange={(e) => edit(['title'], (f) => ({ ...f, title: e.target.value }))}
          className="w-full"
        />
      </Field>

      <Field label="Account" error={errors.accountId}>
        <div className="flex flex-wrap gap-2">
          {active.map((a) => (
            <Chip key={a.id} selected={form.accountId === a.id} onClick={() => edit(['accountId'], (f) => ({ ...f, accountId: a.id }))}>
              {a.name}
            </Chip>
          ))}
        </div>
      </Field>

      <DateField value={form.date} error={errors.date} onChange={(date) => edit(['date'], (f) => ({ ...f, date }))} />

      <Field label="Items" error={errors.items}>
        <ol className="space-y-3">
          {form.items.map((item, i) => {
            const err = (field: string) => errors[`items.${i}.${field}`]
            const rowErrors = [err('note'), err('amount'), err('categoryId')].filter(Boolean)
            return (
              <li key={item.key} className="rounded-card border border-border bg-surface p-3">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={`Item ${i + 1} name`}
                    aria-invalid={!!err('note')}
                    value={item.note}
                    maxLength={200}
                    placeholder="e.g. Rice"
                    onChange={(e) => edit([`items.${i}.note`], (f) => updateItem(f, item.key, { note: e.target.value }))}
                    className="min-w-0 flex-1"
                  />
                  <button
                    type="button"
                    aria-label={`Remove item ${i + 1}`}
                    disabled={form.items.length === 1}
                    onClick={() => edit(Object.keys(clientErrors).filter((k) => k.startsWith('items')), (f) => removeItem(f, item.key))}
                    className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted disabled:opacity-30"
                  >
                    <X size={18} aria-hidden />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2">
                  <Input
                    aria-label={`Item ${i + 1} amount`}
                    aria-invalid={!!err('amount')}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="৳0"
                    value={item.amount ? formatTaka(Number(item.amount)) : ''}
                    onChange={(e) => edit([`items.${i}.amount`], (f) => updateItem(f, item.key, { amount: e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12) }))}
                    className="w-full font-mono"
                  />
                  <Select
                    aria-label={`Item ${i + 1} category`}
                    aria-invalid={!!err('categoryId')}
                    value={item.categoryId ?? ''}
                    onChange={(e) => edit([`items.${i}.categoryId`], (f) => updateItem(f, item.key, { categoryId: Number(e.target.value) || null }))}
                    className="w-full"
                  >
                    <option value="">Category…</option>
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {rowErrors.length > 0 && <p className="mt-1.5 text-body-sm text-expense">{rowErrors.join(' · ')}</p>}
              </li>
            )
          })}
        </ol>
        <Button
          variant="secondary"
          className="mt-3 w-full"
          disabled={form.items.length >= MAX_GROUP_ITEMS}
          onClick={() => edit(['items'], (f) => addItem(f))}
        >
          <Plus size={16} aria-hidden /> Add item
        </Button>
      </Field>

      <Field label="Discount" error={errors.discount}>
        <Input
          aria-label="Discount"
          aria-invalid={!!errors.discount}
          inputMode="numeric"
          autoComplete="off"
          placeholder="৳0"
          value={form.discount ? formatTaka(Number(form.discount)) : ''}
          onChange={(e) => edit(['discount'], (f) => ({ ...f, discount: e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12) }))}
          className="w-full font-mono"
        />
      </Field>

      <div className="space-y-1 border-t border-border pt-4">
        {discount > 0 && (
          <>
            <div className="flex items-baseline justify-between text-body-sm text-secondary">
              <span>Items</span>
              <span className="font-mono">{formatTaka(total)}</span>
            </div>
            <div className="flex items-baseline justify-between text-body-sm text-secondary">
              <span>Discount</span>
              <span className="font-mono">−{formatTaka(discount)}</span>
            </div>
          </>
        )}
        <div className="flex items-baseline justify-between">
          <span className="text-body text-secondary">
            {discount > 0 ? 'Paid' : 'Total'} · {form.items.length} {form.items.length === 1 ? 'item' : 'items'}
          </span>
          <span className="font-mono text-money-lg">{formatTaka(Math.max(total - discount, 0))}</span>
        </div>
        {discount > 0 && <p className="text-body-sm text-muted">The discount is split over the items by price when you save.</p>}
      </div>

      <Button type="submit" disabled={saving} className="w-full">
        {saving ? 'Saving…' : submitLabel}
      </Button>
    </form>
  )
}
