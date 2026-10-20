/*
 * `@seald-io/nedb`, not `nedb`: the original package's last release was 2016
 * and it carries unpatched advisories. The fork is API-compatible, maintained,
 * and exposes the same embedded-datastore model — one append-only file per
 * collection, no server to run.
 */
import Datastore from '@seald-io/nedb'
import seed from '~~/portfolio.json'
import { portfolioSchema, type Portfolio } from '~~/schema/portfolio'

export const MAX_REVISIONS = 20

export interface Stores {
  content: Datastore
  revisions: Datastore
  sessions: Datastore
}

export interface RevisionSummary {
  id: string
  savedAt: number
}

export interface ContentIssue {
  path: string
  message: string
}

/** The edited document failed the schema. Carries field-level issues, never the submitted values. */
export class ContentValidationError extends Error {
  readonly issues: ContentIssue[]
  constructor(issues: ContentIssue[]) {
    super('content failed validation')
    this.name = 'ContentValidationError'
    this.issues = issues
  }
}

export class RevisionNotFoundError extends Error {
  constructor(id: string) {
    super(`revision ${id} not found`)
    this.name = 'RevisionNotFoundError'
  }
}

const CONTENT_ID = 'portfolio'

let stores: Stores | null = null
let cache: Portfolio | null = null
// The single in-flight first read. Concurrent cold-start callers share it, so
// the seed insert happens exactly once.
let loading: Promise<Portfolio> | null = null
// Bumped around every write so a read that started before (or during) a save
// can never overwrite the newer cache with what it saw.
let version = 0
// Saves run one at a time: revision timestamps and trimming assume it.
let writeQueue: Promise<unknown> = Promise.resolve()
// editContent callers run one at a time. This is a DIFFERENT race from the one
// writeQueue closes: that serialises the write, this serialises the whole
// read -> mutate -> validate -> save window, so two read-modify-write callers
// (a section PUT and a revision restore, say) cannot both start from the same
// snapshot and have the second erase the first.
let editQueue: Promise<unknown> = Promise.resolve()

const dataDir = () => process.env.DATA_DIR ?? 'data' // plain env var on purpose, not NUXT_DATA_DIR

export function createStores(): Stores {
  const dir = dataDir()
  // With autoload, a failed load (corrupt file, unwritable directory) makes
  // NeDB queue every later operation forever. The no-op `onload` stops it
  // throwing at construction; `storesReady()` surfaces the failure instead.
  const open = (name: string) =>
    new Datastore({ filename: `${dir}/${name}.db`, autoload: true, onload: () => {} })
  return { content: open('content'), revisions: open('revisions'), sessions: open('sessions') }
}

export function getStores(): Stores {
  if (!stores) stores = createStores()
  return stores
}

