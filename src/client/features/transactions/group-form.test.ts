import { describe, expect, it } from 'vitest'
import { groupInput } from '../../../shared/schemas/group.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { addItem, fromGroup, groupTotal, newGroupForm, removeItem, toGroupInput, updateItem } from './group-form.ts'

const acc = (id: number, archived = false): Account => ({ id, name: `a${id}`, color: 'gray', icon: 'wallet', openingBalance: 0, sortOrder: id, archived, balance: 0 })

describe('group form', () => {
  it('starts with one empty item and the last-used active account', () => {
    const f = newGroupForm([acc(1), acc(2)], 2)
    expect(f).toMatchObject({ title: '', accountId: 2 })
    expect(f.items).toHaveLength(1)
  })

  it('a new item takes the previous item category; the last item cannot be removed', () => {
    let f = newGroupForm([acc(1)], null)
    f = updateItem(f, f.items[0].key, { categoryId: 7 })
    f = addItem(f)
    expect(f.items.map((i) => i.categoryId)).toEqual([7, 7])
    f = removeItem(f, f.items[1].key)
    expect(removeItem(f, f.items[0].key).items).toHaveLength(1)
  })

  it('totals typed amounts and builds valid input', () => {
    let f = newGroupForm([acc(1)], null)
    f = { ...f, title: 'Shopno' }
    f = updateItem(f, f.items[0].key, { note: 'Rice', amount: '900', categoryId: 2 })
    f = addItem(f)
    f = updateItem(f, f.items[1].key, { note: 'Oil', amount: '350' })
    expect(groupTotal(f)).toBe(1250)
    const parsed = groupInput.safeParse(toGroupInput(f))
    expect(parsed.success && parsed.data.items).toEqual([
      { note: 'Rice', amount: 900, categoryId: 2 },
      { note: 'Oil', amount: 350, categoryId: 2 },
    ])
  })

  it('reports missing fields per item', () => {
    const f = { ...newGroupForm([acc(1)], null), title: 'Shopno' }
    const parsed = groupInput.safeParse(toGroupInput(f))
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues.map((i) => i.path.join('.')).sort()).toEqual(['items.0.amount', 'items.0.categoryId', 'items.0.note'])
  })

  it('round-trips a saved group', () => {
    const f = fromGroup({ id: 3, title: 'Agora', date: '2026-11-02', accountId: 1, items: [{ id: 9, note: 'Fish', amount: 1200, categoryId: 2 }] })
    expect(toGroupInput(f)).toEqual({ title: 'Agora', date: '2026-11-02', accountId: 1, items: [{ note: 'Fish', amount: 1200, categoryId: 2 }] })
  })
})
