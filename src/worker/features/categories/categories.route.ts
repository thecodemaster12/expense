// HTTP + validation for /api/categories. SQL lives in categories.service.ts.
import { Hono } from 'hono'
import { z } from 'zod'
import { categoryInput, categoryPatch } from '../../../shared/schemas/category.ts'
import { id } from '../../../shared/schemas/common.ts'
import { getDb } from '../../db/index.ts'
import { jsonBody, parse } from '../../lib/http.ts'
import * as service from './categories.service.ts'

const idParam = z.object({ id: z.coerce.number().pipe(id) })
const deleteQuery = z.object({ moveTo: z.coerce.number().pipe(id).optional() })

export const categoriesRoute = new Hono<{ Bindings: Env }>()
  .get('/', async (c) => c.json(await service.listCategories(getDb(c.env.DB))))
  .post('/', async (c) => {
    const body = await jsonBody(c)
    const input = parse(categoryInput, body)
    // sortOrder has a schema default; only an explicitly sent one overrides "end of list"
    const sent = typeof body === 'object' && body !== null && 'sortOrder' in body
    return c.json(await service.createCategory(getDb(c.env.DB), { ...input, sortOrder: sent ? input.sortOrder : undefined }), 201)
  })
  .patch('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param())
    const patch = parse(categoryPatch, await jsonBody(c))
    return c.json(await service.updateCategory(getDb(c.env.DB), id, patch))
  })
  .get('/:id/usage', async (c) => c.json(await service.getCategoryUsage(getDb(c.env.DB), parse(idParam, c.req.param()).id)))
  .delete('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param())
    const { moveTo } = parse(deleteQuery, c.req.query())
    await service.deleteCategory(getDb(c.env.DB), id, moveTo)
    return c.body(null, 204)
  })
