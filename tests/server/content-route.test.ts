// @vitest-environment nuxt
import { beforeEach, describe, expect, it } from 'vitest'
import Datastore from '@seald-io/nedb'
import handler from '~~/server/api/content.get'
import { saveContent, setStoresForTests } from '~~/server/utils/content-store'
import { validPortfolio } from '../fixtures/portfolio.fixture'

beforeEach(() =>
  setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: new Datastore() }),
)

describe('GET /api/content', () => {
  it('returns what is in the store, not the bundled seed', async () => {
    // Recognisably different from portfolio.json, so a handler that ignored the
    // store and returned the seed import would fail this test.
    const stored = { ...validPortfolio, profile: { ...validPortfolio.profile, name: 'Stored Via Admin' } }
    await saveContent(stored)

    const content = await handler({} as never)

    expect(content).toEqual(stored)
    expect(content.profile.name).toBe('Stored Via Admin')
  })
})
