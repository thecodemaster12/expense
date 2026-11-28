// GET /api/me: the signed-in person for the profile menu and greeting.
import { Hono } from 'hono'
import type { Me } from '../../../shared/schemas/me.ts'

// shortcut: fixed placeholder; Phase 3 reads the email from the verified Cloudflare Access token.
const placeholder: Me = { name: 'Shihab', email: 'you@shompod.local' }

export const meRoute = new Hono<{ Bindings: Env }>().get('/', (c) => c.json(placeholder))
