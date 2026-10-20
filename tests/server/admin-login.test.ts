// @vitest-environment nuxt
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Datastore from '@seald-io/nedb'
import { createEvent, type H3Event } from 'h3'
import { hashPassword } from '~~/server/utils/admin-auth'
import {
  LOCKOUT_MS,
  MAX_FAILURES,
  isLockedOut,
  recordFailure,
  resetRateLimit,
  trackedKeyCount,
} from '~~/server/utils/admin-rate-limit'
import { getStores, setStoresForTests } from '~~/server/utils/content-store'
import { SHARED_KEY, clientKey } from '~~/server/lib/client-ip'
import { resetLockoutLogSampling } from '~~/server/lib/lockout-log'
import loginHandler from '~~/server/api/admin/login.post'
import logoutHandler from '~~/server/api/admin/logout.post'

/*
 * Counts calls to the real verifyPassword so the tests can prove the lockout
 * gates it: each call holds ~128MiB and ~450ms of a libuv thread.
 */
const verifyCalls = vi.hoisted(() => ({ count: 0 }))
vi.mock('~~/server/lib/password', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/lib/password')>()
  return {
    ...actual,
    verifyPassword: (password: string, stored: string) => {
      verifyCalls.count++
      return actual.verifyPassword(password, stored)
    },
  }
})

const PASSWORD = 'a-long-enough-password'
const SECRET = 'test-session-secret'
let HASH = ''

/*
 * A REAL h3 event over real node:http objects, not a hand-rolled stub: that way
 * getCookie/setCookie/readBody/deleteCookie run the installed h3's own code
 * (including the Set-Cookie serialisation), and the cookie flags asserted below
 * are the ones h3 actually emits. Only the socket address is faked.
 */
function makeEvent(
  body: unknown,
  opts: {
    ip?: string
    forwardedFor?: string
    cookie?: string
    raw?: string
    onBodyRead?: () => void
    headers?: Record<string, string>
  } = {},
): H3Event {
  const socket = new Socket()
  Object.defineProperty(socket, 'remoteAddress', { value: opts.ip ?? '203.0.113.7' })
  const req = new IncomingMessage(socket)
  req.method = 'POST'
  req.headers['content-type'] = 'application/json'
  if (opts.forwardedFor !== undefined) req.headers['x-forwarded-for'] = opts.forwardedFor
  if (opts.cookie) req.headers.cookie = opts.cookie
  Object.assign(req.headers, opts.headers)
  const raw = opts.raw ?? JSON.stringify(body)
  // h3's readBody takes the raw body from req.body; a getter lets a test see
  // whether the route read (and so buffered) the body at all.
  Object.defineProperty(req, 'body', {
    get() {
      opts.onBodyRead?.()
      return raw
    },
  })
  return createEvent(req, new ServerResponse(req))
}

const setCookies = (event: H3Event): string[] => {
  const value = event.node.res.getHeader('set-cookie')
  return value === undefined ? [] : ([] as string[]).concat(value as string | string[])
}

const lock = (key: string) => {
  // Seed a lockout directly: these tests are about which bucket a request
  // lands in, not how failures accumulate (covered elsewhere).
  for (let i = 0; i < MAX_FAILURES; i++) recordFailure(key)
}

beforeAll(async () => {
  HASH = await hashPassword(PASSWORD)
}, 30_000)

beforeEach(() => {
  resetRateLimit()
  resetLockoutLogSampling()
  verifyCalls.count = 0
  setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: new Datastore() })
  vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', HASH)
  vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', SECRET)
  vi.stubEnv('NUXT_TRUST_PROXY', '')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterAll(() => resetRateLimit())

