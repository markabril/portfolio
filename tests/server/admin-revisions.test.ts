// @vitest-environment nuxt
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Datastore from '@seald-io/nedb'
import { createEvent, type H3Event } from 'h3'
import listHandler from '~~/server/api/admin/revisions.get'
import restoreHandler from '~~/server/api/admin/restore.post'
import { getContent, getStores, saveContent, setStoresForTests } from '~~/server/utils/content-store'
import type { Portfolio } from '~~/schema/portfolio'
import { validPortfolio } from '../fixtures/portfolio.fixture'

/* A real h3 event, so readBody runs h3's own parsing (including its JSON errors). */
function makeEvent(method: string, body?: unknown, raw?: string, contentType = 'application/json'): H3Event {
  const req = new IncomingMessage(new Socket())
  req.method = method
  req.url = '/api/admin/restore'
  req.headers['content-type'] = contentType
  const text = raw ?? JSON.stringify(body)
  Object.defineProperty(req, 'body', { get: () => text })
  return createEvent(req, new ServerResponse(req))
}

type Failure = { statusCode: number; statusMessage: string; data?: unknown }
type Summary = { id: string; savedAt: number }

const list = async () => (await listHandler(makeEvent('GET'))) as Summary[]
const restore = (body: unknown, raw?: string) => restoreHandler(makeEvent('POST', body, raw))
const failure = async (body: unknown, raw?: string) => (await restore(body, raw).catch((e: unknown) => e)) as Failure

const named = (name: string): Portfolio => ({ ...validPortfolio, profile: { ...validPortfolio.profile, name } })
const storedRow = () => getStores().content.findOneAsync({ _id: 'portfolio' })
const revisionRows = () => getStores().revisions.findAsync({})

/* Four saves: the live content is "Gamma"; the revisions hold the three before it. */
async function seedHistory() {
  await saveContent(validPortfolio) // first write: nothing to snapshot yet
  await saveContent(named('Alpha')) // snapshots the fixture
  await saveContent(named('Beta')) // snapshots Alpha
  await saveContent(named('Gamma')) // snapshots Beta
}

beforeEach(() => {
  setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: new Datastore() })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => vi.restoreAllMocks())

describe('GET /api/admin/revisions', () => {
  it('is empty before anything has been replaced', async () => {
    await saveContent(validPortfolio)
    expect(await list()).toEqual([])
  })

  it('lists every revision newest first, each tied to the row it names', async () => {
    await seedHistory()
    const revisions = await list()

    expect(revisions).toHaveLength(3)
    for (let i = 1; i < revisions.length; i++) {
      expect(revisions[i - 1]!.savedAt).toBeGreaterThan(revisions[i]!.savedAt)
    }
    // Newest first means: Beta, then Alpha, then the original.
    const rows = await revisionRows()
    const nameOf = (id: string) => (rows.find((r: { _id: string }) => r._id === id)!.data as Portfolio).profile.name
    expect(revisions.map((r) => nameOf(r.id))).toEqual(['Beta', 'Alpha', validPortfolio.profile.name])
  })

  it('reflects a save made after an earlier listing (never a stale list)', async () => {
    await seedHistory()
    const before = await list()
    await saveContent(named('Delta'))
    const after = await list()

    expect(after).toHaveLength(before.length + 1)
    expect(after[0]!.id).not.toBe(before[0]!.id)
    expect(after.slice(1)).toEqual(before)
  })

  it('exposes only id and savedAt, never the stored content', async () => {
    await seedHistory()
    const revisions = await list()
    expect(revisions.length).toBeGreaterThan(0)
    for (const revision of revisions) {
      expect(Object.keys(revision).sort()).toEqual(['id', 'savedAt'])
      expect(typeof revision.id).toBe('string')
      expect(typeof revision.savedAt).toBe('number')
    }
    expect(JSON.stringify(revisions)).not.toContain('Alpha')
    expect(JSON.stringify(revisions)).not.toContain(validPortfolio.contact.email)
  })
})

