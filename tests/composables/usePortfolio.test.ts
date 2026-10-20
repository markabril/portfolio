// @vitest-environment nuxt
// tests/composables/usePortfolio.test.ts
import { afterEach, describe, expect, it } from 'vitest'
import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { usePortfolio } from '~/composables/usePortfolio'
import { validPortfolio } from '../fixtures/portfolio.fixture'

let fail = false
registerEndpoint('/api/content', () => {
  if (fail) throw createError({ statusCode: 500, statusMessage: 'datastore down' })
  return validPortfolio
})

// useFetch caches by key; clear it so each test starts from a cold fetch.
afterEach(() => {
  fail = false
  clearNuxtData('site-content')
})

describe('usePortfolio', () => {
  it('returns parsed content', async () => {
    const portfolio = await usePortfolio()
    expect(portfolio.value.profile.name).toBeTruthy()
    expect(portfolio.value.projects.length).toBeGreaterThan(0)
  })

  it('dedupes repeated calls under the explicit "site-content" key', async () => {
    // useFetch hands back a fresh ref wrapper each call but one shared payload.
    const a = await usePortfolio()
    const b = await usePortfolio()
    expect(a.value).toBe(b.value)
    // Asserting the cache entry by name is what pins the explicit key: with an
    // auto-generated key this lookup would be empty, even though a/b would still match.
    expect(useNuxtData('site-content').data.value).toBe(a.value)
  })

  it('throws a fatal 503 carrying the original error when the content endpoint fails', async () => {
    fail = true
    const err = await usePortfolio().then(
      () => null,
      (e: unknown) => e,
    )
    expect(err).toMatchObject({ statusCode: 503, statusMessage: 'Content unavailable', fatal: true })
    expect((err as { cause?: unknown }).cause).toMatchObject({ statusCode: 500 })
  })
})
