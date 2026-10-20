// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import TimelineSection from '~/components/sections/TimelineSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const props = {
  experience: validPortfolio.experience,
  education: validPortfolio.education,
  certifications: validPortfolio.certifications,
}

describe('TimelineSection', () => {
  it('renders Present for an ongoing role', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('2022 — Present')
  })

  it('renders company, role and highlights', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('Acme')
    expect(c.text()).toContain('Senior developer')
    expect(c.text()).toContain('Shipped the thing')
  })

  it('renders education entries', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('BSc Computer Science')
  })

  it('renders certifications with issuer and year', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('Certified Widget Engineer')
    expect(c.text()).toContain('Widget Institute')
    expect(c.text()).toContain('2023')
  })

  it('links a certification that has a credential url, and only that one', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    const links = c.findAll('.certifications a')
    expect(links).toHaveLength(1)
    expect(links[0]!.attributes('href')).toBe('https://example.com/credential/123')
    expect(links[0]!.attributes('rel')).toContain('noopener')
    // Every new-tab link on this site announces itself (see hero/footer).
    expect(links[0]!.text()).toContain('opens in a new tab')
  })

  it('hides the certifications heading when there are none', async () => {
    const c = await mountSuspended(TimelineSection, {
      props: { experience: [], education: [], certifications: [] },
    })
    expect(c.text()).not.toContain('Certifications')
  })

  it('renders without crashing when every list is empty', async () => {
    const c = await mountSuspended(TimelineSection, {
      props: { experience: [], education: [], certifications: [] },
    })
    expect(c.findAll('.entry')).toHaveLength(0)
  })
})