/** Resolves once every datastore has loaded; rejects (never hangs) if one failed. */
export async function storesReady(): Promise<void> {
  const all = Object.values(getStores())
  try {
    await Promise.all(all.map((db) => db.autoloadPromise))
  } catch (cause) {
    throw new Error(
      `Content store could not load from "${dataDir()}" (corrupt file or unwritable directory): ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      { cause },
    )
  }
}

/** Tests inject in-memory datastores. Passing null only clears the cache. */
export function setStoresForTests(next: Stores | null): void {
  if (next) stores = next
  cache = null
  loading = null
  version++
}

async function load(): Promise<Portfolio> {
  await storesReady()
  const startedAt = version
  const db = getStores().content
  const row = await db.findOneAsync({ _id: CONTENT_ID })

  let parsed: Portfolio
  if (!row) {
    // First boot: the committed JSON is the seed, so a fresh server (or a
    // wiped data directory) comes up with real content rather than blank.
    parsed = portfolioSchema.parse(seed)
    await db.insertAsync({ _id: CONTENT_ID, data: parsed, updatedAt: Date.now() })
  } else {
    parsed = portfolioSchema.parse(row.data)
  }

  if (version === startedAt) cache = parsed
  return parsed
}

export async function getContent(): Promise<Portfolio> {
  if (cache) return structuredClone(cache)

  const pending = (loading ??= load().catch((error) => {
    loading = null // a failed first read must be retryable
    throw error
  }))
  return structuredClone(await pending)
}

/**
 * The only safe way to change part of the document. Reads the current content,
 * hands a private copy to `mutator`, validates what it returns as a WHOLE
 * document, and saves it, all while holding the edit lock. Every
 * read-modify-write caller must come through here; `saveContent` alone leaves
 * the read-to-save window open.
 *
 * The mutator may be async. It must not call editContent itself, nor
 * restoreRevision (which takes the same lock): either would wait on the lock it
 * is already holding, for ever. Throws ContentValidationError, with nothing saved,
 * if the result is not a valid document; a failed edit never blocks the next.
 */
export function editContent(mutator: (current: Portfolio) => unknown): Promise<Portfolio> {
  const run = editQueue.catch(() => {}).then(async () => {
    const next = await mutator(await getContent())
    const result = portfolioSchema.safeParse(next)
    if (!result.success) {
      throw new ContentValidationError(
        result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      )
    }
    return await saveContent(result.data)
  })
  editQueue = run
  return run
}

/**
 * UNLOCKED. This serialises the write only; it does not hold the edit lock, so
 * a read-modify-write built on it (getContent, change, saveContent) can erase a
 * concurrent edit made in between. Use `editContent` for any change that
 * depends on the current content. It is exported for whole-document callers and
 * tests only.
 */
export function saveContent(next: unknown): Promise<Portfolio> {
  const run = writeQueue.catch(() => {}).then(() => write(next))
  writeQueue = run
  return run
}

async function write(next: unknown): Promise<Portfolio> {
  // Validate BEFORE touching the store: a rejected save must leave the stored
  // copy exactly as it was.
  const parsed = portfolioSchema.parse(next)
  await storesReady()
  // Let a cold-start seed finish first so it cannot race the update below.
  if (loading) await loading.catch(() => {})

  version++
  const { content, revisions } = getStores()
  const previous = await content.findOneAsync({ _id: CONTENT_ID })

  // The snapshot goes in before the update (so a crash between the two can
  // only ever leave an extra revision, never lose the replaced content), but
  // NOTHING is trimmed until the update has succeeded. If the update fails the
  // snapshot is taken back out, so a failed save leaves the revision rows
  // exactly as they were: history is the owner's undo, and repeated failed
  // writes must never be able to eat it.
  let snapshotId: string | null = null
  if (previous) {
    // Strictly increasing, so ordering by savedAt never ties.
    const [newest] = await revisions.findAsync({}).sort({ savedAt: -1 }).limit(1)
    const savedAt = Math.max(Date.now(), (newest?.savedAt ?? 0) + 1)
    const snapshot = await revisions.insertAsync({ data: previous.data, savedAt })
    snapshotId = snapshot._id as string
  }

  try {
    await content.updateAsync(
      { _id: CONTENT_ID },
      { _id: CONTENT_ID, data: parsed, updatedAt: Date.now() },
      { upsert: true },
    )
  } catch (error) {
    if (snapshotId) await revisions.removeAsync({ _id: snapshotId }, {}).catch(() => {})
    throw error
  }

  version++
  loading = null
  cache = parsed

  // Trim only now that the save has landed. The content is already saved, so a
  // failure here must not fail the save: the surplus is simply trimmed by the
  // next one.
  try {
    const all = await revisions.findAsync({}).sort({ savedAt: -1 })
    for (const stale of all.slice(MAX_REVISIONS)) {
      await revisions.removeAsync({ _id: stale._id }, {})
    }
  } catch (error) {
    console.error('could not trim old revisions', error)
  }

  return structuredClone(parsed)
}

export async function listRevisions(limit = MAX_REVISIONS): Promise<RevisionSummary[]> {
  await storesReady()
  const rows = await getStores().revisions.findAsync({}).sort({ savedAt: -1 }).limit(limit)
  return rows.map((row: { _id: string; savedAt: number }) => ({ id: row._id, savedAt: row.savedAt }))
}

export async function restoreRevision(id: string): Promise<Portfolio> {
  await storesReady()
  const row = await getStores().revisions.findOneAsync({ _id: id })
  if (!row) throw new RevisionNotFoundError(id)
  // Through the edit lock, so a restore cannot land inside another caller's
  // read-merge-save window and be overwritten by its stale snapshot.
  return editContent(() => row.data)
}
