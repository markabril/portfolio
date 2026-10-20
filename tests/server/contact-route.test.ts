// @vitest-environment nuxt
// tests/server/contact-route.test.ts
//
// Mocking approach — deviates from the brief's `vi.stubGlobal` technique:
//
// The brief's original test stubs `readValidatedBody`, `useRuntimeConfig`
// and `createError` with `vi.stubGlobal`. That does not work here, for the
// same reason Task 6 hit: Nitro rewrites these bare identifiers into static
// imports at build time (the same way Nuxt rewrites `useNuxtApp()`), so
// they are never actual globals for `vi.stubGlobal` to intercept. Proof:
// importing the route unmodified in this environment throws
// `ReferenceError: defineEventHandler is not defined` — the auto-import
// transform simply never runs when `@nuxt/test-utils`'s `nuxt` environment
// loads a `server/api/*` module directly.
//
// Fix, following the seam pattern from `app/composables/useReducedMotion.ts`:
//   1. `server/api/contact.post.ts` now imports `defineEventHandler`,
//      `readValidatedBody` and `createError` explicitly from `h3` (a real,
//      always-resolvable npm package — and the exact package Nitro's own
//      auto-import preset points these identifiers at, so production
//      behaviour is unchanged). That makes `vi.mock('h3', ...)` a reliable
//      way to replace just `readValidatedBody` while keeping the real
//      `defineEventHandler`/`createError`.
//   2. `useRuntimeConfig(event)` is wrapped by a new, plainly-importable
//      `~~/server/utils/get-mail-config` module, mocked the same reliable
//      way `~~/server/utils/send-contact-email` already is below.
//
// Every assertion from the brief survives unchanged and still exercises
// real behaviour: `readValidatedBody`'s mock still runs the *real*
// `contactSchema.parse` (so a bad email genuinely fails Zod validation and
// throws a real 400), and the 502/never-leaks-the-key tests still drive
// the real route body against a rejecting `sendContactEmail` mock.
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import {
  CONTACT_MAX_SENDS,
  isLockedOut,
  recordFailure,
  resetContactRateLimit,
  resetRateLimit,
  MAX_FAILURES,
} from '~~/server/utils/admin-rate-limit'

const sendContactEmail = vi.fn()
vi.mock('~~/server/utils/send-contact-email', () => ({ sendContactEmail }))

const getMailConfig = vi.fn()
vi.mock('~~/server/utils/get-mail-config', () => ({ getMailConfig }))

// Mirrors h3's real `validateData`/`createValidationError`
// (node_modules/h3/dist/index.mjs): on a validator throw, h3 wraps it as
// `createError({ status: 400, statusMessage: 'Validation Error', message:
// validateError.message, data: validateError })` — so a ZodError's own
// `.message` (which for `contactSchema` includes its `.refine()` messages,
// e.g. 'rejected', 'submitted too quickly') lands directly on the thrown
// error's `message`. Building the mock this faithfully is what makes the
// I4 redaction test below prove something real: it fails against the old
// `server/api/contact.post.ts`, which let this error propagate unchanged.
let realCreateError!: typeof import('h3').createError
const readValidatedBody = vi.fn(async (event: { _body: unknown }, parse: (v: unknown) => unknown) => {
  try {
    return parse(event._body)
  } catch (error) {
    throw realCreateError({
      statusCode: 400,
      statusMessage: 'Validation Error',
      message: (error as Error).message,
      data: error,
    })
  }
})
vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>()
  realCreateError = actual.createError
  return { ...actual, readValidatedBody }
})

const { default: handler } = await import('~~/server/api/contact.post')

/*
 * A stand-in event: `_body` feeds the mocked readValidatedBody, and `node.req`
 * carries what the route now reads for itself (the socket address for the
 * rate-limit key, the headers for the body-size guard and X-Forwarded-For).
 */
function eventWith(
  body: unknown,
  opts: { ip?: string; headers?: Record<string, string> } = {},
) {
  return {
    _body: body,
    node: {
      req: {
        socket: { remoteAddress: opts.ip ?? '203.0.113.7' },
        headers: opts.headers ?? {},
      },
    },
  } as unknown as Parameters<typeof handler>[0]
}

const runtimeConfig = {
  resendApiKey: 're_test',
  contactFrom: 'Site <hi@site.com>',
  contactTo: 'me@site.com',
}

const valid = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  message: 'I would like to talk about a contract role at our company.',
  startedAt: Date.now() - 8000,
}

