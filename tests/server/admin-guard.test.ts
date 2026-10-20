// @vitest-environment nuxt
import { IncomingMessage, ServerResponse, createServer, type Server } from 'node:http'
import { Socket } from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Datastore from '@seald-io/nedb'
import { createApp, createEvent, createRouter, toNodeListener, type H3Event } from 'h3'
import guard from '~~/server/middleware/admin-guard'
import { issueSession, revokeSession, SESSION_TTL_MS } from '~~/server/utils/admin-auth'
import { getStores, saveContent, setStoresForTests } from '~~/server/utils/content-store'
import loginHandler from '~~/server/api/admin/login.post'
import logoutHandler from '~~/server/api/admin/logout.post'
import contentGet from '~~/server/api/admin/content.get'
import contentPut from '~~/server/api/admin/content.put'
import publicContentGet from '~~/server/api/content.get'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const SECRET = 'test-session-secret'
const HASH = 'scrypt$aa$bb'

/*
 * A REAL h3 event over real node:http objects (same approach as
 * admin-login.test.ts), so getCookie, setHeader and the response headers run
 * h3's own code and nothing about the guard's cookie or header handling is mocked.
 */
function makeEvent(path: string, opts: { cookie?: string; method?: string } = {}): H3Event {
  const req = new IncomingMessage(new Socket())
  req.method = opts.method ?? 'GET'
  req.url = path
  if (opts.cookie) req.headers.cookie = opts.cookie
  return createEvent(req, new ServerResponse(req))
}

type Opts = { cookie?: string; method?: string }
const header = (event: H3Event, name: string) => event.node.res.getHeader(name)
const run = (path: string, opts?: Opts) => guard(makeEvent(path, opts))
const refusal = async (path: string, opts?: Opts) =>
  (await run(path, opts).then(
    () => null,
    (e: unknown) => e,
  )) as { statusCode: number; statusMessage: string; message: string; data?: unknown } | null

beforeEach(() => {
  setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: new Datastore() })
  vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', HASH)
  vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', SECRET)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('admin guard: refusing', () => {
  it('rejects an admin API request with no session cookie', async () => {
    await expect(run('/api/admin/content')).rejects.toMatchObject({ statusCode: 401 })
  })

  it('rejects every method on the admin API when there is no session', async () => {
    for (const method of ['GET', 'PUT', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
      await expect(run('/api/admin/content', { method })).rejects.toMatchObject({ statusCode: 401 })
    }
  })

  it('rejects an admin path that has no route behind it, so nothing under the prefix is open', async () => {
    await expect(run('/api/admin/anything-at-all')).rejects.toMatchObject({ statusCode: 401 })
    await expect(run('/api/admin')).rejects.toMatchObject({ statusCode: 401 })
  })

  it('rejects a forged cookie', async () => {
    await expect(run('/api/admin/content', { cookie: 'portfolio_admin=made-up.0000' })).rejects.toMatchObject({
      statusCode: 401,
    })
  })

  it('rejects the shapes a forger would try', async () => {
    const { token } = await issueSession(SECRET)
    const [id, signature] = token.split('.') as [string, string]
    const forgeries = [
      'portfolio_admin=',
      'portfolio_admin=garbage',
      `portfolio_admin=${id}`, // a real id, no signature
      `portfolio_admin=${id}.${'0'.repeat(64)}`, // a real id, wrong signature
      `portfolio_admin=${id}.${signature.toUpperCase()}`, // right signature, wrong case
      `portfolio_admin=${token}.extra`, // extra segment
      `portfolio_admin=.${signature}`, // a signature with no id
      `other_cookie=${token}`, // the right token under the wrong name
    ]
    for (const cookie of forgeries) {
      await expect(run('/api/admin/content', { cookie })).rejects.toMatchObject({ statusCode: 401 })
    }
  })

  it('rejects a token signed with a different secret', async () => {
    const { token } = await issueSession('some-other-secret')
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).rejects.toMatchObject({
      statusCode: 401,
    })
  })

  it('rejects a correctly signed token whose session was never stored', async () => {
    const { token } = await issueSession(SECRET)
    await getStores().sessions.removeAsync({}, { multi: true })
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).rejects.toMatchObject({
      statusCode: 401,
    })
  })

  it('rejects a revoked session', async () => {
    const { token } = await issueSession(SECRET)
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).resolves.toBeUndefined()
    await revokeSession(token, SECRET)
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).rejects.toMatchObject({
      statusCode: 401,
    })
  })

  it('rejects an expired session', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-11T12:00:00Z'))
    const { token } = await issueSession(SECRET)
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).resolves.toBeUndefined()

    vi.setSystemTime(Date.now() + SESSION_TTL_MS + 1)
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).rejects.toMatchObject({
      statusCode: 401,
    })
  })

  it('refuses admin requests, even with a valid-looking session, when the admin is not configured', async () => {
    const { token } = await issueSession(SECRET)
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', '')
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).rejects.toMatchObject({
      statusCode: 503,
    })
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', SECRET)
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    await expect(run('/api/admin/content')).rejects.toMatchObject({ statusCode: 503 })
  })
})

