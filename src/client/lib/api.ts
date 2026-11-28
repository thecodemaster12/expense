// The ONLY data door for screens, and the only file that calls fetch (docs/architecture.md).
// Responses are trusted as typed: our own API, shared schemas, inputs validated on the server.
import type { Account, AccountInput, AccountPatch } from '../../shared/schemas/account.ts'
import type { Category, CategoryInput, CategoryPatch } from '../../shared/schemas/category.ts'
import type { Group, GroupInput } from '../../shared/schemas/group.ts'
import type { ImportResult, ImportRow } from '../../shared/schemas/import.ts'
import type { Me } from '../../shared/schemas/me.ts'
import type { MonthTotals, Summary } from '../../shared/schemas/summary.ts'
import type { NewTransaction, Transaction, TransactionPage, TransactionQuery } from '../../shared/schemas/transaction.ts'
import { ApiError } from './api-error.ts'

export { ApiError }

/** Sends JSON to /api; any non-2xx becomes an ApiError with field messages. */
async function send(method: string, path: string, body?: unknown): Promise<Response> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      // Cloudflare Access answers an expired login with a redirect to its sign-in page; catch it instead of following.
      redirect: 'manual',
    })
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.')
  }
  if (res.type === 'opaqueredirect') {
    // Reloading the page shows the Access sign-in; after signing in, the app opens again.
    window.location.reload()
    throw new ApiError(401, 'Signed out. Opening sign-in…')
  }
  if (res.status === 401) throw new ApiError(401, 'This email is not allowed. Sign out and use an allowed email.')
  if (!res.ok) {
    const { error, fields } = ((await res.json().catch(() => null)) ?? {}) as { error?: string; fields?: Record<string, string> }
    throw new ApiError(res.status, error ?? `Request failed (${res.status})`, fields)
  }
  return res
}

/** JSON in, parsed JSON out (nothing for 204). */
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await send(method, path, body)
  return (res.status === 204 ? undefined : await res.json()) as T
}

/** Query string from defined values only, e.g. { month: '2026-11', type: undefined } → "?month=2026-11". */
function query(params: Record<string, string | number | undefined>) {
  const defined = Object.entries(params).filter((e): e is [string, string | number] => e[1] !== undefined)
  return defined.length ? `?${new URLSearchParams(defined.map(([k, v]) => [k, String(v)]))}` : ''
}

export const getMe = () => request<Me>('GET', '/me')

export const listAccounts = () => request<Account[]>('GET', '/accounts')
export const createAccount = (input: AccountInput) => request<Account>('POST', '/accounts', input)
export const updateAccount = (id: number, patch: AccountPatch) => request<Account>('PATCH', `/accounts/${id}`, patch)

export const listCategories = () => request<Category[]>('GET', '/categories')
export const createCategory = (input: CategoryInput) => request<Category>('POST', '/categories', input)
export const updateCategory = (id: number, patch: CategoryPatch) => request<Category>('PATCH', `/categories/${id}`, patch)
export const getCategoryUsage = (id: number) => request<{ count: number }>('GET', `/categories/${id}/usage`)
export const deleteCategory = (id: number, moveTo?: number) => request<void>('DELETE', `/categories/${id}${query({ moveTo })}`)

export const listTransactions = (q: TransactionQuery) => request<TransactionPage>('GET', `/transactions${query(q)}`)
export const getTransaction = (id: number) => request<Transaction>('GET', `/transactions/${id}`)
export const createTransaction = (input: NewTransaction) => request<Transaction>('POST', '/transactions', input)
export const updateTransaction = (id: number, input: NewTransaction) => request<Transaction>('PATCH', `/transactions/${id}`, input)
export const deleteTransaction = (id: number) => request<void>('DELETE', `/transactions/${id}`)

export const getGroup = (id: number) => request<Group>('GET', `/groups/${id}`)
export const createGroup = (input: GroupInput) => request<Group>('POST', '/groups', input)
export const updateGroup = (id: number, input: GroupInput) => request<Group>('PATCH', `/groups/${id}`, input)
export const deleteGroup = (id: number) => request<void>('DELETE', `/groups/${id}`)

/** Every entry as a CSV file (Google Sheet columns + Group). */
export const exportCsv = async () => (await send('GET', '/export.csv')).blob()
/** One chunk of parsed rows (≤ IMPORT_CHUNK); names are matched or created on the server. */
export const importRows = (rows: ImportRow[]) => request<ImportResult>('POST', '/import', { rows })

export const getSummary = (month: string) => request<Summary>('GET', `/summary${query({ month })}`)
export const getMonthTotals = (from: string, to: string) => request<MonthTotals[]>('GET', `/summary/months${query({ from, to })}`)
