import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac, scryptSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Datastore from '@seald-io/nedb'
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  getAdminConfig,
  hashPassword,
  issueSession,
  readSession,
  revokeSession,
  verifyPassword,
} from '~~/server/utils/admin-auth'
import { createStores, getStores, setStoresForTests } from '~~/server/utils/content-store'

const SECRET = 'test-secret-value'

const memoryStores = () => ({ content: new Datastore(), revisions: new Datastore(), sessions: new Datastore() })

beforeEach(() => setStoresForTests(memoryStores()))
afterEach(() => vi.unstubAllEnvs())

describe('constants', () => {
  it('uses the agreed cookie name and a 7 day lifetime', () => {
    expect(SESSION_COOKIE).toBe('portfolio_admin')
    expect(SESSION_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000)
  })
})

// scrypt at N=2^17 costs a few hundred ms per call, so these get a longer budget.
describe('password hashing', { timeout: 30_000 }, () => {
  it('verifies the correct password', async () => {
    const stored = await hashPassword('correct horse battery staple')
    expect(await verifyPassword('correct horse battery staple', stored)).toBe(true)
  })

  it('rejects the wrong password', async () => {
    const stored = await hashPassword('correct horse battery staple')
    expect(await verifyPassword('wrong password', stored)).toBe(false)
  })

  it('salts each hash, so the same password hashes differently', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'))
  })

  it('never stores the plain password', async () => {
    expect(await hashPassword('hunter2')).not.toContain('hunter2')
  })

  it('writes the cost parameters into the stored string', async () => {
    // Pins the work factor: lowering N (or r, p) must be a deliberate, visible change.
    expect(await hashPassword('shape')).toMatch(/^scrypt\$N=131072,r=8,p=1\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
  })

  it('reads the cost from the stored string rather than assuming it', async () => {
    // Built by hand at a different N: only a verifier that parses the
    // parameters can get this right.
    const salt = 'aabbccddeeff00112233445566778899'
    const hash = scryptSync('parameter test', salt, 64, { N: 1024, r: 8, p: 1 }).toString('hex')
    const stored = `scrypt$N=1024,r=8,p=1$${salt}$${hash}`
    expect(await verifyPassword('parameter test', stored)).toBe(true)
    expect(await verifyPassword('parameter tesT', stored)).toBe(false)
    // The same bytes under the wrong claimed cost must not verify.
    expect(await verifyPassword('parameter test', `scrypt$N=2048,r=8,p=1$${salt}$${hash}`)).toBe(false)
  })

  it('still verifies a legacy hash with no parameters (Node defaults)', async () => {
    const salt = '00112233445566778899aabbccddeeff'
    const legacy = `scrypt$${salt}$${scryptSync('legacy password', salt, 64).toString('hex')}`
    expect(await verifyPassword('legacy password', legacy)).toBe(true)
    expect(await verifyPassword('not the password', legacy)).toBe(false)
  })

  it('accepts an uppercased hash (hex is case-insensitive)', async () => {
    const [scheme, params, salt, hash] = (await hashPassword('Upper Case Test')).split('$') as [
      string,
      string,
      string,
      string,
    ]
    const shouted = [scheme, params, salt.toUpperCase(), hash.toUpperCase()].join('$')
    expect(await verifyPassword('Upper Case Test', shouted)).toBe(true)
  })

  it('does not block the event loop while hashing', async () => {
    // scryptSync would hold the loop for the whole hash; a timer must still fire.
    let ticks = 0
    const timer = setInterval(() => ticks++, 10)
    await hashPassword('keep the loop free')
    clearInterval(timer)
    expect(ticks).toBeGreaterThan(5)
  })

  it('rejects a malformed stored hash instead of throwing', async () => {
    expect(await verifyPassword('anything', 'not-a-real-hash')).toBe(false)
  })

  const salt = 'aabbccddeeff00112233445566778899'
  const hash = 'ab'.repeat(64)
  it.each([
    ['empty string', ''],
    ['wrong scheme', `bcrypt$N=131072,r=8,p=1$${salt}$${hash}`],
    ['missing hash', `scrypt$N=131072,r=8,p=1$${salt}`],
    ['legacy form, missing hash', 'scrypt$aabbcc'],
    ['empty parts', 'scrypt$$'],
    ['empty parts, new form', 'scrypt$N=131072,r=8,p=1$$'],
    ['non-hex hash', `scrypt$N=131072,r=8,p=1$${salt}$${'z'.repeat(128)}`],
    ['valid hash with trailing junk', `scrypt$N=131072,r=8,p=1$${salt}$${hash}zz`],
    ['odd-length hash', `scrypt$N=131072,r=8,p=1$${salt}$${hash}a`],
    ['hash too short', `scrypt$N=131072,r=8,p=1$${salt}$aabb`],
    ['non-hex salt', `scrypt$N=131072,r=8,p=1$not-hex-salt-at-all$${hash}`],
    ['extra segments', `scrypt$N=131072,r=8,p=1$${salt}$${hash}$extra`],
    ['params not key=value', `scrypt$131072$${salt}$${hash}`],
    ['params missing p', `scrypt$N=131072,r=8$${salt}$${hash}`],
    ['params out of order', `scrypt$r=8,N=131072,p=1$${salt}$${hash}`],
    ['N not a number', `scrypt$N=abc,r=8,p=1$${salt}$${hash}`],
    ['N not a power of two', `scrypt$N=100000,r=8,p=1$${salt}$${hash}`],
    ['N of one', `scrypt$N=1,r=8,p=1$${salt}$${hash}`],
    ['r of zero', `scrypt$N=1024,r=0,p=1$${salt}$${hash}`],
    ['p of zero', `scrypt$N=1024,r=8,p=0$${salt}$${hash}`],
    ['N past the memory ceiling', `scrypt$N=1073741824,r=8,p=1$${salt}$${hash}`],
    ['negative N', `scrypt$N=-1024,r=8,p=1$${salt}$${hash}`],
  ])('returns false, never throws, for a stored hash that is %s', async (_label, stored) => {
    await expect(verifyPassword('anything', stored)).resolves.toBe(false)
  })
})

