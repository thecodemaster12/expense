import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { accountsRoute } from './features/accounts/accounts.route.ts'
import { categoriesRoute } from './features/categories/categories.route.ts'
import { groupsRoute } from './features/groups/groups.route.ts'
import { ioRoute } from './features/io/io.route.ts'
import { meRoute } from './features/me/me.route.ts'
import { summaryRoute } from './features/summary/summary.route.ts'
import { transactionsRoute } from './features/transactions/transactions.route.ts'
import { accessAuth } from './lib/auth.ts'
import { HttpError } from './lib/http.ts'

const app = new Hono<{ Bindings: Env }>().basePath('/api')

// Headers for API responses; the app pages get theirs from public/_headers.
app.use(secureHeaders({ crossOriginResourcePolicy: 'same-origin' }))
// Never let a browser or proxy cache money data.
app.use(async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
})

app.get('/health', (c) => c.json({ ok: true })) // no data, so it stays open (uptime checks)
// Everything registered below needs a valid Access login (lib/auth.ts).
app.use(accessAuth)
app.route('/me', meRoute)
app.route('/accounts', accountsRoute)
app.route('/categories', categoriesRoute)
app.route('/groups', groupsRoute)
app.route('/summary', summaryRoute)
app.route('/transactions', transactionsRoute)
app.route('/', ioRoute)

app.notFound((c) => c.json({ error: 'not found' }, 404))
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, ...(err.fields && { fields: err.fields }) }, err.status)
  console.error(err)
  return c.json({ error: 'server error' }, 500)
})

export default app
