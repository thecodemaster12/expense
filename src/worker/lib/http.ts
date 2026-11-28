import type { Context } from 'hono'
import type { z } from 'zod'
import { fieldErrors } from '../../shared/schemas/common.ts'

/** Thrown by routes and services; index.ts turns it into `{ error, fields? }` JSON (docs/api.md). */
export class HttpError extends Error {
  readonly status: 400 | 404
  readonly fields: Record<string, string> | undefined

  constructor(status: 400 | 404, message: string, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

export const notFound = (what: string): never => {
  throw new HttpError(404, `${what} not found`)
}

/** Zod-validates anything coming in; a failure becomes 400 with per-field messages. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input)
  if (!result.success) throw new HttpError(400, 'validation', fieldErrors(result.error))
  return result.data
}

/** Turns the DB's unique-name error (names are unique ignoring case) into a field error. */
export async function uniqueName<T>(write: Promise<T>): Promise<T> {
  try {
    return await write
  } catch (err) {
    const text = `${err}${err instanceof Error ? err.cause : ''}`
    if (text.includes('UNIQUE constraint failed')) throw new HttpError(400, 'validation', { name: 'Already exists' })
    throw err
  }
}

export async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    throw new HttpError(400, 'validation', { form: 'Body must be JSON' })
  }
}