describe('admin guard: leaks nothing', () => {
  it('gives every kind of bad credential the identical refusal: status, body AND headers', async () => {
    // Every way a request can be unauthenticated, one token per reason.
    const revoked = (await issueSession(SECRET)).token
    await revokeSession(revoked, SECRET)
    const wrongSecret = (await issueSession('some-other-secret')).token
    const neverStored = (await issueSession(SECRET)).token
    await getStores().sessions.removeAsync({ _id: neverStored.split('.')[0]! }, {})
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() - SESSION_TTL_MS - 60_000)
    const expired = (await issueSession(SECRET)).token // already past its expiry
    vi.useRealTimers()

    const causes: Record<string, string | undefined> = {
      'no cookie': undefined,
      'empty cookie': 'portfolio_admin=',
      forged: 'portfolio_admin=made-up.0000',
      'right shape, wrong signature': `portfolio_admin=${neverStored.split('.')[0]}.${'0'.repeat(64)}`,
      revoked: `portfolio_admin=${revoked}`,
      'wrong secret': `portfolio_admin=${wrongSecret}`,
      'never stored': `portfolio_admin=${neverStored}`,
      expired: `portfolio_admin=${expired}`,
    }

    const observe = async (cookie: string | undefined) => {
      const event = makeEvent('/api/admin/content', { cookie })
      const e = (await guard(event).then(
        () => null,
        (err: unknown) => err,
      )) as { statusCode: number; statusMessage: string; message: string; data?: unknown } | null
      return {
        status: e?.statusCode,
        statusMessage: e?.statusMessage,
        message: e?.message,
        data: e?.data,
        headers: event.node.res.getHeaders(),
      }
    }

    const baseline = await observe(causes['no cookie'])
    expect(baseline.status).toBe(401)
    expect(baseline.headers['cache-control']).toBe('no-store')
    for (const [cause, cookie] of Object.entries(causes)) {
      expect(await observe(cookie), cause).toEqual(baseline)
    }
  })

  it('puts no hash, secret, content or reason in the refusal', async () => {
    await saveContent(validPortfolio)
    for (const cookie of [undefined, 'portfolio_admin=made-up.0000']) {
      const error = await refusal('/api/admin/content', { cookie })
      const serialised = JSON.stringify(error) + String(error?.message) + String(error?.statusMessage)
      expect(serialised).not.toContain('scrypt$')
      expect(serialised).not.toContain(HASH)
      expect(serialised).not.toContain(SECRET)
      expect(serialised).not.toContain(validPortfolio.profile.name)
      expect(error?.data).toBeUndefined()
      expect(error?.statusMessage).toBe('Unauthorized')
    }
  })
})

