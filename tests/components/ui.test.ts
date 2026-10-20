// @vitest-environment nuxt
// tests/components/ui.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BentoTile from '~/components/ui/BentoTile.vue'
import TagChip from '~/components/ui/TagChip.vue'
import AvailabilityBadge from '~/components/ui/AvailabilityBadge.vue'
import GlassCard from '~/components/ui/GlassCard.vue'
import ProjectTile from '~/components/ui/ProjectTile.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('BentoTile', () => {
  it('applies the wide span class', async () => {
    const c = await mountSuspended(BentoTile, { props: { size: 'wide' } })
    expect(c.find('.tile--wide').exists()).toBe(true)
  })

  it('defaults to standard', async () => {
    const c = await mountSuspended(BentoTile, {})
    expect(c.find('.tile--standard').exists()).toBe(true)
  })
})

describe('TagChip', () => {
  it('renders its label', async () => {
    const c = await mountSuspended(TagChip, { props: { label: 'nuxt' } })
    expect(c.text()).toContain('nuxt')
  })
})

describe('AvailabilityBadge', () => {
  it('renders the label and status attribute', async () => {
    const c = await mountSuspended(AvailabilityBadge, {
      props: { availability: { status: 'open', label: 'Available for work' } },
    })
    expect(c.text()).toContain('Available for work')
    expect(c.find('[data-status="open"]').exists()).toBe(true)
  })
})

// Task 19 audit: the cover image had no explicit `width`/`height`, so the
// browser could not reserve its box before it loaded — a layout-shift and
// Lighthouse Performance regression (the image only had CSS
// `aspect-ratio: 16/9`, which the case-study page's own `<img>` already
// paired with real attributes for the same reason).
describe('ProjectTile', () => {
  it('gives its cover image explicit intrinsic dimensions', async () => {
    const c = await mountSuspended(ProjectTile, { props: { project: validPortfolio.projects[0]! } })
    const img = c.find('img.cover')
    expect(img.attributes('width')).toBeTruthy()
    expect(img.attributes('height')).toBeTruthy()
  })
})

describe('GlassCard', () => {
  it('renders its slot content', async () => {
    const c = await mountSuspended(GlassCard, { slots: { default: 'inside' } })
    expect(c.text()).toContain('inside')
  })

  it('renders as the element given by the as prop', async () => {
    const c = await mountSuspended(GlassCard, { props: { as: 'section' } })
    expect(c.find('section.glass').exists()).toBe(true)
  })
})
