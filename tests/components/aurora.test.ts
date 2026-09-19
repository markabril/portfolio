// @vitest-environment nuxt
// tests/components/aurora.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AuroraBackdrop from '~/components/layout/AuroraBackdrop.vue'

const theme = { accent: '#7c3aed', accentAlt: '#06b6d4' }

describe('AuroraBackdrop', () => {
  it('is hidden from assistive technology', async () => {
    const c = await mountSuspended(AuroraBackdrop, { props: { theme } })
    expect(c.find('[aria-hidden="true"]').exists()).toBe(true)
  })

  it('renders two blobs', async () => {
    const c = await mountSuspended(AuroraBackdrop, { props: { theme } })
    expect(c.findAll('.blob')).toHaveLength(2)
  })
})