// Real scrypt at N=2^17 per attempt, so a longer budget throughout.
describe('POST /api/admin/login', { timeout: 60_000 }, () => {
  it('accepts the correct password and sets a hardened cookie', async () => {
    const event = makeEvent({ password: PASSWORD })
    expect(await loginHandler(event)).toEqual({ ok: true })

    const cookies = setCookies(event)
    expect(cookies).toHaveLength(1)
    const cookie = cookies[0]!
    expect(cookie).toContain('portfolio_admin=')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain(`Max-Age=${7 * 24 * 60 * 60}`)
  })

  it('stores a session row for the token it issues', async () => {
    await loginHandler(makeEvent({ password: PASSWORD }))
    expect(await getStores().sessions.countAsync({})).toBe(1)
  })

  it('rejects the wrong password without setting a cookie', async () => {
    const event = makeEvent({ password: 'nope' })
    await expect(loginHandler(event)).rejects.toMatchObject({ statusCode: 401 })
    expect(setCookies(event)).toEqual([])
  })

  it('answers a wrong password and a missing one identically', async () => {
    const shape = async (body: unknown, raw?: string) => {
      const error = (await loginHandler(makeEvent(body, { raw })).catch((e: unknown) => e)) as {
        statusCode: number
        statusMessage: string
        message: string
        data?: unknown
      }
      return {
        statusCode: error.statusCode,
        statusMessage: error.statusMessage,
        message: error.message,
        data: error.data,
      }
    }
    const wrong = await shape({ password: 'nope' })
    expect(wrong.statusCode).toBe(401)
    expect(await shape({})).toEqual(wrong)
    expect(await shape({ password: 123 })).toEqual(wrong)
    expect(await shape({ password: '' })).toEqual(wrong)
    expect(await shape(null, 'this is { not json')).toEqual(wrong)
  })

  it('never returns the password hash, the session secret or the attempted password', async () => {
    const error = await loginHandler(makeEvent({ password: 'attempted-secret-guess' })).catch((e: unknown) => e)
    const serialised = JSON.stringify(error) + String((error as Error).message)
    expect(serialised).not.toContain('scrypt$')
    expect(serialised).not.toContain(HASH)
    expect(serialised).not.toContain(SECRET)
    expect(serialised).not.toContain('attempted-secret-guess')
  })

  it('returns only { ok: true } on success: no token, hash or secret in the body', async () => {
    const result = await loginHandler(makeEvent({ password: PASSWORD }))
    expect(JSON.stringify(result)).toBe('{"ok":true}')
  })

  it('logs a failure with the IP and a timestamp, never the attempted password', async () => {
    await loginHandler(makeEvent({ password: 'attempted-secret-guess' }, { ip: '198.51.100.9' })).catch(() => {})
    const lines = vi.mocked(console.warn).mock.calls.map((call) => call.join(' '))
    const failure = lines.find((line) => line.includes('failed login'))
    expect(failure).toBeDefined()
    expect(failure).toContain('198.51.100.9')
    expect(failure).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
    for (const call of [...vi.mocked(console.warn).mock.calls, ...vi.mocked(console.error).mock.calls]) {
      expect(call.join(' ')).not.toContain('attempted-secret-guess')
    }
  })

  it('refuses every login when the admin password is not configured', async () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    await expect(loginHandler(makeEvent({ password: PASSWORD }))).rejects.toMatchObject({ statusCode: 503 })
    expect(verifyCalls.count).toBe(0)
  })

  it('refuses every login when the session secret is not configured', async () => {
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', '')
    await expect(loginHandler(makeEvent({ password: PASSWORD }))).rejects.toMatchObject({ statusCode: 503 })
  })

  it('names only the missing variable in the log, never a value', async () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    await loginHandler(makeEvent({ password: PASSWORD })).catch(() => {})
    const logged = vi.mocked(console.error).mock.calls.map((c) => c.join(' ')).join('\n')
    expect(logged).toContain('NUXT_ADMIN_PASSWORD_HASH')
    expect(logged).not.toContain(SECRET)
  })

  it('rejects a body with no password without running scrypt', async () => {
    await expect(loginHandler(makeEvent({}))).rejects.toMatchObject({ statusCode: 401 })
    expect(verifyCalls.count).toBe(0)
  })

  it('counts a body with no password as a failure', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await loginHandler(makeEvent({})).catch(() => {})
    await expect(loginHandler(makeEvent({ password: PASSWORD }))).rejects.toMatchObject({ statusCode: 429 })
  })

  it('clears the failure count after a successful login', async () => {
    await loginHandler(makeEvent({ password: 'nope' })).catch(() => {})
    await loginHandler(makeEvent({ password: PASSWORD }))
    expect(isLockedOut('203.0.113.7')).toBe(false)
    expect(trackedKeyCount()).toBe(0)
  })
})

