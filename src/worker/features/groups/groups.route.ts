// HTTP + validation for /api/groups. SQL lives in groups.service.ts.
import { Hono } from 'hono'
import { z } from 'zod'
import { id } from '../../../shared/schemas/common.ts'
import { groupInput } from '../../../shared/schemas/group.ts'
import { getDb } from '../../db/index.ts'
import { jsonBody, parse } from '../../lib/http.ts'
import * as service from './groups.service.ts'

const idParam = z.object({ id: z.coerce.number().pipe(id) })

export const groupsRoute = new Hono<{ Bindings: Env }>()
  .get('/:id', async (c) => c.json(await service.getGroup(getDb(c.env.DB), parse(idParam, c.req.param()).id)))
  .post('/', async (c) => {
    const input = parse(groupInput, await jsonBody(c))
    return c.json(await service.createGroup(getDb(c.env.DB), input), 201)
  })
  .patch('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param())
    const input = parse(groupInput, await jsonBody(c))
    return c.json(await service.updateGroup(getDb(c.env.DB), id, input))
  })
  .delete('/:id', async (c) => {
    await service.deleteGroup(getDb(c.env.DB), parse(idParam, c.req.param()).id)
    return c.body(null, 204)
  })
