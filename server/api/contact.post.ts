// `defineEventHandler`, `readValidatedBody` and `createError` are imported
// explicitly from `h3` rather than left as Nitro auto-imports. Nitro's own
// auto-import preset resolves these exact identifiers from this exact
// package (see `getNitroImportsPreset`/the h3 exports preset in
// nitropack's core), so this is not a behavioural change in the built
// Worker — it is the same functions, referenced the ordinary way. Doing so
// also makes the route importable (and `h3`'s exports mockable via
// `vi.mock('h3', ...)`) inside `@nuxt/test-utils`'s `nuxt` Vitest
// environment, where Nitro's build-time auto-import transform does not run.
import { createError, defineEventHandler, readValidatedBody } from 'h3'
import { contactSchema } from '~~/server/utils/contact-schema'
import { getMailConfig } from '~~/server/utils/get-mail-config'
import { sendContactEmail } from '~~/server/utils/send-contact-email'

export default defineEventHandler(async (event) => {
  // Throws a 400 automatically when the schema rejects the body.
  const body = await readValidatedBody(event, contactSchema.parse)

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
