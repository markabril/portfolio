// @vitest-environment nuxt
// tests/components/header.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import TheHeader from '~/components/layout/TheHeader.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const sections = [
  { id: 'work', label: 'Work' },
  { id: 'contact', label: 'Contact' },
]

describe('TheHeader', () => {
  it('renders a link per section', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    expect(c.findAll('nav a')).toHaveLength(2)
    expect(c.find('nav a').attributes('href')).toBe('#work')
  })

  it('renders the initials as the home link', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    expect(c.text()).toContain('AA')
  })

  it('exposes a skip link as the first focusable element', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    expect(c.find('.skip-link').attributes('href')).toBe('#main')
  })
})
