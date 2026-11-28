// Pure form logic for GroupForm (tested in group-form.test.ts).
import { parseTaka } from '../../../shared/money.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Group } from '../../../shared/schemas/group.ts'
import { newForm } from './form.ts'

export type ItemState = { key: number; note: string; amount: string; categoryId: number | null }
export type GroupFormState = { title: string; accountId: number | null; date: string; items: ItemState[] }

let nextKey = 1
const item = (categoryId: number | null = null, note = '', amount = ''): ItemState => ({ key: nextKey++, note, amount, categoryId })

/** Same account and date defaults as a single entry; starts with one empty item. */
export function newGroupForm(accounts: Account[], lastAccountId: number | null): GroupFormState {
  const { accountId, date } = newForm(accounts, lastAccountId)
  return { title: '', accountId, date, items: [item()] }
}

export function fromGroup(g: Group): GroupFormState {
  return { title: g.title, accountId: g.accountId, date: g.date, items: g.items.map((i) => item(i.categoryId, i.note, String(i.amount))) }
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

/** Shape for groupInput.safeParse; missing values become undefined so the schema says what's missing. */
export function toGroupInput(state: GroupFormState): unknown {
  return {
    title: state.title,
    date: state.date,
    accountId: state.accountId ?? undefined,
    items: state.items.map((i) => ({ note: i.note, amount: parseTaka(i.amount) ?? undefined, categoryId: i.categoryId ?? undefined })),
  }
}
