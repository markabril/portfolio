// @vitest-environment nuxt
// tests/components/header.test.ts
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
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

  it('renders the skip link before any other focusable element', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    const focusable = c.findAll('a, button, input, select, textarea, [tabindex]')
    expect(focusable[0]!.classes()).toContain('skip-link')
  })

  it('moves aria-current to the section that comes into view', async () => {
    let capturedCallback: ((entries: unknown[]) => void) | undefined
    class FakeObserver {
      constructor(cb: (entries: unknown[]) => void) {
        capturedCallback = cb
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver)

    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })

    capturedCallback!([{ isIntersecting: true, target: { id: 'contact' } }])
    await nextTick()

    const contactLink = c.findAll('nav a').find((a) => a.attributes('href') === '#contact')
    expect(contactLink!.attributes('aria-current')).toBe('true')

    const workLink = c.findAll('nav a').find((a) => a.attributes('href') === '#work')
    expect(workLink!.attributes('aria-current')).toBeUndefined()

    vi.unstubAllGlobals()
  })
})
