// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AboutBento from '~/components/sections/AboutBento.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('AboutBento', () => {
  it('renders the heading and body', async () => {
    const c = await mountSuspended(AboutBento, { props: { about: validPortfolio.about } })
    expect(c.text()).toContain('About')
    expect(c.text()).toContain('I build web products.')
  })

  it('renders a tile per highlight', async () => {
    const c = await mountSuspended(AboutBento, { props: { about: validPortfolio.about } })
    expect(c.findAll('.highlight')).toHaveLength(1)
    expect(c.text()).toContain('6')
    expect(c.text()).toContain('shipping')
  })

  it('survives an empty highlights array', async () => {
    const about = { ...validPortfolio.about, highlights: [] }
    const c = await mountSuspended(AboutBento, { props: { about } })
    expect(c.findAll('.highlight')).toHaveLength(0)
  })
})
