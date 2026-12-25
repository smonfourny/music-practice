// Google sign-in (OAuth 2.0 authorization code flow with PKCE, through oauth4webapi) and cookie sessions stored in D1.
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import * as oauth from 'oauth4webapi'
import { defaultCategories } from '../shared/domain'

export type User = { id: string; email: string; name: string; settings: string }
export type AppEnv = {
  Bindings: { DB: D1Database; AI?: Ai; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string }
  Variables: { user: User }
}
type Ctx = Context<AppEnv>

const SESSION = '__Host-session'
const FLOW = '__Host-oauth'
const DAY = 86_400_000
const SESSION_DAYS = 30
const DAILY_WRITES = 3000
const cookie = { path: '/', httpOnly: true, secure: true, sameSite: 'Lax' } as const

export async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')

export async function createSession(db: D1Database, userId: string) {
  const token = randomToken()
  const now = Date.now()
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, now + SESSION_DAYS * DAY),
  ])
  return token
}
const sendSession = (c: Ctx, token: string) => setCookie(c, SESSION, token, { ...cookie, maxAge: SESSION_DAYS * 86_400 })

export async function currentUser(c: Ctx): Promise<User | null> {
  const token = getCookie(c, SESSION)
  if (!token) return null
  const hash = await sha256(token), now = Date.now()
  const row = await c.env.DB.prepare(
    'SELECT u.id, u.email, u.name, u.settings, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
  ).bind(hash, now).first<User & { expires_at: number }>()
  if (!row) return null
  if (row.expires_at < now + (SESSION_DAYS / 2) * DAY) {
    await c.env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(now + SESSION_DAYS * DAY, hash).run()
    sendSession(c, token)
  }
  const { expires_at: _, ...user } = row
  return user
}

/** Rejects writes that another site triggered. SameSite cookies already stop most of them. */
export const sameOrigin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.header('origin') !== new URL(c.req.url).origin)
    return c.json({ error: 'Cross-site request refused' }, 403)
  await next()
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await currentUser(c)
  if (!user) return c.json({ error: 'Sign in first' }, 401)
  c.set('user', user)
  if (c.req.method !== 'GET') {
    // Keeps one account from using up the free D1 write quota that everyone shares.
    const row = await c.env.DB.prepare(
      'INSERT INTO usage (user_id, day, writes) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET writes = writes + 1 RETURNING writes',
    ).bind(user.id, new Date().toISOString().slice(0, 10)).first<{ writes: number }>()
    if (row && row.writes > DAILY_WRITES) return c.json({ error: 'Daily change limit reached. Try again tomorrow.' }, 429)
  }
  await next()
}

const GOOGLE: oauth.AuthorizationServer = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
}
function google(c: Ctx) {
  const { GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: secret } = c.env
  return client_id && secret ? { client: { client_id }, secret, redirectUri: new URL('/api/auth/google/callback', c.req.url).toString() } : null
}

type Claims = { sub: string; email?: string; name?: string }

export const auth = new Hono<AppEnv>()
  .get('/google', async c => {
    const app = google(c)
    if (!app) return c.redirect('/?auth=unconfigured')
    const state = oauth.generateRandomState(), nonce = oauth.generateRandomNonce(), verifier = oauth.generateRandomCodeVerifier()
    const url = new URL(GOOGLE.authorization_endpoint!)
    url.search = new URLSearchParams({
      response_type: 'code', client_id: app.client.client_id, redirect_uri: app.redirectUri, scope: 'openid email profile', state, nonce,
      code_challenge: await oauth.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256', prompt: 'select_account',
    }).toString()
    setCookie(c, FLOW, [state, nonce, verifier].join('.'), { ...cookie, maxAge: 600 })
    return c.redirect(url.toString())
  })
  .get('/google/callback', async c => {
    const app = google(c)
    if (!app) return c.redirect('/?auth=unconfigured')
    const [state, nonce, verifier] = (getCookie(c, FLOW) ?? '').split('.')
    deleteCookie(c, FLOW, cookie)
    if (c.req.query('error')) return c.redirect('/?auth=cancelled')
    if (!state || !nonce || !verifier) return c.redirect('/?auth=failed')
    let claims: Claims
    try {
      const params = oauth.validateAuthResponse(GOOGLE, app.client, new URL(c.req.url), state)
      const response = await oauth.authorizationCodeGrantRequest(GOOGLE, app.client, oauth.ClientSecretPost(app.secret), params, app.redirectUri, verifier)
      // Checks the token's issuer, audience, expiry and nonce. It comes straight from Google over TLS, so OpenID Connect
      // lets TLS stand in for a signature check.
      const result = await oauth.processAuthorizationCodeResponse(GOOGLE, app.client, response, { expectedNonce: nonce, requireIdToken: true })
      const { sub, email, name } = oauth.getValidatedIdTokenClaims(result)!
      claims = { sub, email: typeof email === 'string' ? email : undefined, name: typeof name === 'string' ? name : undefined }
    } catch (e) {
      const { name, code, error } = e as { name?: string; code?: string; error?: string }
      console.error('Google sign-in failed:', name, code, error)
      return c.redirect('/?auth=failed')
    }
    sendSession(c, await createSession(c.env.DB, await upsertUser(c.env.DB, claims)))
    return c.redirect('/')
  })
  .post('/logout', sameOrigin, async c => {
    const token = getCookie(c, SESSION)
    if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
    deleteCookie(c, SESSION, cookie)
    return c.json({ ok: true })
  })

/** `sub` is Google's permanent id for the person. An email address can change hands, so it never identifies anyone. */
export async function upsertUser(db: D1Database, claims: Claims) {
  const email = claims.email ?? '', name = claims.name ?? claims.email ?? 'Guitarist'
  const row = await db.prepare(
    'INSERT INTO users (id, google_sub, email, name, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name RETURNING id',
  ).bind(crypto.randomUUID(), claims.sub, email, name, Date.now()).first<{ id: string }>()
  const userId = row!.id
  if (!(await db.prepare('SELECT 1 FROM categories WHERE user_id = ? LIMIT 1').bind(userId).first()))
    await db.batch(defaultCategories.map(k =>
      db.prepare('INSERT OR IGNORE INTO categories (user_id, id, name, color, subcategories, position) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(userId, k.id, k.name, k.color, JSON.stringify(k.subcategories), k.position)))
  return userId
}
