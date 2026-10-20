// `defineEventHandler`, `readValidatedBody` and `createError` are imported
// explicitly from `h3` rather than left as Nitro auto-imports. Nitro's own
// auto-import preset resolves these exact identifiers from this exact
// package (see `getNitroImportsPreset`/the h3 exports preset in
// nitropack's core), so this is not a behavioural change in the built
// server — it is the same functions, referenced the ordinary way. Doing so
// also makes the route importable (and `h3`'s exports mockable via
// `vi.mock('h3', ...)`) inside `@nuxt/test-utils`'s `nuxt` Vitest
// environment, where Nitro's build-time auto-import transform does not run.
import { createError, defineEventHandler, getRequestHeader, readValidatedBody } from 'h3'
import { assertBodyWithin } from '~~/server/lib/body-limit'
import { clientKey } from '~~/server/lib/client-ip'
import { contactLimiter } from '~~/server/utils/admin-rate-limit'
import { contactSchema, type ContactInput } from '~~/server/utils/contact-schema'
import { getMailConfig } from '~~/server/utils/get-mail-config'
import { sendContactEmail } from '~~/server/utils/send-contact-email'

/* Four short fields and a 2000-character message; even all-escaped (six bytes a character) fits well inside this. */
const MAX_BODY_BYTES = 16 * 1024

function tooManyRequests() {
  return createError({ statusCode: 429, statusMessage: 'Too many requests' })
}

export default defineEventHandler(async (event) => {
  // Same key derivation as the admin login (socket address unless the operator
  // opted in to a trusted proxy), but its own counter.
  const key = clientKey({
    remoteAddress: event.node.req.socket?.remoteAddress,
    forwardedFor: getRequestHeader(event, 'x-forwarded-for'),
    trustProxy: process.env.NUXT_TRUST_PROXY === 'true',
  })

  // readValidatedBody buffers the whole request, so the size is checked from the headers first.
  assertBodyWithin(event, MAX_BODY_BYTES)
  // Cheap early gate: a limited client is refused before its body is parsed.
  if (contactLimiter.isLimited(key)) throw tooManyRequests()

  // `readValidatedBody` throws a 400 automatically when the schema rejects
  // the body — but h3 wraps the raw validator error, and its `message`
  // carries the ZodError's own message verbatim. For `contactSchema` that
  // includes the wording from its `.refine()` checks ('rejected' for a
  // tripped honeypot, 'submitted too quickly' for the timing check), which
  // would otherwise reach the client's 400 body and tell a bot exactly
  // which anti-spam check it failed (I4 fix). Catch it and rethrow a bare,
  // generic 400 with no message/data instead. The server-authoritative
  // validation itself is unchanged — only what leaves this function on
  // failure is.
  let body: ContactInput
  try {
    body = await readValidatedBody(event, contactSchema.parse)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid submission' })
  }

  // `useRuntimeConfig(event)` itself lives behind `getMailConfig` — see
  // that module for why.
  const config = getMailConfig(event)

  const missing = [
    !config.resendApiKey && 'NUXT_RESEND_API_KEY',
    !config.contactFrom && 'NUXT_CONTACT_FROM',
    !config.contactTo && 'NUXT_CONTACT_TO',
  ].filter((name): name is string => Boolean(name))

  if (missing.length > 0) {
    // Diagnosable server-side; the client only ever sees a generic 503.
    console.error(`[contact] mail is not configured; missing runtime config: ${missing.join(', ')}`)
    throw createError({ statusCode: 503, statusMessage: 'Contact form is unavailable' })
  }

  // Authoritative check-and-reserve. Nothing is awaited between the check and the
  // record, so a burst of concurrent submissions cannot all slip past the limit
  // while the first is still sending. Only a submission that has passed
  // validation and is about to send counts: a person correcting a typo, or a
  // bot tripping the honeypot, never sends mail and never spends the budget.
  if (contactLimiter.isLimited(key)) throw tooManyRequests()
  contactLimiter.record(key)

  try {
    await sendContactEmail(
      { name: body.name, email: body.email, message: body.message },
      { apiKey: config.resendApiKey, from: config.contactFrom, to: config.contactTo },
    )
  } catch (error) {
    // Logged server-side only. Neither the provider's response body nor
    // the api key ever reach the client — the thrown error carries only a
    // generic status and message.
    console.error('[contact] send failed:', error)
    throw createError({ statusCode: 502, statusMessage: 'Could not send message' })
  }

  return { ok: true }
})
