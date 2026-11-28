// HTTP + validation for CSV export (/api/export.csv) and import (/api/import). SQL in io.service.ts.
import { Hono } from 'hono'
import { todayDhaka } from '../../../shared/date.ts'
import { importBody } from '../../../shared/schemas/import.ts'
import { getDb } from '../../db/index.ts'
import { jsonBody, parse } from '../../lib/http.ts'
import * as service from './io.service.ts'

export const ioRoute = new Hono<{ Bindings: Env }>()
  .get('/export.csv', async (c) => {
    const csv = await service.exportCsv(getDb(c.env.DB))
    // BOM so Excel opens ৳ and Bangla text as UTF-8
    return c.body(`\uFEFF${csv}`, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="shompod-all-${todayDhaka()}.csv"`,
    })
  })
  .post('/import', async (c) => {
    const { rows } = parse(importBody, await jsonBody(c))
    return c.json(await service.importRows(getDb(c.env.DB), rows), 201)
  })
