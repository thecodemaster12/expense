import { ChevronDown, ShoppingBasket } from 'lucide-react'
import type { Category } from '../../../shared/schemas/category.ts'
import type { GroupInfo, Transaction } from '../../../shared/schemas/transaction.ts'
import { Money } from '../../ui/Money.tsx'
import { TransactionRow } from './TransactionRow.tsx'
import { useLongPress } from './useLongPress.ts'

type Props = {
  /** Full title/total/count from the API; `items` may be fewer (filters, or the rest is on the next page). */
  info: GroupInfo | undefined
  items: Transaction[]
  expanded: boolean
  category: (id: number | null) => Category | undefined
  accountName: (id: number | null) => string
  onToggle: () => void
  onOpen: () => void
  onLongPress: () => void
}

/** One collapsible row for a group expense; tap to show its items, tap an item to edit the group. */
export function GroupRow({ info, items, expanded, category, accountName, onToggle, onOpen, onLongPress }: Props) {
  const { handlers, wasLongPress } = useLongPress(onLongPress)
  const count = info?.count ?? items.length
  const shown = items.length < count ? `${items.length} of ${count} items` : `${count} ${count === 1 ? 'item' : 'items'}`

  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        {...handlers}
        onClick={() => !wasLongPress() && onToggle()}
        className="flex w-full items-center gap-3 px-4 py-3 text-left select-none hover:bg-surface-muted [-webkit-touch-callout:none]"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-input bg-expense-soft text-expense" aria-hidden>
          <ShoppingBasket size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium">{info?.title ?? 'Group'}</span>
          <span className="mt-0.5 block truncate text-body-sm text-muted">
            {shown} · {accountName(items[0].accountId)}
          </span>
        </span>
        <Money amount={info?.total ?? items.reduce((s, t) => s + t.amount, 0)} type="expense" className="text-money" />
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <ul className="divide-y divide-border border-t border-border bg-canvas pl-6">
          {/* the list is newest-first; show items in the order they were entered */}
          {[...items].reverse().map((t) => (
            <TransactionRow
              key={t.id}
              t={t}
              category={category(t.categoryId)}
              accountName={accountName}
              onOpen={onOpen}
              onLongPress={onLongPress}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
