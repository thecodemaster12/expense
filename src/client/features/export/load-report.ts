import { queryOptions } from '@tanstack/react-query'
import type { GroupInfo, Transaction } from '../../../shared/schemas/transaction.ts'
import * as api from '../../lib/api.ts'
import type { ReportData } from './report.ts'

/** Everything a month report needs: the summary plus every page of the month's entries. */
async function loadReport(month: string): Promise<ReportData> {
  const [summary, accounts, categories] = await Promise.all([api.getSummary(month), api.listAccounts(), api.listCategories()])
  const items: Transaction[] = []
  const groups: Record<number, GroupInfo> = {}
  let cursor: string | undefined
  do {
    const page = await api.listTransactions({ month, cursor })
    items.push(...page.items)
    Object.assign(groups, page.groups)
    cursor = page.nextCursor ?? undefined
  } while (cursor)
  return { month, summary, items, groups, accounts, categories }
}

// Under 'transactions' so any write (invalidateMoney) refreshes it.
export const reportQuery = (month: string) => queryOptions({ queryKey: ['transactions', 'report', month], queryFn: () => loadReport(month) })
