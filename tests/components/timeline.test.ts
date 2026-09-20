// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import TimelineSection from '~/components/sections/TimelineSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const props = {
  experience: validPortfolio.experience,
  education: validPortfolio.education,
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

  it('renders without crashing when both lists are empty', async () => {
    const c = await mountSuspended(TimelineSection, { props: { experience: [], education: [] } })
    expect(c.findAll('.entry')).toHaveLength(0)
  })
})
