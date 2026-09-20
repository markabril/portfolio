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
import { describe, expect, it, vi, beforeEach } from 'vitest'

const sendContactEmail = vi.fn()
vi.mock('~~/server/utils/send-contact-email', () => ({ sendContactEmail }))

const getMailConfig = vi.fn()
vi.mock('~~/server/utils/get-mail-config', () => ({ getMailConfig }))

const readValidatedBody = vi.fn(async (event: { _body: unknown }, parse: (v: unknown) => unknown) => {
  try {
    return parse(event._body)
  } catch {
    throw Object.assign(new Error('Bad Request'), { statusCode: 400 })
  }
})
vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>()
  return { ...actual, readValidatedBody }
})

const { default: handler } = await import('~~/server/api/contact.post')

function eventWith(body: unknown) {
  return { _body: body } as unknown as Parameters<typeof handler>[0]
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
})
