// @vitest-environment nuxt
// tests/components/hero.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import HeroSection from '~/components/sections/HeroSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('HeroSection', () => {
  it('renders the role as the h1 and the name alongside it', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    // The role is split across two <span class="line"> elements, so the raw
    // textContent carries the template's newline and indentation between the
    // words. Collapse whitespace before asserting — otherwise this compares
    // against "Full-stack\n          developer" and fails for a formatting
    // reason that has nothing to do with the behaviour under test.
    const heading = c.find('h1').text().replace(/\s+/g, ' ')
    expect(heading).toContain('Full-stack developer')
    expect(c.text()).toContain('Anthony Abril')
  })

  it('links to the resume', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    const resume = c.findAll('a').find((a) => a.attributes('href') === '/resume.pdf')
    expect(resume).toBeTruthy()
  })

  it('renders one link per social', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    expect(c.findAll('.socials a')).toHaveLength(1)
  })
})
