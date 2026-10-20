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

  it('renders the profile portrait from the config, with a real alt text', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    const portrait = c.find('img.portrait')
    expect(portrait.exists()).toBe(true)
    expect(portrait.attributes('src')).toBe(validPortfolio.profile.avatar)
    // Decorative alt would make the one photo on the page invisible to AT.
    expect(portrait.attributes('alt')).toContain(validPortfolio.profile.name)
    // Intrinsic size reserves the box so the hero does not shift while it loads.
    expect(portrait.attributes('width')).toBeTruthy()
    expect(portrait.attributes('height')).toBeTruthy()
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

  /*
   * This is the project's only regression guard on cross-directory component
   * auto-import. A Vue component that fails to resolve renders NOTHING rather
   * than throwing, so without this assertion a regression to nuxt.config's
   * `components: [{ pathPrefix: false }]` would silently drop the badge while
   * every other test stayed green — and that config backs 42 bare-name
   * references across seven tasks. Asserting on markup owned by
   * AvailabilityBadge (not by the hero) is what makes it a resolution check.
   */
  it('renders the availability badge from the ui directory', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    expect(c.find('[data-status="open"]').exists()).toBe(true)
    expect(c.text()).toContain('Available for work')
  })
})