describe('login lockout', { timeout: 60_000 }, () => {
  it('locks out after repeated failures, even with the right password', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) {
      await loginHandler(makeEvent({ password: 'nope' })).catch(() => {})
    }
    const event = makeEvent({ password: PASSWORD })
    await expect(loginHandler(event)).rejects.toMatchObject({ statusCode: 429 })
    expect(setCookies(event)).toEqual([])
  })

  it('does not run scrypt for an address that is locked out', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) {
      await loginHandler(makeEvent({ password: 'nope' })).catch(() => {})
    }
    expect(verifyCalls.count).toBe(MAX_FAILURES)

    for (let i = 0; i < 5; i++) {
      await expect(loginHandler(makeEvent({ password: PASSWORD }))).rejects.toMatchObject({ statusCode: 429 })
    }
    expect(verifyCalls.count).toBe(MAX_FAILURES)
  })

  it('does not record further failures against a locked-out key: it unlocks on the original schedule', async () => {
    // Asserts limiter STATE, not log lines. If a locked-out attempt were
    // recorded, a hammering attacker would push the unlock time out for ever
    // (and feed the limiter's eviction path).
    vi.useFakeTimers({ toFake: ['Date'] })
    const t0 = new Date('2026-10-11T12:00:00Z').getTime()
    vi.setSystemTime(t0)
    lock('203.0.113.7') // ten failures, all at t0

    vi.setSystemTime(t0 + 60_000)
    // More than MAX_FAILURES locked attempts, so that had they been recorded
    // they alone would keep the key locked past the original window.
    for (let i = 0; i < MAX_FAILURES + 5; i++) {
      await expect(loginHandler(makeEvent({ password: 'nope' }))).rejects.toMatchObject({ statusCode: 429 })
    }
    expect(verifyCalls.count).toBe(0)
    expect(isLockedOut('203.0.113.7')).toBe(true)

    // Just inside the original window: still locked.
    vi.setSystemTime(t0 + LOCKOUT_MS - 1)
    expect(isLockedOut('203.0.113.7')).toBe(true)

    // Just past it: unlocked on schedule, and the correct password gets in.
    vi.setSystemTime(t0 + LOCKOUT_MS + 1)
    expect(isLockedOut('203.0.113.7')).toBe(false)
    expect(await loginHandler(makeEvent({ password: PASSWORD }))).toEqual({ ok: true })
  })

  it('never logs a locked-out attempt as a failed login', async () => {
    lock('203.0.113.7')
    for (let i = 0; i < 3; i++) await loginHandler(makeEvent({ password: 'nope' })).catch(() => {})
    const lines = vi.mocked(console.warn).mock.calls.map((c) => c.join(' '))
    expect(lines.filter((l) => l.includes('failed login'))).toHaveLength(0)
  })

  it('logs a lockout once per key per window, not once per attempt', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const t0 = new Date('2026-10-11T12:00:00Z').getTime()
    vi.setSystemTime(t0)
    lock('203.0.113.7')
    lock('198.51.100.1')
    const lockoutLines = () =>
      vi.mocked(console.warn).mock.calls.map((c) => c.join(' ')).filter((l) => l.includes('locked-out'))

    for (let i = 0; i < 25; i++) await loginHandler(makeEvent({ password: 'nope' })).catch(() => {})
    expect(lockoutLines()).toHaveLength(1)
    expect(lockoutLines()[0]).toContain('203.0.113.7')

    // A different key is a different event and logs for itself, once.
    for (let i = 0; i < 25; i++) {
      await loginHandler(makeEvent({ password: 'nope' }, { ip: '198.51.100.1' })).catch(() => {})
    }
    expect(lockoutLines()).toHaveLength(2)
    expect(lockoutLines()[1]).toContain('198.51.100.1')

    // A new window logs again (re-seed the lock, as the old one has expired).
    vi.setSystemTime(t0 + LOCKOUT_MS + 1)
    lock('203.0.113.7')
    for (let i = 0; i < 5; i++) await loginHandler(makeEvent({ password: 'nope' })).catch(() => {})
    expect(lockoutLines()).toHaveLength(3)
  })

  it('checks the lockout before reading the body, so a locked-out client is not buffered', async () => {
    lock('203.0.113.7')
    let reads = 0
    const event = makeEvent({ password: PASSWORD }, { onBodyRead: () => reads++ })
    await expect(loginHandler(event)).rejects.toMatchObject({ statusCode: 429 })
    expect(reads).toBe(0)
    expect(verifyCalls.count).toBe(0)
  })

  it('does read the body for an address that is not locked out', async () => {
    let reads = 0
    await loginHandler(makeEvent({ password: PASSWORD }, { onBodyRead: () => reads++ }))
    expect(reads).toBeGreaterThan(0)
  })

  describe('request size', () => {
    const MAX = 8 * 1024

    it('refuses a declared body over the limit with a 413, before it is buffered or hashed', async () => {
      let reads = 0
      const event = makeEvent(
        { password: PASSWORD },
        { onBodyRead: () => reads++, headers: { 'content-length': String(MAX + 1) } },
      )
      await expect(loginHandler(event)).rejects.toMatchObject({ statusCode: 413 })
      expect(reads).toBe(0)
      expect(verifyCalls.count).toBe(0)
      expect(setCookies(event)).toEqual([])
    })

    it('refuses a body of unknown length (chunked), which cannot be bounded', async () => {
      let reads = 0
      const event = makeEvent(
        { password: PASSWORD },
        { onBodyRead: () => reads++, headers: { 'transfer-encoding': 'chunked' } },
      )
      await expect(loginHandler(event)).rejects.toMatchObject({ statusCode: 413 })
      expect(reads).toBe(0)
    })

    it('accepts a declared body exactly at the limit', async () => {
      const event = makeEvent({ password: PASSWORD }, { headers: { 'content-length': String(MAX) } })
      expect(await loginHandler(event)).toEqual({ ok: true })
    })

    it('does not count an oversized request as a failed login', async () => {
      for (let i = 0; i < MAX_FAILURES * 2; i++) {
        await loginHandler(
          makeEvent({ password: 'x' }, { headers: { 'content-length': String(MAX + 1) } }),
        ).catch(() => {})
      }
      expect(isLockedOut('203.0.113.7')).toBe(false)
    })
  })

  it('answers 503, not 500, when the right password meets a session store that cannot be written', async () => {
    const broken = new Datastore()
    broken.insertAsync = () => Promise.reject(new Error('disk gone'))
    setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: broken })
    const event = makeEvent({ password: PASSWORD })
    const error = await loginHandler(event).catch((e: unknown) => e)
    expect(error).toMatchObject({ statusCode: 503, statusMessage: 'Service Unavailable' })
    expect(JSON.stringify(error)).not.toContain('disk gone')
    expect(setCookies(event)).toEqual([])
  })

  it('treats a password over 1KB as missing: scrypt never receives it', async () => {
    const huge = 'x'.repeat(1025)
    const event = makeEvent({ password: huge })
    const error = (await loginHandler(event).catch((e: unknown) => e)) as { statusCode: number; message: string }
    expect(error.statusCode).toBe(401)
    expect(verifyCalls.count).toBe(0)
    // Indistinguishable from a wrong password.
    const wrong = (await loginHandler(makeEvent({ password: 'nope' })).catch((e: unknown) => e)) as typeof error
    expect(error.message).toBe(wrong.message)
    expect(setCookies(event)).toEqual([])
    // ... and it still counts as an attempt (one wrong password above plus these).
    resetRateLimit()
    for (let i = 0; i < MAX_FAILURES; i++) await loginHandler(makeEvent({ password: huge })).catch(() => {})
    await expect(loginHandler(makeEvent({ password: PASSWORD }))).rejects.toMatchObject({ statusCode: 429 })
  })

  it('still passes a password of exactly 1KB to scrypt', async () => {
    await expect(loginHandler(makeEvent({ password: 'x'.repeat(1024) }))).rejects.toMatchObject({ statusCode: 401 })
    expect(verifyCalls.count).toBe(1)
  })

  it('holds the limit under a concurrent burst: only MAX_FAILURES attempts reach scrypt', async () => {
    const burst = await Promise.allSettled(
      Array.from({ length: 30 }, () => loginHandler(makeEvent({ password: 'nope' }))),
    )
    expect(verifyCalls.count).toBe(MAX_FAILURES)
    const codes = burst.map((r) => (r.status === 'rejected' ? (r.reason as { statusCode: number }).statusCode : 200))
    expect(codes.filter((c) => c === 401)).toHaveLength(MAX_FAILURES)
    expect(codes.filter((c) => c === 429)).toHaveLength(30 - MAX_FAILURES)
  })

  it('does not let a concurrent burst slip a correct password past the limit', async () => {
    const burst = await Promise.allSettled([
      ...Array.from({ length: MAX_FAILURES }, () => loginHandler(makeEvent({ password: 'nope' }))),
      loginHandler(makeEvent({ password: PASSWORD })),
    ])
    const last = burst[burst.length - 1]!
    expect(last.status).toBe('rejected')
    expect((last as PromiseRejectedResult).reason).toMatchObject({ statusCode: 429 })
  })

  it('keeps other addresses unaffected by one address being locked out', async () => {
    lock('198.51.100.1')
    expect(await loginHandler(makeEvent({ password: PASSWORD }, { ip: '198.51.100.2' }))).toEqual({ ok: true })
  })
})