describe('POST /api/admin/restore', () => {
  it('replaces the live content with the chosen revision and returns it', async () => {
    await seedHistory()
    const alpha = (await list())[1]! // Newest is Beta, so [1] is Alpha.

    const restored = await restore({ id: alpha.id })

    expect(restored).toEqual(named('Alpha'))
    expect(await getContent()).toEqual(named('Alpha'))
    expect(((await storedRow())!.data as Portfolio).profile.name).toBe('Alpha')
  })

  it('restores the revision it was asked for, not just the newest one', async () => {
    await seedHistory()
    const oldest = (await list()).at(-1)!
    expect((await restore({ id: oldest.id })) as Portfolio).toEqual(validPortfolio)
    expect(await getContent()).toEqual(validPortfolio)
  })

  it('is itself undoable: what the restore replaced becomes a revision', async () => {
    await seedHistory() // live: Gamma
    const beta = (await list())[0]!
    await restore({ id: beta.id })
    expect((await getContent()).profile.name).toBe('Beta')

    const newest = (await list())[0]!
    expect(newest.id).not.toBe(beta.id)
    await restore({ id: newest.id })
    expect((await getContent()).profile.name).toBe('Gamma')
  })

  describe('a revision that does not exist', () => {
    it('answers 404', async () => {
      await seedHistory()
      const error = await failure({ id: 'no-such-id' })
      expect(error.statusCode).toBe(404)
    })

    it('leaves the current content and history exactly as they were', async () => {
      await seedHistory()
      const contentBefore = await storedRow()
      const revisionsBefore = await revisionRows()

      await failure({ id: 'no-such-id' })

      expect(await storedRow()).toEqual(contentBefore)
      expect(await getContent()).toEqual(named('Gamma'))
      expect(await revisionRows()).toEqual(revisionsBefore)
    })
  })

  describe('a stored revision that no longer satisfies the schema', () => {
    async function seedInvalidRevision() {
      await seedHistory()
      const broken = { ...named('Broken'), profile: { ...validPortfolio.profile, name: '' } }
      const row = await getStores().revisions.insertAsync({ data: broken, savedAt: Date.now() + 10_000 })
      return row._id as string
    }

    it('answers 422 and says plainly that the revision is no longer valid, not a 500', async () => {
      const id = await seedInvalidRevision()
      const error = await failure({ id })
      expect(error.statusCode).toBe(422)
      expect(error.statusMessage).toMatch(/no longer valid/i)
      // The editor shows these against its inputs: pin the field-level contract.
      expect(error.data).toEqual({ issues: expect.arrayContaining([{ path: 'profile.name', message: expect.any(String) }]) })
    })

    it('leaves the current content and history exactly as they were', async () => {
      const id = await seedInvalidRevision()
      const contentBefore = await storedRow()
      const revisionsBefore = await revisionRows()

      await failure({ id })

      expect(await storedRow()).toEqual(contentBefore)
      expect(await getContent()).toEqual(named('Gamma'))
      expect(await revisionRows()).toEqual(revisionsBefore)
    })

    it('does not put the stored content in the error', async () => {
      await seedHistory()
      const secret = { ...validPortfolio, profile: { ...validPortfolio.profile, name: '' }, contact: { ...validPortfolio.contact, email: 'SENTINEL-not-an-email' } }
      const row = await getStores().revisions.insertAsync({ data: secret, savedAt: Date.now() + 10_000 })
      const error = await failure({ id: row._id })
      expect(error.statusCode).toBe(422)
      expect(JSON.stringify(error)).not.toContain('SENTINEL')
    })

    it('does not block a good restore queued behind it', async () => {
      const id = await seedInvalidRevision()
      const good = (await list()).find((r) => r.id !== id)!
      const [bad, ok] = await Promise.allSettled([restore({ id }), restore({ id: good.id })])
      expect(bad.status).toBe('rejected')
      expect(ok.status).toBe('fulfilled')
    })
  })

  describe('an unexpected failure', () => {
    it('is not disguised as a 404 for a missing revision', async () => {
      await seedHistory()
      const id = (await list())[0]!.id
      vi.spyOn(getStores().revisions, 'findOneAsync').mockRejectedValueOnce(new Error('disk on fire'))

      const error = (await restore({ id }).catch((e: unknown) => e)) as { statusCode?: number; message: string }
      expect(error.statusCode).not.toBe(404)
      expect(error.statusCode).not.toBe(422)
      expect(error.message).toContain('disk on fire')
    })

    it('leaves the current content untouched when the write itself fails', async () => {
      await seedHistory()
      const id = (await list())[0]!.id
      const contentBefore = await storedRow()
      const revisionsBefore = await revisionRows()
      vi.spyOn(getStores().content, 'updateAsync').mockRejectedValueOnce(new Error('write failed'))

      await expect(restore({ id })).rejects.toThrow('write failed')

      expect(await storedRow()).toEqual(contentBefore)
      // History is the owner's undo: a failed restore must not add or drop a revision.
      expect(await revisionRows()).toEqual(revisionsBefore)
      expect(await getContent()).toEqual(named('Gamma'))
    })
  })

  describe('malformed requests', () => {
    it('answers 400 when there is no id', async () => {
      expect((await failure({})).statusCode).toBe(400)
    })

    it('answers 400 for an empty or non-string id', async () => {
      for (const id of ['', null, 7, true, ['x'], { $ne: null }, { toString: 'x' }]) {
        expect((await failure({ id })).statusCode).toBe(400)
      }
    })

    it('answers 400 for a body that is not an object, or not JSON', async () => {
      expect((await failure(null)).statusCode).toBe(400)
      expect((await failure('abc')).statusCode).toBe(400)
      expect((await failure([])).statusCode).toBe(400)
      expect((await failure(undefined, 'this is { not json')).statusCode).toBe(400)
    })

    it('answers 400 for a urlencoded body whose key is the literal "id[$ne]", and changes nothing', async () => {
      await seedHistory()
      const revisionsBefore = await revisionRows()
      const error = (await restoreHandler(makeEvent('POST', undefined, 'id[$ne]=x', 'application/x-www-form-urlencoded')).catch((e: unknown) => e)) as Failure
      expect(error.statusCode).toBe(400)
      expect(await getContent()).toEqual(named('Gamma'))
      expect(await revisionRows()).toEqual(revisionsBefore)
    })

    it('treats an id of "__proto__" as an unknown revision, not as a way into the prototype', async () => {
      await seedHistory()
      const revisionsBefore = await revisionRows()
      for (const id of ['__proto__', 'constructor', 'toString']) {
        expect((await failure({ id })).statusCode).toBe(404)
      }
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
      expect(await getContent()).toEqual(named('Gamma'))
      expect(await revisionRows()).toEqual(revisionsBefore)
    })

    it('answers 400 for an absurdly long id without touching the store', async () => {
      await seedHistory()
      const find = vi.spyOn(getStores().revisions, 'findOneAsync')
      expect((await failure({ id: 'a'.repeat(129) })).statusCode).toBe(400)
      expect(find).not.toHaveBeenCalled()
      // The longest accepted id is still looked up (and simply not found).
      expect((await failure({ id: 'a'.repeat(128) })).statusCode).toBe(404)
    })

    it('cannot be tricked into restoring a revision by a query-operator id', async () => {
      await seedHistory()
      await failure({ id: { $ne: null } })
      await failure({ id: { $gt: '' } })
      expect(await getContent()).toEqual(named('Gamma'))
      expect(await revisionRows()).toHaveLength(3)
    })

    it('changes nothing for any malformed request', async () => {
      await seedHistory()
      const contentBefore = await storedRow()
      const revisionsBefore = await revisionRows()

      await failure({})
      await failure({ id: 5 })
      await failure(undefined, '{broken')

      expect(await storedRow()).toEqual(contentBefore)
      expect(await revisionRows()).toEqual(revisionsBefore)
    })
  })
})