describe('admin config', () => {
  it('returns both values when both are set', () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', 'scrypt$a$b')
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', 's3cret')
    expect(getAdminConfig()).toEqual({ passwordHash: 'scrypt$a$b', sessionSecret: 's3cret' })
  })

  it('fails closed when the password hash is missing', () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', 's3cret')
    expect(getAdminConfig()).toBeNull()
  })

  it('fails closed when the session secret is missing', () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', 'scrypt$a$b')
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', '')
    expect(getAdminConfig()).toBeNull()
  })

  it('fails closed when both are missing', () => {
    vi.stubEnv('NUXT_ADMIN_PASSWORD_HASH', '')
    vi.stubEnv('NUXT_ADMIN_SESSION_SECRET', '')
    expect(getAdminConfig()).toBeNull()
  })
})

describe('sessions', () => {
  it('issues a token that reads back', async () => {
    const { token, expiresAt } = await issueSession(SECRET)
    expect(expiresAt).toBeGreaterThan(Date.now())
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + SESSION_TTL_MS)
    expect(await readSession(token, SECRET)).not.toBeNull()
  })

  it('does not put the secret in the token', async () => {
    const { token } = await issueSession(SECRET)
    expect(token).not.toContain(SECRET)
  })

  it('refuses a token whose signature was tampered with', async () => {
    const { token } = await issueSession(SECRET)
    const id = token.split('.')[0]
    expect(await readSession(`${id}.deadbeef`, SECRET)).toBeNull()
  })

  it('refuses a signature of the right length with one character changed', async () => {
    const { token } = await issueSession(SECRET)
    const [id, signature] = token.split('.')
    const flipped = (signature![0] === '0' ? '1' : '0') + signature!.slice(1)
    expect(await readSession(`${id}.${flipped}`, SECRET)).toBeNull()
  })

  it.each([
    ['empty string', ''],
    ['no separator', 'abc'],
    ['empty signature', 'abc.'],
    ['empty id', '.abc'],
    ['non-hex signature', 'abc.zzzz'],
    ['extra segments', 'a.b.c'],
  ])('refuses a malformed token (%s) without throwing', async (_label, token) => {
    await expect(readSession(token, SECRET)).resolves.toBeNull()
  })

  it('refuses a signature made of 64 non-hex characters', async () => {
    const { token } = await issueSession(SECRET)
    const id = token.split('.')[0]
    expect(await readSession(`${id}.${'z'.repeat(64)}`, SECRET)).toBeNull()
  })

  // Buffer.from(x, 'hex') is lenient: it ignores case and silently stops at the
  // first bad pair. These two decode to the exact bytes of the real signature,
  // so only the strict signature pattern keeps them out.
  it('refuses the right signature in uppercase', async () => {
    const { token } = await issueSession(SECRET)
    const [id, signature] = token.split('.')
    expect(await readSession(`${id}.${signature!.toUpperCase()}`, SECRET)).toBeNull()
  })

  it('refuses the right signature with junk after it', async () => {
    const { token } = await issueSession(SECRET)
    expect(await readSession(`${token}zz`, SECRET)).toBeNull()
  })

  it('refuses a valid token when the secret is empty', async () => {
    const { token } = await issueSession(SECRET)
    expect(await readSession(token, '')).toBeNull()
  })

  it('refuses a token forged with an empty key when the secret is empty', async () => {
    // The assertion above passes even without the guard, because a token signed
    // with SECRET does not match an empty key. This one is signed WITH the empty
    // key over a real session row, so only the guard stands between it and a login.
    const id = 'forged-session-id'
    await getStores().sessions.insertAsync({ _id: id, expiresAt: Date.now() + 60_000, createdAt: Date.now() })
    const forged = `${id}.${createHmac('sha256', '').update(id).digest('hex')}`
    expect(await readSession(forged, '')).toBeNull()
  })

  it('refuses extra segments appended to a valid token', async () => {
    const { token } = await issueSession(SECRET)
    expect(await readSession(`${token}.more`, SECRET)).toBeNull()
  })

  it('refuses a token signed with a different secret', async () => {
    const { token } = await issueSession(SECRET)
    expect(await readSession(token, 'another-secret')).toBeNull()
  })

  it('refuses a missing token', async () => {
    expect(await readSession(undefined, SECRET)).toBeNull()
  })

  it('refuses a revoked token', async () => {
    const { token } = await issueSession(SECRET)
    await revokeSession(token, SECRET)
    expect(await readSession(token, SECRET)).toBeNull()
  })

  it('revoking a missing or bogus token removes nothing', async () => {
    // Guards against an unauthenticated "log everyone out": a bogus revoke must
    // not touch any live session, so count them rather than just awaiting.
    await issueSession(SECRET)
    await issueSession(SECRET)
    const count = () => getStores().sessions.countAsync({})
    expect(await count()).toBe(2)

    await expect(revokeSession(undefined, SECRET)).resolves.toBeUndefined()
    expect(await count()).toBe(2)
    await expect(revokeSession('garbage', SECRET)).resolves.toBeUndefined()
    expect(await count()).toBe(2)
    await expect(revokeSession('', SECRET)).resolves.toBeUndefined()
    expect(await count()).toBe(2)
  })

  it('revoking one session leaves the others alive', async () => {
    const first = await issueSession(SECRET)
    const second = await issueSession(SECRET)
    await revokeSession(first.token, SECRET)
    expect(await readSession(first.token, SECRET)).toBeNull()
    expect(await readSession(second.token, SECRET)).not.toBeNull()
  })

  it('revoking with the wrong secret leaves the session alive', async () => {
    const { token } = await issueSession(SECRET)
    await revokeSession(token, 'another-secret')
    expect(await getStores().sessions.countAsync({})).toBe(1)
    expect(await readSession(token, SECRET)).not.toBeNull()
  })

  it('refuses an expired session and removes it', async () => {
    const { token } = await issueSession(SECRET)
    const id = token.split('.')[0]
    await getStores().sessions.updateAsync({ _id: id }, { $set: { expiresAt: Date.now() - 1000 } }, {})
    expect(await readSession(token, SECRET)).toBeNull()
    expect(await getStores().sessions.countAsync({})).toBe(0)
  })

  it('refuses to issue a session with an empty secret', async () => {
    await expect(issueSession('')).rejects.toThrow()
    expect(await getStores().sessions.countAsync({})).toBe(0)
  })
})

