// tests/schema/real-content.test.ts
import { describe, expect, it } from 'vitest'
import { portfolioSchema } from '~~/schema/portfolio'
import content from '~~/portfolio.json'

describe('portfolio.json', () => {
  it('satisfies the schema', () => {
    const result = portfolioSchema.safeParse(content)
    if (!result.success) console.error(result.error.issues)
    expect(result.success).toBe(true)
  })

  it('has at least one featured project', () => {
    const parsed = portfolioSchema.parse(content)
    expect(parsed.projects.some((p) => p.featured)).toBe(true)
  })
})
