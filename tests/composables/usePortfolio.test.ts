// @vitest-environment nuxt
// tests/composables/usePortfolio.test.ts
import { describe, expect, it } from 'vitest'
import { usePortfolio } from '~/composables/usePortfolio'

describe('usePortfolio', () => {
  it('returns parsed content', () => {
    const portfolio = usePortfolio()
    expect(portfolio.profile.name).toBeTruthy()
    expect(portfolio.projects.length).toBeGreaterThan(0)
  })

  it('returns the same object on repeated calls', () => {
    expect(usePortfolio()).toBe(usePortfolio())
  })
})
