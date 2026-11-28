// HTTP + validation for /api/accounts. SQL lives in accounts.service.ts.
import { Hono } from 'hono'
import { z } from 'zod'
import { accountInput, accountPatch } from '../../../shared/schemas/account.ts'
import { id } from '../../../shared/schemas/common.ts'
import { getDb } from '../../db/index.ts'
import { jsonBody, parse } from '../../lib/http.ts'
import * as service from './accounts.service.ts'

const idParam = z.object({ id: z.coerce.number().pipe(id) })

export const accountsRoute = new Hono<{ Bindings: Env }>()
  .get('/', async (c) => c.json(await service.listAccounts(getDb(c.env.DB))))
  .post('/', async (c) => {
    const body = await jsonBody(c)
    const input = parse(accountInput, body)
    // sortOrder has a schema default; only an explicitly sent one overrides "end of list"
    const sent = typeof body === 'object' && body !== null && 'sortOrder' in body
    return c.json(await service.createAccount(getDb(c.env.DB), { ...input, sortOrder: sent ? input.sortOrder : undefined }), 201)
  })
  .patch('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param())
    const patch = parse(accountPatch, await jsonBody(c))
    return c.json(await service.updateAccount(getDb(c.env.DB), id, patch))
  })