describe('login lockout: the IP key', { timeout: 60_000 }, () => {
  it('is not defeated by rotating X-Forwarded-For (the proxy is not trusted by default)', async () => {
    lock(clientKey({ remoteAddress: '203.0.113.7', trustProxy: false }))
    for (const spoof of ['1.1.1.1', '2.2.2.2', '9.9.9.9, 8.8.8.8', 'garbage', '']) {
      await expect(
        loginHandler(makeEvent({ password: PASSWORD }, { ip: '203.0.113.7', forwardedFor: spoof })),
      ).rejects.toMatchObject({ statusCode: 429 })
    }
    expect(verifyCalls.count).toBe(0)
  })

  it('does not create a new bucket per spoofed header value', async () => {
    for (let i = 0; i < 20; i++) {
      await loginHandler(makeEvent({}, { ip: '203.0.113.7', forwardedFor: `10.1.1.${i}` })).catch(() => {})
    }
    expect(trackedKeyCount()).toBe(1)
  })

  it('shares one bucket between an IPv4 address and its ::ffff: mapped form', async () => {
    lock('1.2.3.4')
    await expect(loginHandler(makeEvent({ password: PASSWORD }, { ip: '::ffff:1.2.3.4' }))).rejects.toMatchObject({
      statusCode: 429,
    })
  })

  it('shares one bucket across a whole IPv6 /64', async () => {
    lock(clientKey({ remoteAddress: '2001:db8:aaaa:bbbb::1', trustProxy: false }))
    await expect(
      loginHandler(makeEvent({ password: PASSWORD }, { ip: '2001:db8:aaaa:bbbb:dead:beef:1234:5678' })),
    ).rejects.toMatchObject({ statusCode: 429 })
    // A different /64 is unaffected.
    expect(await loginHandler(makeEvent({ password: PASSWORD }, { ip: '2001:db8:aaaa:cccc::1' }))).toEqual({
      ok: true,
    })
  })

  it('puts a socket address that is not an IP into the shared bucket', async () => {
    lock(SHARED_KEY)
    await expect(loginHandler(makeEvent({ password: PASSWORD }, { ip: 'not-an-ip' }))).rejects.toMatchObject({
      statusCode: 429,
    })
    expect(trackedKeyCount()).toBe(1)
  })

  describe('with NUXT_TRUST_PROXY=true', () => {
    beforeEach(() => vi.stubEnv('NUXT_TRUST_PROXY', 'true'))

    it('keys on the rightmost hop, so client-prepended entries do not rotate the bucket', async () => {
      lock('203.0.113.7')
      for (const prefix of ['1.1.1.1', '2.2.2.2', 'garbage', '3.3.3.3, 4.4.4.4']) {
        await expect(
          loginHandler(makeEvent({ password: PASSWORD }, { ip: '10.0.0.1', forwardedFor: `${prefix}, 203.0.113.7` })),
        ).rejects.toMatchObject({ statusCode: 429 })
      }
      expect(verifyCalls.count).toBe(0)
    })

    it('puts an unparseable rightmost hop in the shared bucket', async () => {
      lock(SHARED_KEY)
      await expect(
        loginHandler(makeEvent({ password: PASSWORD }, { ip: '10.0.0.1', forwardedFor: '1.2.3.4, <script>' })),
      ).rejects.toMatchObject({ statusCode: 429 })
    })

    it('ignores the header when the socket peer is public (the port is reachable directly)', async () => {
      lock('203.0.113.7')
      for (const spoof of ['1.1.1.1', '2.2.2.2', '3.3.3.3, 4.4.4.4']) {
        await expect(
          loginHandler(makeEvent({ password: PASSWORD }, { ip: '203.0.113.7', forwardedFor: spoof })),
        ).rejects.toMatchObject({ statusCode: 429 })
      }
      expect(verifyCalls.count).toBe(0)
    })

    it('does not mint a bucket per spoofed header from a public peer', async () => {
      for (let i = 0; i < 20; i++) {
        await loginHandler(makeEvent({}, { ip: '203.0.113.7', forwardedFor: `10.1.1.${i}` })).catch(() => {})
      }
      expect(trackedKeyCount()).toBe(1)
    })

    it('uses the forwarded hop when the socket peer is loopback', async () => {
      lock('203.0.113.7')
      await expect(
        loginHandler(makeEvent({ password: PASSWORD }, { ip: '127.0.0.1', forwardedFor: '6.6.6.6, 203.0.113.7' })),
      ).rejects.toMatchObject({ statusCode: 429 })
    })

    it('only trusts the header when the value is exactly "true"', async () => {
      vi.stubEnv('NUXT_TRUST_PROXY', 'yes')
      lock('10.0.0.1')
      await expect(
        loginHandler(makeEvent({ password: PASSWORD }, { ip: '10.0.0.1', forwardedFor: '203.0.113.7' })),
      ).rejects.toMatchObject({ statusCode: 429 })
    })
  })
})

