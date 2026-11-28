// HTTP + validation for /api/transactions. SQL lives in transactions.service.ts.
import { Hono } from 'hono'
import { z } from 'zod'
import { id } from '../../../shared/schemas/common.ts'
import { transactionInput, transactionQuery } from '../../../shared/schemas/transaction.ts'
import { getDb } from '../../db/index.ts'
import { jsonBody, parse } from '../../lib/http.ts'
import * as service from './transactions.service.ts'

const idParam = z.object({ id: z.coerce.number().pipe(id) })

export const transactionsRoute = new Hono<{ Bindings: Env }>()
  .get('/', async (c) => c.json(await service.listTransactions(getDb(c.env.DB), parse(transactionQuery, c.req.query()))))
  .get('/:id', async (c) => c.json(await service.getTransaction(getDb(c.env.DB), parse(idParam, c.req.param()).id)))
  .post('/', async (c) => {
    const input = parse(transactionInput, await jsonBody(c))
    return c.json(await service.createTransaction(getDb(c.env.DB), input), 201)
  })
  .patch('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param())
    const input = parse(transactionInput, await jsonBody(c))
    return c.json(await service.updateTransaction(getDb(c.env.DB), id, input))
  })
  .delete('/:id', async (c) => {
    await service.deleteTransaction(getDb(c.env.DB), parse(idParam, c.req.param()).id)
    return c.body(null, 204)
  })
