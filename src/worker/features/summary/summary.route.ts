// HTTP + validation for /api/summary. SQL lives in summary.service.ts.
import { Hono } from 'hono'
import { monthsQuery, summaryQuery } from '../../../shared/schemas/summary.ts'
import { getDb } from '../../db/index.ts'
import { parse } from '../../lib/http.ts'
import * as service from './summary.service.ts'

export const summaryRoute = new Hono<{ Bindings: Env }>()
  .get('/', async (c) => c.json(await service.getSummary(getDb(c.env.DB), parse(summaryQuery, c.req.query()).month)))
  .get('/months', async (c) => {
    const { from, to } = parse(monthsQuery, c.req.query())
    return c.json(await service.getMonthTotals(getDb(c.env.DB), from, to))
  })
