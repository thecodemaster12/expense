import { Hono } from 'hono'
import { accountsRoute } from './features/accounts/accounts.route.ts'
import { categoriesRoute } from './features/categories/categories.route.ts'
import { groupsRoute } from './features/groups/groups.route.ts'
import { meRoute } from './features/me/me.route.ts'
import { summaryRoute } from './features/summary/summary.route.ts'
import { transactionsRoute } from './features/transactions/transactions.route.ts'
import { HttpError } from './lib/http.ts'

const app = new Hono<{ Bindings: Env }>().basePath('/api')

app.get('/health', (c) => c.json({ ok: true }))
app.route('/me', meRoute)
app.route('/accounts', accountsRoute)
app.route('/categories', categoriesRoute)
app.route('/groups', groupsRoute)
app.route('/summary', summaryRoute)
app.route('/transactions', transactionsRoute)

app.notFound((c) => c.json({ error: 'not found' }, 404))
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, ...(err.fields && { fields: err.fields }) }, err.status)
  console.error(err)
  return c.json({ error: 'server error' }, 500)
})

export default app
