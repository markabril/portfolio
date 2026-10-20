// @vitest-environment nuxt
// tests/pages/index.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import IndexPage from '~/pages/index.vue'
import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { validPortfolio } from '../fixtures/portfolio.fixture'

registerEndpoint('/api/content', () => validPortfolio)

describe('index page', () => {
  it('renders every section landmark', async () => {
    const c = await mountSuspended(IndexPage)
    for (const id of ['top', 'about', 'work', 'stack', 'experience', 'contact']) {
      expect(c.find(`#${id}`).exists()).toBe(true)
    }
  })

  it('renders a main landmark with the skip target', async () => {
    const c = await mountSuspended(IndexPage)
    expect(c.find('main#main').exists()).toBe(true)
  })
})
