import type { Account } from '../../../shared/schemas/account.ts'
import { Money } from '../../ui/Money.tsx'

/** Live balance of one account (all time, not just this month), so you know what's left to spend. */
export function BalanceCard({ account }: { account: Account }) {
  return (
    <div className="mt-4 flex items-baseline justify-between rounded-card border border-border bg-surface px-4 py-3 shadow-card">
      <span className="text-body-sm text-secondary">{account.name} left</span>
      <Money amount={account.balance} className={`text-title ${account.balance < 0 ? 'text-expense' : ''}`} />
    </div>
  )
}
