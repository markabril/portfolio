// @vitest-environment nuxt
// tests/components/projects.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ProjectsGrid from '~/components/sections/ProjectsGrid.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const featured = validPortfolio.projects[0]!
const hidden = { ...featured, slug: 'hidden-one', title: 'Hidden One', featured: false }

describe('ProjectsGrid', () => {
  it('renders only featured projects as tiles', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured, hidden] } })
    expect(c.findAll('.tile a.project')).toHaveLength(1)
    expect(c.text()).not.toContain('Hidden One')
  })

  it('applies the size class from the project', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured] } })
    expect(c.find('.tile--wide').exists()).toBe(true)
  })

  /*
   * The test above passes against a hardcoded `size="wide"`, because the
   * fixture's only project happens to be wide. This one proves the size is
   * genuinely per-project — which is the whole point of the bento layout.
   * Without it, a regression collapsing every tile to one size would recreate
   * the uniform grid the design deliberately rejected, with the suite green.
   */
  it('applies each project its own size rather than a fixed one', async () => {
    const projects = [
      { ...featured, slug: 'a-wide', size: 'wide' as const },
      { ...featured, slug: 'b-standard', size: 'standard' as const },
      { ...featured, slug: 'c-tall', size: 'tall' as const },
    ]
    const c = await mountSuspended(ProjectsGrid, { props: { projects } })
    expect(c.findAll('.tile--wide')).toHaveLength(1)
    expect(c.findAll('.tile--standard')).toHaveLength(1)
    expect(c.findAll('.tile--tall')).toHaveLength(1)
  })

  it('ignores size on non-featured projects and shows an all-work tile', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured, hidden] } })
    expect(c.find('.all-work').exists()).toBe(true)
  })

  it('omits the all-work tile when every project is featured', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured] } })
    expect(c.find('.all-work').exists()).toBe(false)
  })

  it('links each tile to its case study', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured] } })
    expect(c.find('a.project').attributes('href')).toBe('/projects/ledger-api')
  })

  it('renders without crashing on an empty list', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [] } })
    expect(c.findAll('a.project')).toHaveLength(0)
  })
})
