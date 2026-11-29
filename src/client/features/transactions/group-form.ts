// Pure form logic for GroupForm (tested in group-form.test.ts).
import { parseTaka } from '../../../shared/money.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Group } from '../../../shared/schemas/group.ts'
import { newForm } from './form.ts'

export type ItemState = { key: number; note: string; amount: string; categoryId: number | null }
/** `discount` is not stored: on save it's spread over the items, so each item is saved at what was paid. */
export type GroupFormState = { title: string; accountId: number | null; date: string; items: ItemState[]; discount: string }

let nextKey = 1
const item = (categoryId: number | null = null, note = '', amount = ''): ItemState => ({ key: nextKey++, note, amount, categoryId })

/** Same account and date defaults as a single entry; starts with one empty item. */
export function newGroupForm(accounts: Account[], lastAccountId: number | null): GroupFormState {
  const { accountId, date } = newForm(accounts, lastAccountId)
  return { title: '', accountId, date, items: [item()], discount: '' }
}

export function fromGroup(g: Group): GroupFormState {
  return { title: g.title, accountId: g.accountId, date: g.date, items: g.items.map((i) => item(i.categoryId, i.note, String(i.amount))), discount: '' }
}

/** A new row starts with the previous row's category: shop items are often the same kind. */
export function addItem(state: GroupFormState): GroupFormState {
  return { ...state, items: [...state.items, item(state.items.at(-1)?.categoryId ?? null)] }
}

export function removeItem(state: GroupFormState, key: number): GroupFormState {
  return state.items.length > 1 ? { ...state, items: state.items.filter((i) => i.key !== key) } : state
}

export function updateItem(state: GroupFormState, key: number, patch: Partial<Omit<ItemState, 'key'>>): GroupFormState {
  return { ...state, items: state.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }
}

/** Live total of the amounts typed so far. */
export const groupTotal = (state: GroupFormState) => state.items.reduce((sum, i) => sum + (parseTaka(i.amount) ?? 0), 0)

export const groupDiscount = (state: GroupFormState) => parseTaka(state.discount) ?? 0

/** Discount error, or null. Each item must keep at least ৳1 after the discount. */
export function discountError(state: GroupFormState): string | null {
  const discount = groupDiscount(state)
  return discount > 0 && discount > groupTotal(state) - state.items.length ? 'Discount is more than the items cost' : null
}

/**
 * Splits `discount` over `amounts` by size (whole taka, sum exact); leftover taka from rounding
 * go to the biggest items. Each item keeps at least ৳1; assumes discount <= sum - count.
 */
export function spreadDiscount(amounts: number[], discount: number): number[] {
  const total = amounts.reduce((a, b) => a + b, 0)
  if (discount <= 0 || total === 0) return amounts
  const paid = amounts.map((a) => a - Math.floor((a * discount) / total))
  let left = paid.reduce((a, b) => a + b, 0) - (total - discount)
  const biggestFirst = amounts.map((_, i) => i).sort((a, b) => amounts[b] - amounts[a])
  while (left > 0) {
    for (const i of biggestFirst) {
      if (left > 0 && paid[i] > 1) {
        paid[i]--
        left--
      }
    }
  }
  return paid
}

/** Shape for groupInput.safeParse; missing values become undefined so the schema says what's missing. */
export function toGroupInput(state: GroupFormState): unknown {
  const amounts = state.items.map((i) => parseTaka(i.amount))
  const allValid = amounts.every((a): a is number => a !== null && a > 0)
  const paid = allValid && !discountError(state) ? spreadDiscount(amounts, groupDiscount(state)) : amounts
  return {
    title: state.title,
    date: state.date,
    accountId: state.accountId ?? undefined,
    items: state.items.map((i, n) => ({ note: i.note, amount: paid[n] ?? undefined, categoryId: i.categoryId ?? undefined })),
  }
}