describe('POST /api/admin/logout', { timeout: 60_000 }, () => {
  const login = async () => {
    const event = makeEvent({ password: PASSWORD })
    await loginHandler(event)
    return setCookies(event)[0]!.split(';')[0]! // "portfolio_admin=<token>"
  }

  it('revokes the session and clears the cookie', async () => {
    const pair = await login()
    expect(await getStores().sessions.countAsync({})).toBe(1)

    const event = makeEvent({}, { cookie: pair })
    expect(await logoutHandler(event)).toEqual({ ok: true })

    expect(await getStores().sessions.countAsync({})).toBe(0)
    const cleared = setCookies(event).join('\n')
    expect(cleared).toContain('portfolio_admin=;')
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/)
  })

  it('still succeeds and clears the cookie with no session at all', async () => {
    const event = makeEvent({})
    expect(await logoutHandler(event)).toEqual({ ok: true })
    expect(setCookies(event).join('\n')).toContain('portfolio_admin=;')
  })

  it('clears the cookie even when revoking the session fails', async () => {
    const pair = await login()
    // A datastore whose every operation rejects: a broken data dir.
    const broken = new Datastore()
    broken.findOneAsync = () => Promise.reject(new Error('disk gone'))
    broken.removeAsync = () => Promise.reject(new Error('disk gone'))
    setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: broken })

    const event = makeEvent({}, { cookie: pair })
    expect(await logoutHandler(event)).toEqual({ ok: true })
    expect(setCookies(event).join('\n')).toContain('portfolio_admin=;')
  })

  it('clears the cookie when the admin is not configured', async () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    const event = makeEvent({}, { cookie: 'portfolio_admin=whatever' })
    expect(await logoutHandler(event)).toEqual({ ok: true })
    expect(setCookies(event).join('\n')).toContain('portfolio_admin=;')
  })
})
