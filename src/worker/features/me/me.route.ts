// GET /api/me: the signed-in person (email from the verified Access token, lib/auth.ts).
import { Hono } from 'hono'
import type { Me } from '../../../shared/schemas/me.ts'

type MeEnv = Env & {
  /** Optional greeting names, e.g. "you@example.com=Shihab, wife@example.com=Name". */
  DISPLAY_NAMES?: string
}

/** Name for the greeting: from DISPLAY_NAMES, else the email's first word ("shihab.r@…" → "Shihab"). */
export function displayName(email: string, names = ''): string {
  for (const pair of names.split(',')) {
    const [e, name] = pair.split('=').map((s) => s.trim())
    if (e && name && e.toLowerCase() === email) return name
  }
  const word = email.split('@')[0].match(/[a-z]+/i)?.[0] ?? 'there'
  return word[0].toUpperCase() + word.slice(1).toLowerCase()
}

export const meRoute = new Hono<{ Bindings: MeEnv; Variables: { email: string } }>().get('/', (c) => {
  const email = c.get('email')
  return c.json({ name: displayName(email, c.env.DISPLAY_NAMES), email } satisfies Me)
})