describe('admin guard: allowing', () => {
  it('allows a request carrying a valid session', async () => {
    const { token } = await issueSession(SECRET)
    await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}` })).resolves.toBeUndefined()
  })

  it('allows a valid session on every method', async () => {
    const { token } = await issueSession(SECRET)
    for (const method of ['GET', 'PUT', 'POST', 'DELETE']) {
      await expect(run('/api/admin/content', { cookie: `portfolio_admin=${token}`, method })).resolves.toBeUndefined()
    }
  })

  it('does not guard the login and logout routes, so the owner can log in', async () => {
    await expect(run('/api/admin/login', { method: 'POST' })).resolves.toBeUndefined()
    await expect(run('/api/admin/logout', { method: 'POST' })).resolves.toBeUndefined()
    await expect(run('/api/admin/login/', { method: 'POST' })).resolves.toBeUndefined()
    await expect(run('/api/admin/login?next=/admin', { method: 'POST' })).resolves.toBeUndefined()
  })

  it('does not guard the login route even when the admin is not configured (the route itself answers 503)', async () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    await expect(run('/api/admin/login', { method: 'POST' })).resolves.toBeUndefined()
  })

  it('does not guard the public site or the public content API', async () => {
    await expect(run('/api/content')).resolves.toBeUndefined()
    await expect(run('/api/contact', { method: 'POST' })).resolves.toBeUndefined()
    await expect(run('/')).resolves.toBeUndefined()
    await expect(run('/admin')).resolves.toBeUndefined() // the page; its data comes from the guarded API
    await expect(run('/projects/some-project')).resolves.toBeUndefined()
  })
})

describe('admin guard: path tricks do not slip past it', () => {
  const sneaky = [
    '/api/admin/content/',
    '/api/admin/content?x=1',
    '/api/admin/content#frag',
    '/api/ADMIN/content',
    '/API/admin/content',
    '/api//admin/content',
    '//api/admin/content',
    '/api/admin//content',
    '/api/./admin/content',
    '/api/admin/./content',
    '/api/foo/../admin/content',
    '/api/%61dmin/content',
    '/api/admin/%63ontent',
    '/api/admin%2fcontent',
    '/api\\admin\\content',
    'http://example.com/api/admin/content',
    'http://example.com/api/admin/content?x=1',
    '/api/admin/login/../content',
    '/api/admin/logout/../content',
    '/api/admin/loginx',
    '/api/admin/login/extra',
    '/api/admin/login-anything/../../admin/content',
    // Double-encoded. h3 has decoded event.path once before middleware runs and
    // the router never decodes again, so these must never be treated as the
    // exempt routes just because a SECOND decode here would make them so.
    '/api/admin/%256cogin',
    '/api/admin/%256cogout',
    '/api/%2561dmin/content',
    '/api/admin/%2563ontent',
    '/api/admin/log%69n', // a single-encoded exempt route is not exempt either: the exemption needs the plain spelling
  ]
  for (const path of sneaky) {
    it(`still refuses ${path}`, async () => {
      await expect(run(path)).rejects.toMatchObject({ statusCode: 401 })
    })
  }

  it('refuses a path that cannot be decoded rather than letting it through', async () => {
    await expect(run('/api/admin/%E0%A4%A')).rejects.toMatchObject({ statusCode: 401 })
  })
})

describe('admin guard: a broken data directory', () => {
  const brokenSessions = () => {
    const broken = new Datastore()
    broken.findOneAsync = () => Promise.reject(new Error('disk gone: /srv/secret/path/sessions.db'))
    setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: broken })
  }

  it('answers a deliberate 503, not a 500 and not an unhandled error', async () => {
    const { token } = await issueSession(SECRET)
    brokenSessions()
    const error = await refusal('/api/admin/content', { cookie: `portfolio_admin=${token}` })
    expect(error).toMatchObject({ statusCode: 503, statusMessage: 'Service Unavailable' })
  })

  it('logs the cause on the server but returns none of it', async () => {
    const { token } = await issueSession(SECRET)
    brokenSessions()
    const error = await refusal('/api/admin/content', { cookie: `portfolio_admin=${token}` })
    const serialised = JSON.stringify(error) + String(error?.message)
    expect(serialised).not.toContain('disk gone')
    expect(serialised).not.toContain('/srv/secret')
    expect(error?.data).toBeUndefined()
    const logged = vi.mocked(console.error).mock.calls.map((c) => c.join(' ')).join('\n')
    expect(logged).toContain('disk gone')
    expect(logged).not.toContain(SECRET)
  })

  it('is indistinguishable from "not configured" to the caller', async () => {
    const { token } = await issueSession(SECRET)
    brokenSessions()
    const broken = await refusal('/api/admin/content', { cookie: `portfolio_admin=${token}` })
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', '')
    const unconfigured = await refusal('/api/admin/content', { cookie: `portfolio_admin=${token}` })
    expect(unconfigured?.statusCode).toBe(503)
    expect({ s: broken?.statusCode, m: broken?.statusMessage }).toEqual({
      s: unconfigured?.statusCode,
      m: unconfigured?.statusMessage,
    })
  })

  it('fails closed: a VALIDLY SIGNED token against a broken store is refused, never admitted', async () => {
    // Only a correctly signed token reaches the store, so this is the one input
    // that exercises the catch. (A forged token or no cookie is turned away
    // before the store is touched and cannot tell a closed catch from an open one.)
    const { token } = await issueSession(SECRET)
    brokenSessions()
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const outcome = await run('/api/admin/content', { cookie: `portfolio_admin=${token}`, method }).then(
        () => 'ADMITTED',
        (e: { statusCode: number }) => e.statusCode,
      )
      expect(outcome).toBe(503)
    }
  })

  it('still turns away a forged token or no cookie with 401 while the store is broken', async () => {
    brokenSessions()
    await expect(run('/api/admin/content', { cookie: 'portfolio_admin=made-up.0000' })).rejects.toMatchObject({
      statusCode: 401,
    })
    await expect(run('/api/admin/content')).rejects.toMatchObject({ statusCode: 401 })
  })

  it('still leaves login and logout reachable', async () => {
    brokenSessions()
    await expect(run('/api/admin/login', { method: 'POST' })).resolves.toBeUndefined()
    await expect(run('/api/admin/logout', { method: 'POST' })).resolves.toBeUndefined()
  })
})

describe('admin guard: caching', () => {
  it('marks a refusal no-store', async () => {
    const event = makeEvent('/api/admin/content')
    await guard(event).catch(() => {})
    expect(header(event, 'cache-control')).toBe('no-store')
  })

  it('marks an admitted request no-store', async () => {
    const { token } = await issueSession(SECRET)
    const event = makeEvent('/api/admin/content', { cookie: `portfolio_admin=${token}` })
    await guard(event)
    expect(header(event, 'cache-control')).toBe('no-store')
  })

  it('marks login and logout no-store too (the login response carries a session cookie)', async () => {
    for (const path of ['/api/admin/login', '/api/admin/logout']) {
      const event = makeEvent(path, { method: 'POST' })
      await guard(event)
      expect(header(event, 'cache-control')).toBe('no-store')
    }
  })

  it('marks a 503 no-store', async () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    const event = makeEvent('/api/admin/content')
    await guard(event).catch(() => {})
    expect(header(event, 'cache-control')).toBe('no-store')
  })

  it('does not touch the cache headers of the public site', async () => {
    const event = makeEvent('/api/content')
    await guard(event)
    expect(header(event, 'cache-control')).toBeUndefined()
  })
})

/*
 * The same guard, mounted ahead of the real route handlers in a real h3 app and
 * called over HTTP. This is the wire-level proof: the handlers are never
 * reached without a session.
 */
describe('admin guard: over HTTP, in front of the real handlers', () => {
  let server: Server
  let base = ''
  const getContentSpy = vi.fn()

  beforeAll(async () => {
    const app = createApp()
    app.use(guard)
    const router = createRouter()
    router.get('/api/content', publicContentGet)
    router.get('/api/admin/content', async (event) => {
      getContentSpy()
      return await contentGet(event)
    })
    router.put('/api/admin/content', contentPut)
    router.post('/api/admin/login', loginHandler)
    router.post('/api/admin/logout', logoutHandler)
    app.use(router)
    server = createServer(toNodeListener(app))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  beforeEach(async () => {
    getContentSpy.mockClear()
    await saveContent(validPortfolio)
  })

  it('returns 401 with no content and never runs the handler when there is no cookie', async () => {
    const res = await fetch(`${base}/api/admin/content`)
    expect(res.status).toBe(401)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const text = await res.text()
    expect(text).not.toContain(validPortfolio.profile.name)
    expect(text).not.toContain('scrypt$')
    expect(getContentSpy).not.toHaveBeenCalled()
  })

  it('returns 401 for a forged cookie and runs no handler', async () => {
    const res = await fetch(`${base}/api/admin/content`, { headers: { cookie: 'portfolio_admin=made-up.0000' } })
    expect(res.status).toBe(401)
    expect(await res.text()).not.toContain(validPortfolio.profile.name)
    expect(getContentSpy).not.toHaveBeenCalled()
  })

  it('refuses a PUT with no session and writes nothing', async () => {
    const res = await fetch(`${base}/api/admin/content`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ section: 'profile', value: { ...validPortfolio.profile, name: 'Defaced' } }),
    })
    expect(res.status).toBe(401)
    expect(((await fetch(`${base}/api/content`).then((r) => r.json())) as typeof validPortfolio).profile.name).toBe(
      validPortfolio.profile.name,
    )
  })

  it('serves the content, no-store, to a valid session', async () => {
    const { token } = await issueSession(SECRET)
    const res = await fetch(`${base}/api/admin/content`, { headers: { cookie: `portfolio_admin=${token}` } })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(((await res.json()) as typeof validPortfolio).profile.name).toBe(validPortfolio.profile.name)
    expect(getContentSpy).toHaveBeenCalledOnce()
  })

  it('accepts an authenticated PUT, saves it, and shows it on the public site', async () => {
    const { token } = await issueSession(SECRET)
    const profile = { ...validPortfolio.profile, name: 'Edited Over HTTP' }
    const res = await fetch(`${base}/api/admin/content`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: `portfolio_admin=${token}` },
      body: JSON.stringify({ section: 'profile', value: profile }),
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(((await res.json()) as typeof validPortfolio).profile.name).toBe('Edited Over HTTP')
    expect(((await fetch(`${base}/api/content`).then((r) => r.json())) as typeof validPortfolio).profile.name).toBe(
      'Edited Over HTTP',
    )
  })

  it('answers an invalid authenticated PUT with 422 and field-level errors, saving nothing', async () => {
    const { token } = await issueSession(SECRET)
    const res = await fetch(`${base}/api/admin/content`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: `portfolio_admin=${token}` },
      body: JSON.stringify({ section: 'profile', value: { ...validPortfolio.profile, name: '' } }),
    })
    expect(res.status).toBe(422)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = (await res.json()) as { data: { issues: { path: string }[] } }
    expect(body.data.issues.map((i) => i.path)).toEqual(['profile.name'])
    expect(((await fetch(`${base}/api/content`).then((r) => r.json())) as typeof validPortfolio).profile.name).toBe(
      validPortfolio.profile.name,
    )
  })

  it('lets a logout through with no session at all', async () => {
    const res = await fetch(`${base}/api/admin/logout`, { method: 'POST' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('lets a login attempt reach the login handler without a session (it answers its own 401)', async () => {
    const res = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
    expect(res.status).toBe(401)
    // The login handler's refusal, not the guard's: proof the request got past the guard.
    expect(JSON.stringify(await res.json())).toContain('Invalid credentials')
  })

  it('leaves the public content API open', async () => {
    const res = await fetch(`${base}/api/content`)
    expect(res.status).toBe(200)
    expect(((await res.json()) as typeof validPortfolio).profile.name).toBe(validPortfolio.profile.name)
  })

  it('answers 503, not a stack trace, when the data directory is broken', async () => {
    const { token } = await issueSession(SECRET)
    const broken = new Datastore()
    broken.findOneAsync = () => Promise.reject(new Error('disk gone'))
    setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: broken })
    const res = await fetch(`${base}/api/admin/content`, { headers: { cookie: `portfolio_admin=${token}` } })
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const text = await res.text()
    expect(text).not.toContain('disk gone')
    expect(text).not.toMatch(/\bat .*\(.*:\d+:\d+\)/)
  })
})
