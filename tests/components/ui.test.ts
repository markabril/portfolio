// @vitest-environment nuxt
// tests/components/ui.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BentoTile from '~/components/ui/BentoTile.vue'
import TagChip from '~/components/ui/TagChip.vue'
import AvailabilityBadge from '~/components/ui/AvailabilityBadge.vue'
import GlassCard from '~/components/ui/GlassCard.vue'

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
