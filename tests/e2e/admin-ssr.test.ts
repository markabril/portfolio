import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fetch, setup } from '@nuxt/test-utils/e2e'
import { hashPassword } from '../../server/lib/password'

/*
 * The REAL server-rendered response for /admin, from a real production build,
 * with nothing mocked. Every page test in tests/pages replaces `navigateTo` with
 * a spy and asserts the spy was called, which cannot see the failure this guards
 * against: during SSR the Nuxt instance context is gone after the first await,
 * so a bare `navigateTo('/admin/login')` THROWS ("[nuxt] instance unavailable"),
 * setup rejects, and Nitro answers 500 instead of redirecting. The owner's
 * normal way in (a bookmark, a return after the 7-day expiry, after signing out)
 * landed on a 500. The unit tests all passed.
 *
 * This builds the app (about a minute), so it is the slowest test in the suite.
 */
const PASSWORD = 'an-e2e-password-that-is-long-enough'
const SECRET = 'e2e-session-secret'
const dataDir = mkdtempSync(join(tmpdir(), 'portfolio-e2e-'))
const hash = await hashPassword(PASSWORD)

await setup({
  rootDir: process.cwd(),
  server: true,
  browser: false,
  setupTimeout: 600_000,
  env: {
    NUXT_ADMIN_PASSWORD_HASH: hash,
    NUXT_ADMIN_SESSION_SECRET: SECRET,
    DATA_DIR: dataDir,
    NUXT_TRUST_PROXY: '',
  },
})

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

const getAdmin = (cookie?: string) =>
  fetch('/admin', { redirect: 'manual', headers: cookie ? { cookie } : {} })

async function signIn(): Promise<string> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  })
  expect(res.status).toBe(200)
  const setCookie = res.headers.get('set-cookie') ?? ''
  const pair = setCookie.split(';')[0]!
  expect(pair).toMatch(/^portfolio_admin=.+/)
  return pair
}

describe('GET /admin, server-rendered, nothing mocked', { timeout: 120_000 }, () => {
  it('redirects to the sign-in page when there is no cookie (not a 500)', async () => {
    const res = await getAdmin()
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(new URL(res.headers.get('location') ?? '', 'http://x').pathname).toBe('/admin/login')
  })

  it('redirects to the sign-in page for a forged cookie', async () => {
    const forged = `portfolio_admin=${'a'.repeat(36)}.${'b'.repeat(64)}`
    const res = await getAdmin(forged)
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(new URL(res.headers.get('location') ?? '', 'http://x').pathname).toBe('/admin/login')
  })

  it('serves the editor (200) for a valid session, and redirects again once it is revoked', async () => {
    const cookie = await signIn()
    const ok = await getAdmin(cookie)
    expect(ok.status).toBe(200)
    expect(await ok.text()).toContain('Content')

    const out = await fetch('/api/admin/logout', { method: 'POST', headers: { cookie } })
    expect(out.status).toBe(200)

    const revoked = await getAdmin(cookie)
    expect(revoked.status).toBeGreaterThanOrEqual(300)
    expect(revoked.status).toBeLessThan(400)
    expect(new URL(revoked.headers.get('location') ?? '', 'http://x').pathname).toBe('/admin/login')
  })

  it('serves the sign-in page itself (200)', async () => {
    const res = await getAdmin().then(() => fetch('/admin/login', { redirect: 'manual' }))
    expect(res.status).toBe(200)
  })
})
