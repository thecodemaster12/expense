// The real Access check (no DEV_AUTH_BYPASS): tokens signed with a throwaway RS256 key, and the
// team's certs endpoint answered by a stubbed fetch.
import { env } from 'cloudflare:workers'
import { sign } from 'hono/jwt'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import app from '../index.ts'

const TEAM = 'https://shompod-test.cloudflareaccess.com'
const AUD = 'test-aud-tag'
const prod = { ...env, DEV_AUTH_BYPASS: undefined, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ALLOWED_EMAILS: 'me@example.com, Wife@Example.com' }

let privateJwk: JsonWebKey & { kid: string; alg: string }
let otherPrivateJwk: JsonWebKey & { kid: string; alg: string }
let publicJwk: JsonWebKey

async function keyPair(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  return {
    priv: { ...((await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey), kid, alg: 'RS256' },
    pub: { ...((await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey), kid, alg: 'RS256' },
  }
}

beforeAll(async () => {
  const main = await keyPair('k1')
  privateJwk = main.priv
  publicJwk = main.pub
  otherPrivateJwk = (await keyPair('k1')).priv // same kid, wrong key: a forged token
})

afterEach(() => vi.restoreAllMocks())

function stubCerts() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    expect(String(input instanceof Request ? input.url : input)).toBe(`${TEAM}/cdn-cgi/access/certs`)
    return Response.json({ keys: [publicJwk] })
  })
}

const now = () => Math.floor(Date.now() / 1000)
const token = (claims: Record<string, unknown> = {}, key = privateJwk) =>
  sign({ email: 'me@example.com', aud: [AUD], iss: TEAM, iat: now(), nbf: now() - 5, exp: now() + 600, ...claims }, key, 'RS256')

const me = (headers: Record<string, string> = {}, e: object = prod) => app.request('/api/me', { headers }, e)

describe('Access check', () => {
  it('lets a valid token from an allowed email through, and /me shows that email', async () => {
    stubCerts()
    const res = await me({ 'Cf-Access-Jwt-Assertion': await token() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'Me', email: 'me@example.com' })
  })

  it('matches allowed emails ignoring case', async () => {
    stubCerts()
    expect((await me({ 'Cf-Access-Jwt-Assertion': await token({ email: 'WIFE@example.com' }) })).status).toBe(200)
  })

  it.each([
    ['no token', async () => ({})],
    ['a token for another email', async () => ({ 'Cf-Access-Jwt-Assertion': await token({ email: 'stranger@example.com' }) })],
    ['a token for another app', async () => ({ 'Cf-Access-Jwt-Assertion': await token({ aud: ['other-app'] }) })],
    ['a token from another team', async () => ({ 'Cf-Access-Jwt-Assertion': await token({ iss: 'https://evil.cloudflareaccess.com' }) })],
    ['an expired token', async () => ({ 'Cf-Access-Jwt-Assertion': await token({ exp: now() - 60 }) })],
    ['a token signed with another key', async () => ({ 'Cf-Access-Jwt-Assertion': await token({}, otherPrivateJwk) })],
    ['garbage', async () => ({ 'Cf-Access-Jwt-Assertion': 'not.a.jwt' })],
  ])('rejects %s with 401', async (_, headers) => {
    stubCerts()
    const res = await me(await headers())
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })

  it('fails closed when the Access settings are missing', async () => {
    stubCerts()
    const res = await me({ 'Cf-Access-Jwt-Assertion': await token() }, { ...prod, ACCESS_AUD: undefined })
    expect(res.status).toBe(401)
  })

  it('protects every data route, but /health stays open', async () => {
    for (const path of ['/api/accounts', '/api/categories', '/api/transactions?month=2026-11', '/api/summary?month=2026-11']) {
      expect((await app.request(path, {}, prod)).status).toBe(401)
    }
    expect((await app.request('/api/health', {}, prod)).status).toBe(200)
  })

  it('sends security headers and no-store on API responses', async () => {
    const res = await app.request('/api/health', {}, prod)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
