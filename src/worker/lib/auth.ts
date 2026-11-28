// Second lock behind Cloudflare Access (decisions/0005-auth.md): every /api request must carry a valid
// Access token for this app, from an allow-listed email. Fails closed: missing config means no access.
import { createMiddleware } from 'hono/factory'
import { verifyWithJwks } from 'hono/jwt'

/** Worker settings (wrangler secrets in production, .dev.vars locally). */
export type AuthEnv = {
  ACCESS_TEAM_DOMAIN?: string // https://<team>.cloudflareaccess.com
  ACCESS_AUD?: string // the Access application's AUD tag
  ALLOWED_EMAILS?: string // comma-separated
  /** Local dev only (.dev.vars, never deployed): skip the check and act as a fake local user. */
  DEV_AUTH_BYPASS?: string
}

export const DEV_EMAIL = 'you@shompod.local'

const unauthorized = { error: 'unauthorized' }

export const accessAuth = createMiddleware<{ Bindings: Env & AuthEnv; Variables: { email: string } }>(async (c, next) => {
  if (c.env.DEV_AUTH_BYPASS === '1') {
    c.set('email', DEV_EMAIL)
    return next()
  }

  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: aud, ALLOWED_EMAILS: allowed } = c.env
  if (!team || !aud || !allowed) {
    console.error('auth: ACCESS_TEAM_DOMAIN, ACCESS_AUD and ALLOWED_EMAILS must be set')
    return c.json(unauthorized, 401)
  }

  const token = c.req.header('Cf-Access-Jwt-Assertion')
  if (!token) return c.json(unauthorized, 401)

  let email: unknown
  try {
    const payload = await verifyWithJwks(
      token,
      { jwks_uri: `${team}/cdn-cgi/access/certs`, allowedAlgorithms: ['RS256'], verification: { iss: team, aud } },
      // Access rotates keys rarely; let Cloudflare cache the key set for an hour.
      { cf: { cacheEverything: true, cacheTtl: 3600 } } as RequestInit,
    )
    email = payload.email
  } catch {
    return c.json(unauthorized, 401)
  }

  const list = allowed.split(',').map((e) => e.trim().toLowerCase())
  if (typeof email !== 'string' || !list.includes(email.toLowerCase())) return c.json(unauthorized, 401)

  c.set('email', email.toLowerCase())
  return next()
})
