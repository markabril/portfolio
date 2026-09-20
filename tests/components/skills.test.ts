// @vitest-environment nuxt
// tests/components/skills.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SkillsSection from '~/components/sections/SkillsSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const groups = validPortfolio.skills.groups

describe('SkillsSection', () => {
  it('renders a card per group', async () => {
    const c = await mountSuspended(SkillsSection, { props: { groups } })
    expect(c.findAll('.group')).toHaveLength(1)
    expect(c.text()).toContain('Frontend')
  })

  it('renders each skill with its level as a data attribute', async () => {
    const c = await mountSuspended(SkillsSection, { props: { groups } })
    expect(c.text()).toContain('Vue')
    expect(c.find('[data-level="core"]').exists()).toBe(true)
  })

  it('renders without crashing on an empty group list', async () => {
    const c = await mountSuspended(SkillsSection, { props: { groups: [] } })
    expect(c.findAll('.group')).toHaveLength(0)
  })
})
