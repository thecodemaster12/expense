import { z } from 'zod'
import { amount, isoDate } from './common.ts'

// Group expense: one shop visit with several items (decisions/0006-group-expense.md).
// Every item is an expense on the group's date and account; each has its own category.

const pick = (what: string) => z.number({ error: `Pick ${what}` }).int().positive()

export const MAX_GROUP_ITEMS = 50

export const groupItem = z.object({
  note: z.string().trim().min(1, { error: 'Enter the item' }).max(200),
  amount,
  categoryId: pick('a category'),
})

/** Used for both create and edit: edits replace the whole group. Item errors come back as `items.0.amount` etc. */
export const groupInput = z.object({
  title: z.string().trim().min(1, { error: 'Enter a title' }).max(60),
  date: isoDate,
  accountId: pick('an account'),
  items: z.array(groupItem).min(1, { error: 'Add at least one item' }).max(MAX_GROUP_ITEMS, { error: `At most ${MAX_GROUP_ITEMS} items` }),
})

export type GroupItem = z.infer<typeof groupItem>
export type GroupInput = z.infer<typeof groupInput>
export type Group = Omit<GroupInput, 'items'> & { id: number; items: (GroupItem & { id: number })[] }