describe('POST /api/contact', () => {
  beforeEach(() => {
    resetContactRateLimit()
    resetRateLimit()
    readValidatedBody.mockClear()
    sendContactEmail.mockReset()
    sendContactEmail.mockResolvedValue(undefined)
    getMailConfig.mockReset()
    getMailConfig.mockReturnValue(runtimeConfig)
  })

  it('sends the mail and returns ok for a valid body', async () => {
    const result = await handler(eventWith(valid))
    expect(sendContactEmail).toHaveBeenCalledOnce()
    expect(result).toEqual({ ok: true })
  })

  it('rejects an invalid body with a 400', async () => {
    await expect(handler(eventWith({ ...valid, email: 'nope' }))).rejects.toMatchObject({
      statusCode: 400,
    })
    expect(sendContactEmail).not.toHaveBeenCalled()
  })

  it('returns a 502 and no provider detail when sending fails', async () => {
    sendContactEmail.mockRejectedValue(new Error('Resend rejected the message (status 422)'))
    await expect(handler(eventWith(valid))).rejects.toMatchObject({ statusCode: 502 })
  })

  it('never puts the api key in the error response', async () => {
    sendContactEmail.mockRejectedValue(new Error('boom re_test'))
    let thrown: unknown
    try {
      await handler(eventWith(valid))
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeDefined()
    expect(JSON.stringify(thrown)).not.toContain('re_test')
  })

  it('returns 503 and does not call the sender when mail is unconfigured', async () => {
    getMailConfig.mockReturnValue({ resendApiKey: '', contactFrom: '', contactTo: '' })
    await expect(handler(eventWith(valid))).rejects.toMatchObject({ statusCode: 503 })
    expect(sendContactEmail).not.toHaveBeenCalled()
  })

  // I4: a 400 from a bad submission must not echo the zod `.refine()`
  // wording ('rejected' for the tripped honeypot, 'submitted too quickly'
  // for the timing check) back to the client — that tells a bot exactly
  // which check it failed. `JSON.stringify` on the thrown error exercises
  // the real serialization path (h3's `H3Error.toJSON()` includes
  // `message`, `statusMessage` and `data`, which is exactly what a bad
  // ZodError would otherwise leak through).
  it('does not leak zod issue wording (honeypot/timing) in the 400 body', async () => {
    const tripped = { ...valid, company: 'Bot Corp' }
    let thrown: unknown
    try {
      await handler(eventWith(tripped))
    } catch (error) {
      thrown = error
    }
    expect(thrown).toMatchObject({ statusCode: 400 })
    const serialized = JSON.stringify(thrown)
    expect(serialized).not.toContain('rejected')
    expect(serialized).not.toContain('too quickly')
  })

  it('does not leak zod issue wording for a too-fast submission either', async () => {
    const tooFast = { ...valid, startedAt: Date.now() - 200 }
    let thrown: unknown
    try {
      await handler(eventWith(tooFast))
    } catch (error) {
      thrown = error
    }
    expect(thrown).toMatchObject({ statusCode: 400 })
    const serialized = JSON.stringify(thrown)
    expect(serialized).not.toContain('rejected')
    expect(serialized).not.toContain('too quickly')
  })

  describe('rate limit', () => {
    afterEach(() => {
      vi.unstubAllEnvs()
    })

    const send = (ip = '203.0.113.7', headers?: Record<string, string>) =>
      handler(eventWith(valid, { ip, headers }))

    it(`allows ${CONTACT_MAX_SENDS} sends per client, then refuses with a 429 and sends no mail`, async () => {
      expect(CONTACT_MAX_SENDS).toBe(5)
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) await expect(send()).resolves.toEqual({ ok: true })
      expect(sendContactEmail).toHaveBeenCalledTimes(CONTACT_MAX_SENDS)

      await expect(send()).rejects.toMatchObject({ statusCode: 429 })
      await expect(send()).rejects.toMatchObject({ statusCode: 429 })
      // The blocked requests never reached the sender, and were refused before
      // their body was parsed.
      expect(sendContactEmail).toHaveBeenCalledTimes(CONTACT_MAX_SENDS)
      expect(readValidatedBody).toHaveBeenCalledTimes(CONTACT_MAX_SENDS)
    })

    it('limits each client separately', async () => {
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) await send('203.0.113.7')
      await expect(send('203.0.113.7')).rejects.toMatchObject({ statusCode: 429 })
      await expect(send('198.51.100.9')).resolves.toEqual({ ok: true })
    })

    it('counts a send that the provider rejects, since it still reached the quota', async () => {
      sendContactEmail.mockRejectedValue(new Error('provider down'))
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) await expect(send()).rejects.toMatchObject({ statusCode: 502 })
      await expect(send()).rejects.toMatchObject({ statusCode: 429 })
      expect(sendContactEmail).toHaveBeenCalledTimes(CONTACT_MAX_SENDS)
    })

    it('does not spend the budget on submissions that fail validation', async () => {
      const bad = { ...valid, email: 'nope' }
      for (let i = 0; i < CONTACT_MAX_SENDS * 2; i++) {
        await expect(handler(eventWith(bad))).rejects.toMatchObject({ statusCode: 400 })
      }
      await expect(send()).resolves.toEqual({ ok: true })
    })

    it('does not spend the budget while mail is unconfigured', async () => {
      getMailConfig.mockReturnValue({ resendApiKey: '', contactFrom: '', contactTo: '' })
      for (let i = 0; i < CONTACT_MAX_SENDS * 2; i++) {
        await expect(send()).rejects.toMatchObject({ statusCode: 503 })
      }
      getMailConfig.mockReturnValue(runtimeConfig)
      await expect(send()).resolves.toEqual({ ok: true })
    })

    it('cannot be dodged by rotating X-Forwarded-For when no proxy is trusted', async () => {
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) {
        await send('203.0.113.7', { 'x-forwarded-for': `198.51.100.${i}` })
      }
      await expect(send('203.0.113.7', { 'x-forwarded-for': '198.51.100.250' })).rejects.toMatchObject({
        statusCode: 429,
      })
    })

    it('ignores X-Forwarded-For from a private peer when NUXT_TRUST_PROXY is not set', async () => {
      // Behind a proxy but unconfigured: everyone is the proxy, and a client-supplied
      // header must not mint fresh buckets.
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) await send('127.0.0.1', { 'x-forwarded-for': `198.51.100.${i}` })
      await expect(send('127.0.0.1', { 'x-forwarded-for': '198.51.100.250' })).rejects.toMatchObject({
        statusCode: 429,
      })
    })

    it('holds the limit under a concurrent burst: only the budget reaches the sender', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      sendContactEmail.mockImplementation(() => gate)
      // Observed at once, so the early refusals are handled while the sends are held open.
      const outcomesPending = Promise.allSettled(
        Array.from({ length: CONTACT_MAX_SENDS + 4 }, () => send()),
      )
      // Let every request get through validation while the first sends are still in flight.
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(sendContactEmail).toHaveBeenCalledTimes(CONTACT_MAX_SENDS)
      release()
      const outcomes = await outcomesPending
      expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(CONTACT_MAX_SENDS)
      expect(
        outcomes.filter((o) => o.status === 'rejected' && (o.reason as { statusCode?: number }).statusCode === 429),
      ).toHaveLength(4)
      expect(sendContactEmail).toHaveBeenCalledTimes(CONTACT_MAX_SENDS)
    })

    it('honours X-Forwarded-For from a private peer only when the proxy is trusted', async () => {
      vi.stubEnv('NUXT_TRUST_PROXY', 'true')
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) await send('127.0.0.1', { 'x-forwarded-for': '198.51.100.1' })
      await expect(send('127.0.0.1', { 'x-forwarded-for': '198.51.100.1' })).rejects.toMatchObject({
        statusCode: 429,
      })
      // A different visitor behind the same proxy has their own budget.
      await expect(send('127.0.0.1', { 'x-forwarded-for': '198.51.100.2' })).resolves.toEqual({ ok: true })
    })

    it('does not share a bucket with the admin login', async () => {
      // Exhausting the contact budget does not lock the owner out of signing in...
      for (let i = 0; i < CONTACT_MAX_SENDS; i++) await send('203.0.113.7')
      await expect(send('203.0.113.7')).rejects.toMatchObject({ statusCode: 429 })
      expect(isLockedOut('203.0.113.7')).toBe(false)

      // ...and a locked-out login address can still use the contact form.
      resetContactRateLimit()
      for (let i = 0; i < MAX_FAILURES; i++) recordFailure('203.0.113.7')
      expect(isLockedOut('203.0.113.7')).toBe(true)
      await expect(send('203.0.113.7')).resolves.toEqual({ ok: true })
    })
  })

  describe('request size', () => {
    const MAX = 16 * 1024

    it('refuses a declared body over the limit with a 413, before reading it or sending mail', async () => {
      await expect(
        handler(eventWith(valid, { headers: { 'content-length': String(MAX + 1) } })),
      ).rejects.toMatchObject({ statusCode: 413 })
      expect(readValidatedBody).not.toHaveBeenCalled()
      expect(sendContactEmail).not.toHaveBeenCalled()
    })

    it('refuses a body of unknown length (chunked), which cannot be bounded', async () => {
      await expect(
        handler(eventWith(valid, { headers: { 'transfer-encoding': 'chunked' } })),
      ).rejects.toMatchObject({ statusCode: 413 })
      expect(readValidatedBody).not.toHaveBeenCalled()
    })

    it('accepts a declared body exactly at the limit', async () => {
      await expect(
        handler(eventWith(valid, { headers: { 'content-length': String(MAX) } })),
      ).resolves.toEqual({ ok: true })
    })

    it('does not spend the rate-limit budget on oversized requests', async () => {
      for (let i = 0; i < CONTACT_MAX_SENDS * 2; i++) {
        await expect(
          handler(eventWith(valid, { headers: { 'content-length': String(MAX + 1) } })),
        ).rejects.toMatchObject({ statusCode: 413 })
      }
      await expect(handler(eventWith(valid))).resolves.toEqual({ ok: true })
    })
  })
})
