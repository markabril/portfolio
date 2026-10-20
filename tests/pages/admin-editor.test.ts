// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import EditorPage from '~/pages/admin/index.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

// The history panel lists revisions on mount; these tests are not about it.
registerEndpoint('/api/admin/revisions', () => [])
registerEndpoint('/api/admin/content', { method: 'GET', handler: () => validPortfolio })

describe('admin editor', () => {
  it('lists every editable section', async () => {
    const c = await mountSuspended(EditorPage)
    const labels = c.findAll('.section-nav button').map((b) => b.text())
    expect(labels).toEqual([
      'Site & SEO',
      'Profile',
      'About',
      'Skills',
      'Projects',
      'Experience',
      'Education',
      'Certifications',
      'Contact',
      'Theme',
    ])
  })

  it('loads the current content into the first section', async () => {
    const c = await mountSuspended(EditorPage)
    expect(c.html()).toContain(validPortfolio.meta.title)
  })

  it('offers a sign-out control', async () => {
    const c = await mountSuspended(EditorPage)
    expect(c.text()).toContain('Sign out')
  })
})
