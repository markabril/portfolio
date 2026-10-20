// @vitest-environment nuxt
// tests/pages/project-detail.test.ts
//
// Mocking/assertion approach — deviates from the brief's technique in two ways:
//
// 1. Driving the route: the brief's `vi.stubGlobal('useRoute', ...)` does not
//    take effect. Same class of problem documented in
//    tests/composables/useReveal.test.ts and tests/server/contact-route.test.ts:
//    Nuxt's auto-import rewrites the page's bare `useRoute()` call into a
//    static import from an internal virtual module, so `vi.stubGlobal` never
//    intercepts it. Confirmed empirically: with the brief's stub in place,
//    the real route (`/`) was used regardless of the stub in every case, so
//    the slug lookup missed every time. `mountSuspended` has a built-in,
//    officially documented seam for exactly this — a `route` option that
//    drives the app's real vue-router before mounting (see
//    @nuxt/test-utils's suspended.ts: `if (route) await
//    useRouter().replace(route)`). Since the router is built from the real
//    file-based routes (including the `[slug].vue` page under test),
//    navigating to `/projects/ledger-api` populates `route.params.slug` for
//    real — more faithful than a stub, and it is what makes the first test
//    below pass.
//
// 2. Asserting the 404: the brief expects
//    `mountSuspended(ProjectPage).rejects.toMatchObject({ statusCode: 404 })`.
//    This does not work with the installed @nuxt/test-utils@4.3.2 +
//    vue@3.5.43: `mountSuspended` wraps the mounted component in an extra,
//    always-async internal helper (`SuspendedHelper`, which itself performs
//    the `route` navigation) that Vue's `<Suspense>` treats as the ONLY
//    dependency it waits on. The page component under test is only created
//    as a child *after* that helper's own promise has already resolved, so
//    from Suspense's point of view it is a "new" async dependency introduced
//    after the boundary already resolved, and Suspense does not re-suspend
//    for it (this one-shot-suspend behavior is a documented Vue limitation,
//    not something specific to this page). Proved with a minimal
//    reproduction: a bare SFC whose entire `<script setup>` is
//    `throw createError({ statusCode: 404, ... })` mounted via
//    `mountSuspended` still *resolves* (never rejects), rendering as if
//    setup had produced no bindings.
//
//    What genuinely happens to the error: Vue's `handleError` walks up the
//    component-instance tree, finds `mountSuspended`'s own internal
//    `onErrorCaptured` (which — by design — only rejects the very first time
//    it fires, and this is not the first time, since the boundary already
//    settled), then falls through to the app's top-level
//    `vueApp.config.errorHandler`. Spying on that confirmed it is called
//    with the exact thrown `H3Error` (`{ statusCode: 404, fatal: true, ... }`)
//    for both the minimal reproduction and this real page. That is a real,
//    observable, and load-bearing side effect of the *same* `throw
//    createError(...)` statement the brief's test targets, so asserting on
//    it verifies the identical fact ("an unknown slug makes the page throw a
//    404") without depending on the library's broken promise-rejection path.
import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useNuxtApp } from '#imports'
import ProjectPage from '~/pages/projects/[slug].vue'
// The page fetches /api/content, which is stubbed with the fixture below, so the
// route under test is derived from that same fixture and the two always agree.
import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { validPortfolio } from '../fixtures/portfolio.fixture'

registerEndpoint('/api/content', () => validPortfolio)

const first = validPortfolio.projects[0]!
const route = `/projects/${first.slug}`

describe('project detail page', () => {
  it('renders the matching project', async () => {
    const c = await mountSuspended(ProjectPage, { route })
    expect(c.find('h1').text()).toContain(first.title)
    // Every case-study body is Markdown with headings; the page must render it.
    expect(c.find('.body h2').exists()).toBe(true)
  })

  it('offers a skip link to the main content first', async () => {
    const c = await mountSuspended(ProjectPage, { route })
    const focusable = c.findAll('a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
    expect(focusable[0]!.classes()).toContain('skip-link')
    expect(focusable[0]!.attributes('href')).toBe('#main')
  })

  it('tells screen readers that external links open a new tab', async () => {
    const c = await mountSuspended(ProjectPage, { route })
    const external = c.findAll('a[target="_blank"]')
    expect(external.length).toBeGreaterThan(0)
    for (const link of external) expect(link.text()).toContain('opens in a new tab')
  })

  it('throws a 404 for an unknown slug', async () => {
    const nuxtApp = useNuxtApp()
    const originalErrorHandler = nuxtApp.vueApp.config.errorHandler
    const errorHandler = vi.fn()
    nuxtApp.vueApp.config.errorHandler = errorHandler

    try {
      await mountSuspended(ProjectPage, { route: '/projects/does-not-exist' })
      expect(errorHandler).toHaveBeenCalledTimes(1)
      expect(errorHandler.mock.calls[0]?.[0]).toMatchObject({ statusCode: 404 })
    } finally {
      nuxtApp.vueApp.config.errorHandler = originalErrorHandler
    }
  })
})
