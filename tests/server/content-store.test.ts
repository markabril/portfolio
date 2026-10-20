import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Datastore from '@seald-io/nedb'
import {
  MAX_REVISIONS,
  RevisionNotFoundError,
  createStores,
  getStores,
  getContent,
  listRevisions,
  restoreRevision,
  saveContent,
  setStoresForTests,
} from '~~/server/utils/content-store'

// No filename => NeDB keeps everything in memory, so tests touch no disk.
const memoryStores = () => ({
  content: new Datastore(),
  revisions: new Datastore(),
  sessions: new Datastore(),
})

beforeEach(() => setStoresForTests(memoryStores()))

// Directory removal races NeDB's own mkdir/load of sibling files, so let every
// autoload finish first and retry the removal if Windows still holds a handle.
const settle = (stores: ReturnType<typeof createStores>) =>
  Promise.allSettled(Object.values(stores).map((db) => db.autoloadPromise))
const removeDir = (dir: string) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })

describe('content store', () => {
  it('seeds itself from portfolio.json when empty', async () => {
    const content = await getContent()
    expect(content.profile.name).toBeTruthy()
    expect(content.projects.length).toBeGreaterThan(0)
  })

  it('does not re-seed once content exists', async () => {
    const seeded = await getContent()
    const edited = structuredClone(seeded)
    edited.profile.name = 'Edited Name'
    await saveContent(edited)

    setStoresForTests(null)
    // Fresh call against the same stores: a second seed would overwrite the edit.
    expect((await getContent()).profile.name).toBe('Edited Name')
  })

  it('rejects content that fails the schema and leaves the stored copy alone', async () => {
    const before = await getContent()
    const bad = structuredClone(before)
    // @ts-expect-error deliberately invalid
    bad.profile.name = 42
    await expect(saveContent(bad)).rejects.toThrow()
    // Drop the memoised copy so this read comes from the store, not the cache.
    setStoresForTests(null)
    expect((await getContent()).profile.name).toBe(before.profile.name)
  })

  it('keeps a revision of the previous content on each save', async () => {
    const first = await getContent()
    const second = structuredClone(first)
    second.profile.tagline = 'Second'
    await saveContent(second)

    const revisions = await listRevisions()
    expect(revisions).toHaveLength(1)
    expect(revisions[0]!.savedAt).toBeTypeOf('number')
  })

  it(`caps revisions at ${MAX_REVISIONS}`, async () => {
    const base = await getContent()
    for (let i = 0; i < MAX_REVISIONS + 5; i++) {
      const next = structuredClone(base)
      next.profile.tagline = `Version ${i}`
      await saveContent(next)
    }
    expect(await listRevisions()).toHaveLength(MAX_REVISIONS)

    // Count alone would pass an ascending-sort regression: check which survive.
    // Saving stores the PREVIOUS content, so the newest revision is Version 23
    // and the oldest kept is Version 4; the original content and Version 0-3 are gone.
    const rows = await getStores().revisions.findAsync({})
    const taglines = rows.map((r: { data: { profile: { tagline: string } } }) => r.data.profile.tagline)
    expect(taglines).toContain(`Version ${MAX_REVISIONS + 5 - 2}`)
    expect(taglines).toContain('Version 4')
    expect(taglines).not.toContain(base.profile.tagline)
    expect(taglines).not.toContain('Version 0')
    expect(taglines).not.toContain('Version 3')

    // listRevisions is newest-first with strictly distinct timestamps.
    const times = (await listRevisions()).map((r) => r.savedAt)
    expect(times).toEqual([...times].sort((a, b) => b - a))
    expect(new Set(times).size).toBe(times.length)
  })

  describe('a failed write', () => {
    const fail = () => vi.spyOn(getStores().content, 'updateAsync').mockRejectedValue(new Error('disk full'))
    const tagged = async (tagline: string) => {
      const next = await getContent()
      next.profile.tagline = tagline
      return next
    }

    afterEach(() => vi.restoreAllMocks())

    it('leaves the revision rows exactly as they were, not a spare snapshot', async () => {
      await saveContent(await tagged('one'))
      await saveContent(await tagged('two'))
      const revisionsBefore = await getStores().revisions.findAsync({})
      const contentBefore = await getStores().content.findOneAsync({ _id: 'portfolio' })
      expect(revisionsBefore.length).toBeGreaterThan(0)

      fail()
      await expect(saveContent(await tagged('three'))).rejects.toThrow('disk full')

      expect(await getStores().revisions.findAsync({})).toEqual(revisionsBefore)
      expect(await getStores().content.findOneAsync({ _id: 'portfolio' })).toEqual(contentBefore)
      expect((await getContent()).profile.tagline).toBe('two')
    })

    it('never trims history: at the cap, repeated failures keep every revision', async () => {
      for (let i = 0; i < MAX_REVISIONS + 3; i++) await saveContent(await tagged(`Version ${i}`))
      const revisionsBefore = await getStores().revisions.findAsync({})
      expect(revisionsBefore).toHaveLength(MAX_REVISIONS)

      fail()
      for (let i = 0; i < MAX_REVISIONS + 5; i++) {
        await expect(saveContent(await tagged(`Lost ${i}`))).rejects.toThrow('disk full')
      }

      const revisionsAfter = await getStores().revisions.findAsync({})
      expect(revisionsAfter).toHaveLength(MAX_REVISIONS)
      expect(revisionsAfter).toEqual(revisionsBefore)
      expect(JSON.stringify(revisionsAfter)).not.toContain('Lost')
    })

    it('does not wedge the store: the next save snapshots and trims normally', async () => {
      for (let i = 0; i < MAX_REVISIONS + 1; i++) await saveContent(await tagged(`Version ${i}`))
      const spy = fail()
      await expect(saveContent(await tagged('Lost'))).rejects.toThrow('disk full')
      spy.mockRestore()

      await saveContent(await tagged('After'))
      const rows = await getStores().revisions.findAsync({})
      expect(rows).toHaveLength(MAX_REVISIONS)
      const taglines = rows.map((r: { data: { profile: { tagline: string } } }) => r.data.profile.tagline)
      expect(taglines).toContain(`Version ${MAX_REVISIONS}`) // what "After" replaced
      expect(taglines).not.toContain('Lost')
      expect((await getContent()).profile.tagline).toBe('After')
    })
  })

  it('restores a revision', async () => {
    const original = await getContent()
    const changed = structuredClone(original)
    changed.profile.tagline = 'Changed'
    await saveContent(changed)

    const [revision] = await listRevisions()
    const restored = await restoreRevision(revision!.id)
    expect(restored.profile.tagline).toBe(original.profile.tagline)
    expect((await getContent()).profile.tagline).toBe(original.profile.tagline)
  })

  it('returns copies, so mutating a result cannot corrupt the cache', async () => {
    const first = await getContent()
    first.profile.name = 'Mutated'
    expect((await getContent()).profile.name).not.toBe('Mutated')
  })

  it('throws a typed error for an unknown revision id', async () => {
    await expect(restoreRevision('nope')).rejects.toBeInstanceOf(RevisionNotFoundError)
  })

  it('seeds once when several first requests arrive together', async () => {
    const results = await Promise.all([getContent(), getContent(), getContent()])
    expect(results[1]).toEqual(results[0])
    expect(results[2]).toEqual(results[0])
    expect(await getStores().content.countAsync({})).toBe(1)
  })

  it('rejects promptly, rather than hanging, when a datastore fails to load', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'content-store-corrupt-'))
    const prior = process.env.DATA_DIR
    let opened: ReturnType<typeof createStores> | undefined
    try {
      writeFileSync(join(dir, 'content.db'), ['this is not', 'json at all', '{{{'].join('\n'))
      process.env.DATA_DIR = dir
      opened = createStores()
      setStoresForTests({ ...memoryStores(), content: opened.content })

      const outcome = await Promise.race([
        getContent().then(
          () => 'resolved',
          (error: Error) => error.message,
        ),
        new Promise<string>((resolve) => setTimeout(() => resolve('HUNG'), 2000)),
      ])
      expect(outcome).not.toBe('HUNG')
      expect(outcome).not.toBe('resolved')
      expect(outcome).toContain(dir)
    } finally {
      if (prior === undefined) delete process.env.DATA_DIR
      else process.env.DATA_DIR = prior
      if (opened) await settle(opened)
      removeDir(dir)
    }
  }, 10_000)

  it('retries after a failed first load instead of caching the failure', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'content-store-retry-'))
    const prior = process.env.DATA_DIR
    try {
      process.env.DATA_DIR = dir
      writeFileSync(join(dir, 'content.db'), ['{{{', '{{{'].join('\n'))
      const broken = createStores()
      setStoresForTests(broken)
      await expect(getContent()).rejects.toThrow()
      await settle(broken)

      rmSync(join(dir, 'content.db'))
      setStoresForTests(createStores())
      expect((await getContent()).profile.name).toBeTruthy()
    } finally {
      await settle(getStores())
      if (prior === undefined) delete process.env.DATA_DIR
      else process.env.DATA_DIR = prior
      removeDir(dir)
    }
  })
})

describe('content store on disk', () => {
  let dir: string
  let prior: string | undefined

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'content-store-'))
    prior = process.env.DATA_DIR
    process.env.DATA_DIR = dir
  })

  afterEach(async () => {
    await settle(getStores())
    if (prior === undefined) delete process.env.DATA_DIR
    else process.env.DATA_DIR = prior
    removeDir(dir)
  })

  it('persists saved content and revisions across a restart', async () => {
    setStoresForTests(createStores())
    const seeded = await getContent()
    const edited = structuredClone(seeded)
    edited.profile.name = 'Persisted Name'
    await saveContent(edited)

    // "Restart": brand-new datastores reading the same files.
    setStoresForTests(createStores())
    expect((await getContent()).profile.name).toBe('Persisted Name')
    expect(await listRevisions()).toHaveLength(1)
  })
})
