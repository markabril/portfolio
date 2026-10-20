// tests/schema/portfolio.test.ts
import { describe, expect, it } from 'vitest'
import { portfolioSchema } from '~~/schema/portfolio'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('portfolioSchema', () => {
  it('accepts a valid config', () => {
    expect(() => portfolioSchema.parse(validPortfolio)).not.toThrow()
  })

  it('rejects a project missing a slug', () => {
    const bad = structuredClone(validPortfolio)
    delete (bad.projects[0] as Record<string, unknown>).slug
    const result = portfolioSchema.safeParse(bad)
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('slug')
  })

  it('rejects duplicate project slugs', () => {
    const bad = structuredClone(validPortfolio)
    bad.projects.push({ ...bad.projects[0]! })
    const result = portfolioSchema.safeParse(bad)
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('unique')
  })

  it('rejects a malformed social url', () => {
    const bad = structuredClone(validPortfolio)
    bad.profile.socials[0]!.url = 'not-a-url'
    expect(portfolioSchema.safeParse(bad).success).toBe(false)
  })

  it('accepts a null end date on experience', () => {
    const ongoing = structuredClone(validPortfolio)
    ongoing.experience[0]!.end = null
    expect(portfolioSchema.safeParse(ongoing).success).toBe(true)
  })

  it('rejects a malformed end date', () => {
    const bad = structuredClone(validPortfolio)
    bad.experience[0]!.end = 'June 2024'
    const result = portfolioSchema.safeParse(bad)
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('YYYY')
  })

  it('rejects an unknown project size', () => {
    const bad = structuredClone(validPortfolio)
    ;(bad.projects[0] as Record<string, unknown>).size = 'enormous'
    expect(portfolioSchema.safeParse(bad).success).toBe(false)
  })
})

describe('certifications', () => {
  it('rejects a malformed certification year', () => {
    const bad = structuredClone(validPortfolio)
    bad.certifications[0]!.year = 'last year'
    expect(portfolioSchema.safeParse(bad).success).toBe(false)
  })

  it('rejects a credential url that is not a url', () => {
    const bad = structuredClone(validPortfolio)
    bad.certifications[0]!.credentialUrl = 'not-a-url'
    expect(portfolioSchema.safeParse(bad).success).toBe(false)
  })

  it('accepts a certification with no credential url', () => {
    const ok = structuredClone(validPortfolio)
    delete ok.certifications[0]!.credentialUrl
    expect(portfolioSchema.safeParse(ok).success).toBe(true)
  })
})
