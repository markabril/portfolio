import { describe, expect, it } from 'vitest'
import { navSections } from '~/utils/nav-sections'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const ids = (p: typeof validPortfolio) => navSections(p).map((s) => s.id)

describe('navSections', () => {
  it('lists every section when all have content', () => {
    expect(ids(validPortfolio)).toEqual(['about', 'work', 'stack', 'experience', 'contact'])
  })

  it('keeps Work when projects exist but none is featured', () => {
    // ProjectsGrid still renders #work with an "All work" tile in this state.
    const p = structuredClone(validPortfolio)
    p.projects = p.projects.map((project) => ({ ...project, featured: false }))
    expect(ids(p)).toContain('work')
  })

  it('drops Work when there are no projects', () => {
    const p = structuredClone(validPortfolio)
    p.projects = []
    expect(ids(p)).not.toContain('work')
  })

  it('keeps Experience when only education exists', () => {
    // TimelineSection renders #experience with the education list alone.
    const p = structuredClone(validPortfolio)
    p.experience = []
    expect(ids(p)).toContain('experience')
  })

  it('drops Experience and Stack when both are empty', () => {
    const p = structuredClone(validPortfolio)
    // All three of these feed the #experience section, so all three must go.
    p.experience = []
    p.education = []
    p.certifications = []
    p.skills.groups = []
    expect(ids(p)).toEqual(['about', 'work', 'contact'])
  })
})

describe('navSections — certifications', () => {
  it('keeps Experience when only certifications exist', () => {
    // TimelineSection renders #experience with the certifications block alone.
    const p = structuredClone(validPortfolio)
    p.experience = []
    p.education = []
    expect(navSections(p).map((s) => s.id)).toContain('experience')
  })
})
