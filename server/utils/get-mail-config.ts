import type { H3Event } from 'h3'

// Named distinctly from `send-contact-email.ts`'s `MailConfig` (same
// shape, different purpose) to avoid an auto-import name collision: Nitro
// scans every `server/utils/**/*` file for exports, and two same-named
// exports there produce a "Duplicated imports" warning at build/test time.
export interface MailRuntimeConfig {
  resendApiKey: string
  contactFrom: string
  contactTo: string
}

/**
 * Thin wrapper around Nitro's auto-imported `useRuntimeConfig`.
 *
 * Extracted into its own plainly-importable module, rather than the route
 * calling `useRuntimeConfig(event)` inline, because Nitro's server
 * auto-imports (`useRuntimeConfig`, `readValidatedBody`, `createError`,
 * `defineEventHandler`, ...) are injected by a build-time transform that
 * never runs when `@nuxt/test-utils`'s `nuxt` Vitest environment imports a
 * `server/api/*` module directly — the bare identifier is simply undefined
 * there (confirmed: `ReferenceError: defineEventHandler is not defined`),
 * so `vi.stubGlobal('useRuntimeConfig', ...)` has nothing to stub.
 *
 * A named module under our own alias has none of that ambiguity: it is
 * mocked the same reliable way `~~/server/utils/send-contact-email` is
 * mocked in tests/server/contact-route.test.ts. This mirrors the pattern
 * already established for `useNuxtApp()` in
 * `app/composables/useReducedMotion.ts`.
 */
export function getMailConfig(event: H3Event): MailRuntimeConfig {
  const config = useRuntimeConfig(event)
  return {
    resendApiKey: config.resendApiKey,
    contactFrom: config.contactFrom,
    contactTo: config.contactTo,
  }
}