describe('sessions when the data directory cannot load', () => {
  // A corrupt sessions.db makes NeDB queue every later call forever. The
  // session functions must go through storesReady() so the login path rejects
  // instead of hanging.
  const HUNG = Symbol('hung')
  const settle = (stores: ReturnType<typeof createStores>) =>
    Promise.allSettled(Object.values(stores).map((db) => db.autoloadPromise))
  const removeDir = (dir: string) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })

  let dir: string
  let prior: string | undefined
  let opened: ReturnType<typeof createStores>

  const promptly = (work: Promise<unknown>) =>
    Promise.race([
      work.then(
        () => 'resolved' as const,
        (error: Error) => error,
      ),
      new Promise<typeof HUNG>((resolve) => setTimeout(() => resolve(HUNG), 2000)),
    ])

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'admin-auth-corrupt-'))
    prior = process.env.DATA_DIR
    writeFileSync(join(dir, 'sessions.db'), ['this is not', 'json at all', '{{{'].join('\n'))
    process.env.DATA_DIR = dir
    opened = createStores()
  })

  afterEach(async () => {
    if (prior === undefined) delete process.env.DATA_DIR
    else process.env.DATA_DIR = prior
    await settle(opened)
    removeDir(dir)
  })

  it('issueSession rejects promptly instead of hanging', async () => {
    setStoresForTests({ ...memoryStores(), sessions: opened.sessions })
    const outcome = await promptly(issueSession(SECRET))
    expect(outcome).not.toBe(HUNG)
    expect(outcome).not.toBe('resolved')
    expect((outcome as Error).message).toContain(dir)
  }, 10_000)

  it('readSession rejects promptly instead of hanging', async () => {
    // A correctly signed token, so the call really reaches the datastore.
    setStoresForTests(memoryStores())
    const { token } = await issueSession(SECRET)
    setStoresForTests({ ...memoryStores(), sessions: opened.sessions })

    const outcome = await promptly(readSession(token, SECRET))
    expect(outcome).not.toBe(HUNG)
    expect(outcome).not.toBe('resolved')
    expect((outcome as Error).message).toContain(dir)
  }, 10_000)

  it('revokeSession rejects promptly instead of hanging', async () => {
    setStoresForTests(memoryStores())
    const { token } = await issueSession(SECRET)
    setStoresForTests({ ...memoryStores(), sessions: opened.sessions })

    const outcome = await promptly(revokeSession(token, SECRET))
    expect(outcome).not.toBe(HUNG)
    expect(outcome).not.toBe('resolved')
    expect((outcome as Error).message).toContain(dir)
  }, 10_000)
})
