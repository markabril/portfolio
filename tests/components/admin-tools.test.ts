// @vitest-environment nuxt
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, readBody } from 'h3'
import AdminTools from '~/components/admin/AdminTools.vue'
import { portfolioSchema } from '~~/schema/portfolio'
import realContent from '~~/portfolio.json'
import { validPortfolio } from '../fixtures/portfolio.fixture'

/*
 * The backup and history panel against stubbed admin endpoints. Restore is
 * destructive (it replaces the live content), so most of what is pinned here is
 * what happens when it is declined, when it fails, and what each failure says.
 */
const REVISIONS = [
  { id: 'rev-1', savedAt: 1_700_000_000_000 },
  { id: 'rev-2', savedAt: 1_600_000_000_000 },
]
const RESTORED = { ...validPortfolio, meta: { ...validPortfolio.meta, title: 'Restored title' } }

let revisionsStatus = 200
let revisionsList: typeof REVISIONS = REVISIONS
let revisionsCalls = 0
let restoreStatus = 200
let restoreIssues: unknown = undefined
let restoreBodies: unknown[] = []
let restoreGate: Promise<void> | undefined
let contentStatus = 200
let contentCalls = 0
// What GET /api/admin/content serves; the round-trip test swaps in portfolio.json.
let servedContent: unknown = validPortfolio
// Held open by a test to keep a request in flight; undefined otherwise.
let revisionsGate: Promise<void> | undefined
let contentGate: Promise<void> | undefined
// Stored values a misbehaving server might send alongside the issues.
let restoreStored: unknown = undefined
// URLs whose request fails with NO status at all, like a dropped connection.
let networkDown = new Set<string>()

registerEndpoint('/api/admin/revisions', async () => {
  revisionsCalls++
  if (revisionsGate) await revisionsGate
  if (revisionsStatus !== 200) throw createError({ statusCode: revisionsStatus, statusMessage: 'stub' })
  return revisionsList
})
registerEndpoint('/api/admin/restore', {
  method: 'POST',
  handler: async (event) => {
    restoreBodies.push(await readBody(event))
    if (restoreGate) await restoreGate
    if (restoreStatus !== 200) {
      throw createError({
        statusCode: restoreStatus,
        statusMessage: 'stub',
        data: restoreIssues === undefined ? undefined : { issues: restoreIssues, stored: restoreStored },
      })
    }
    return RESTORED
  },
})
registerEndpoint('/api/admin/content', {
  method: 'GET',
  handler: async () => {
    contentCalls++
    if (contentGate) await contentGate
    if (contentStatus !== 200) throw createError({ statusCode: contentStatus, statusMessage: 'stub' })
    return servedContent
  },
})

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
const mounted: Wrapper[] = []
async function mountTools(props: { saving?: boolean; dirty?: boolean } = {}) {
  const c = await mountSuspended(AdminTools, { props })
  mounted.push(c)
  // The list loads after mount; wait for it to settle either way.
  // (A request that never reaches the endpoint, like a dropped connection, makes no call.)
  await vi.waitFor(() => expect(revisionsCalls > 0 || networkDown.has('/api/admin/revisions')).toBe(true))
  await vi.waitFor(() => expect(c.find('.revisions-loading').exists()).toBe(false))
  return c
}

const when = (at: number) => new Date(at).toLocaleString()
const restoreButtons = (c: Wrapper) => c.findAll('button.restore')
const alertText = (c: Wrapper) => c.find('[role="alert"]').text()

let confirmMock: ReturnType<typeof vi.fn>
let downloads: { name: string; href: string }[]
let blobs: Blob[]
let originalCreate: typeof URL.createObjectURL
let originalRevoke: typeof URL.revokeObjectURL

beforeEach(() => {
  revisionsStatus = 200
  revisionsList = REVISIONS
  revisionsCalls = 0
  restoreStatus = 200
  restoreIssues = undefined
  restoreBodies = []
  restoreGate = undefined
  contentStatus = 200
  contentCalls = 0
  servedContent = validPortfolio
  revisionsGate = undefined
  contentGate = undefined
  restoreStored = undefined
  networkDown = new Set()
  const realFetch = globalThis.$fetch
  vi.stubGlobal(
    '$fetch',
    Object.assign(
      ((url: string, opts?: unknown) =>
        networkDown.has(url)
          ? Promise.reject(new TypeError('Failed to fetch'))
          : (realFetch as (u: string, o?: unknown) => Promise<unknown>)(url, opts)) as typeof realFetch,
      realFetch,
    ),
  )
  confirmMock = vi.fn(() => true)
  vi.stubGlobal('confirm', confirmMock)

  downloads = []
  blobs = []
  originalCreate = URL.createObjectURL
  originalRevoke = URL.revokeObjectURL
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob)
    return 'blob:stub'
  }) as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, href: this.href })
  })
})

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
})

describe('AdminTools: history', () => {
  it('lists each revision with a readable date, newest first, and a restore control per row', async () => {
    const c = await mountTools()
    const rows = c.findAll('.revision')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain(when(REVISIONS[0]!.savedAt))
    expect(rows[1]!.text()).toContain(when(REVISIONS[1]!.savedAt))
    expect(rows[0]!.text()).toMatch(/\d{4}/)
    expect(restoreButtons(c)).toHaveLength(2)
  })

  it('says so when there are no earlier versions', async () => {
    revisionsList = []
    const c = await mountTools()
    expect(c.findAll('.revision')).toHaveLength(0)
    expect(c.text()).toContain('No earlier versions yet')
  })

  it('gives every restore button a name that says which version it replaces the site with', async () => {
    const c = await mountTools()
    const names = restoreButtons(c).map((b) => b.attributes('aria-label'))
    expect(names[0]).toContain(when(REVISIONS[0]!.savedAt))
    expect(names[1]).toContain(when(REVISIONS[1]!.savedAt))
    expect(names[0]).not.toBe(names[1])
  })

  it('offers an export control with a visible label', async () => {
    const c = await mountTools()
    const button = c.find('button.export')
    expect(button.exists()).toBe(true)
    expect(button.text()).toContain('Export')
  })

  it('does not redirect or alarm on 503 when listing: it says the admin is unavailable', async () => {
    revisionsStatus = 503
    const c = await mountTools()
    expect(alertText(c)).toContain('unavailable')
    expect(alertText(c)).toContain('server log')
    expect(c.emitted('expired')).toBeUndefined()
    // Export is independent of the list and stays available.
    expect(c.find('button.export').exists()).toBe(true)
  })

  it('asks the shell to sign in again on 401 when listing', async () => {
    revisionsStatus = 401
    const c = await mountTools()
    expect(c.emitted('expired')).toHaveLength(1)
  })

  it('shows a generic problem with a retry that recovers on any other failure', async () => {
    revisionsStatus = 500
    const c = await mountTools()
    expect(alertText(c)).toContain('Could not load')
    expect(c.emitted('expired')).toBeUndefined()
    expect(c.findAll('.revision')).toHaveLength(0)

    revisionsStatus = 200
    await c.find('button.revisions-retry').trigger('click')
    await vi.waitFor(() => expect(c.findAll('.revision')).toHaveLength(2))
    expect(c.find('[role="alert"]').exists()).toBe(false)
  })
})

describe('AdminTools: restore', () => {
  it('asks first, naming the version, and does nothing at all when declined', async () => {
    confirmMock.mockReturnValue(false)
    const c = await mountTools()
    await restoreButtons(c)[1]!.trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(String(confirmMock.mock.calls[0]![0])).toContain(when(REVISIONS[1]!.savedAt))
    expect(restoreBodies).toEqual([])
    expect(c.emitted('restored')).toBeUndefined()
    expect(c.text()).not.toContain('Restored')
  })

  it('warns that unsaved edits are lost only when there are some', async () => {
    const clean = await mountTools({ dirty: false })
    await restoreButtons(clean)[0]!.trigger('click')
    expect(String(confirmMock.mock.calls[0]![0])).not.toMatch(/unsaved/i)

    const dirty = await mountTools({ dirty: true })
    await restoreButtons(dirty)[0]!.trigger('click')
    expect(String(confirmMock.mock.calls[1]![0])).toMatch(/unsaved/i)
  })

  it('posts the chosen revision id and hands the restored document to the shell', async () => {
    const c = await mountTools()
    await restoreButtons(c)[1]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    expect(restoreBodies).toEqual([{ id: 'rev-2' }])
    expect(c.emitted('restored')![0]).toEqual([RESTORED])
    expect(c.find('.tools-status').text()).toContain('Restored')
    expect(c.emitted('expired')).toBeUndefined()
  })

  it('refreshes the list after a restore', async () => {
    const c = await mountTools()
    const before = revisionsCalls
    revisionsList = [{ id: 'rev-3', savedAt: 1_800_000_000_000 }, ...REVISIONS]
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.findAll('.revision')).toHaveLength(3))
    expect(revisionsCalls).toBeGreaterThan(before)
  })

  it('still reports success when only the list refresh fails afterwards', async () => {
    const c = await mountTools()
    revisionsStatus = 503
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    expect(c.find('.tools-status').text()).toContain('Restored')
  })

  it('cannot be triggered twice while a restore is in flight', async () => {
    let release!: () => void
    restoreGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(restoreBodies).toHaveLength(1))
    expect(restoreButtons(c).every((b) => b.attributes('disabled') !== undefined)).toBe(true)
    await restoreButtons(c)[1]!.trigger('click')
    release()
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    expect(restoreBodies).toHaveLength(1)
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(restoreButtons(c).every((b) => b.attributes('disabled') === undefined)).toBe(true)
  })

  it('refuses a second restore even if the disabled attribute is bypassed', async () => {
    let release!: () => void
    restoreGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(restoreBodies).toHaveLength(1))
    // A click that reaches the handler anyway (assistive tech, a stale event).
    const second = restoreButtons(c)[1]!
    second.element.removeAttribute('disabled')
    await second.trigger('click')
    release()
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(restoreBodies).toHaveLength(1)
  })

  it('refuses to restore while the editor is saving even if the disabled attribute is bypassed', async () => {
    const c = await mountTools({ saving: true })
    const button = restoreButtons(c)[0]!
    button.element.removeAttribute('disabled')
    await button.trigger('click')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(restoreBodies).toEqual([])
  })

  it('is unavailable while the editor is saving', async () => {
    const c = await mountTools({ saving: true })
    expect(restoreButtons(c).every((b) => b.attributes('disabled') !== undefined)).toBe(true)
    await restoreButtons(c)[0]!.trigger('click')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(restoreBodies).toEqual([])
  })
})

describe('AdminTools: a failed restore', () => {
  async function failWith(status: number, issues?: unknown) {
    restoreStatus = status
    restoreIssues = issues
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(restoreBodies).toHaveLength(1))
    return c
  }

  it('never hands anything to the shell, so the editor keeps what it showed', async () => {
    for (const status of [400, 401, 404, 422, 500, 503]) {
      restoreBodies = []
      const c = await failWith(status, status === 422 ? [{ path: 'meta.url', message: 'Must be a URL' }] : undefined)
      await vi.waitFor(() => expect(c.find('.tools-status').text()).not.toContain('Restoring'))
      expect(c.emitted('restored'), `status ${status}`).toBeUndefined()
      expect(c.find('.tools-status').text(), `status ${status}`).not.toContain('Restored')
      // The control is usable again so the owner can retry or pick another version.
      expect(restoreButtons(c).every((b) => b.attributes('disabled') === undefined)).toBe(true)
    }
  })

  it('404: says the version no longer exists, and refreshes the list', async () => {
    restoreStatus = 404
    const c = await mountTools()
    expect(c.findAll('.revision')).toHaveLength(2)
    // By the time the owner clicks, the first version has been dropped server-side.
    revisionsList = [REVISIONS[1]!]
    const before = revisionsCalls
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    const text = alertText(c)
    expect(text).toContain('no longer exists')
    expect(text).not.toContain('content rules')
    await vi.waitFor(() => expect(c.findAll('.revision')).toHaveLength(1))
    expect(revisionsCalls).toBeGreaterThan(before)
    expect(c.emitted('expired')).toBeUndefined()
  })

  it('422: says the version no longer meets the content rules and lists the issues', async () => {
    const c = await failWith(422, [
      { path: 'projects.0.url', message: 'Must be a URL' },
      { path: '', message: 'project slugs must be unique' },
    ])
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    const text = c.find('.tools-problem').text()
    expect(text).toContain('content rules')
    expect(text).not.toContain('no longer exists')
    const items = c.findAll('.tools-issues li').map((li) => li.text())
    expect(items).toEqual(['projects.0.url: Must be a URL', 'project slugs must be unique'])
  })

  it('503: says the admin is unavailable and points at the server log, without redirecting', async () => {
    const c = await failWith(503)
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('unavailable')
    expect(alertText(c)).toContain('server log')
    expect(c.emitted('expired')).toBeUndefined()
  })

  it('401: asks the shell to sign in again', async () => {
    const c = await failWith(401)
    await vi.waitFor(() => expect(c.emitted('expired')).toHaveLength(1))
    expect(alertText(c)).toContain('session')
  })

  it('400: reports an editor fault rather than blaming the owner', async () => {
    const c = await failWith(400)
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('editor')
  })

  it('anything else: a generic message that says nothing was changed', async () => {
    const c = await failWith(500)
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('Could not restore')
    expect(alertText(c)).toContain('Nothing was changed')
  })

  it('clears the previous problem once a later restore succeeds', async () => {
    const c = await failWith(404)
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    restoreStatus = 200
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    expect(c.find('[role="alert"]').exists()).toBe(false)
  })
})

describe('AdminTools: export', () => {
  const blobText = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })

  async function exportNow(c: Wrapper) {
    await c.find('button.export').trigger('click')
    await vi.waitFor(() => expect(contentCalls).toBeGreaterThan(0))
  }

  it('downloads a file named portfolio.json', async () => {
    const c = await mountTools()
    await exportNow(c)
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0]).toEqual({ name: 'portfolio.json', href: 'blob:stub' })
    expect(blobs[0]!.type).toContain('application/json')
  })

  it('round-trips: the file it writes loads as portfolio.json would and passes the schema', async () => {
    // Serve the REAL seed file's content, export it, and read the result back
    // the way the seed is read: as JSON, then through the schema.
    servedContent = JSON.parse(JSON.stringify(realContent))
    const c = await mountTools()
    await exportNow(c)
    await vi.waitFor(() => expect(blobs).toHaveLength(1))
    const text = await blobText(blobs[0]!)

    // Same document as the file on disk. (Not the same bytes: the seed is hand
    // laid out with short objects on one line, which no serializer reproduces.)
    const onDisk = JSON.parse(readFileSync(join(process.cwd(), 'portfolio.json'), 'utf8'))
    const reloaded = JSON.parse(text)
    expect(reloaded).toEqual(onDisk)
    expect(portfolioSchema.safeParse(reloaded).success).toBe(true)

    // The agreed format: two-space indent, exactly one trailing newline.
    expect(text).toBe(`${JSON.stringify(onDisk, null, 2)}\n`)
    expect(text.endsWith('}\n')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(false)
    expect(text).toContain('\n  "meta": {')
    // Key order is the file's own, so a committed export diffs cleanly.
    expect(Object.keys(reloaded)).toEqual(Object.keys(onDisk))
  })

  it('exports the whole document, not a section, and re-validates as the same content', async () => {
    const c = await mountTools()
    await exportNow(c)
    await vi.waitFor(() => expect(blobs).toHaveLength(1))
    const parsed = portfolioSchema.parse(JSON.parse(await blobText(blobs[0]!)))
    expect(parsed).toEqual(portfolioSchema.parse(validPortfolio))
  })

  it('exports what the server holds now, fetched at click time', async () => {
    const c = await mountTools()
    servedContent = RESTORED
    await exportNow(c)
    await vi.waitFor(() => expect(blobs).toHaveLength(1))
    expect(JSON.parse(await blobText(blobs[0]!)).meta.title).toBe('Restored title')
  })

  it('downloads nothing and explains when the content cannot be read (503)', async () => {
    contentStatus = 503
    const c = await mountTools()
    await exportNow(c)
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('unavailable')
    expect(alertText(c)).toContain('Nothing was exported')
    expect(downloads).toEqual([])
    expect(blobs).toEqual([])
  })

  it('downloads nothing and asks the shell to sign in again on 401', async () => {
    contentStatus = 401
    const c = await mountTools()
    await exportNow(c)
    await vi.waitFor(() => expect(c.emitted('expired')).toHaveLength(1))
    expect(downloads).toEqual([])
  })

  it('downloads nothing and says so on any other failure', async () => {
    contentStatus = 500
    const c = await mountTools()
    await exportNow(c)
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('Could not export')
    expect(downloads).toEqual([])
  })
})

describe('AdminTools: what a history entry is called', () => {
  it('the confirm describes the version that was live BEFORE the date, never "saved on"', async () => {
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    const text = String(confirmMock.mock.calls[0]![0])
    expect(text).toContain(`the version that was live before ${when(REVISIONS[0]!.savedAt)}`)
    expect(text).not.toMatch(/saved on/i)
  })

  it('the confirm says the restore can be undone, and how', async () => {
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    const text = String(confirmMock.mock.calls[0]![0])
    expect(text).toMatch(/undo/i)
    expect(text).toMatch(/kept in the list/i)
  })

  it('the success notice uses the same wording and says it can be undone', async () => {
    const c = await mountTools()
    await restoreButtons(c)[1]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    const text = c.find('.tools-status').text()
    expect(text).toContain(`the version that was live before ${when(REVISIONS[1]!.savedAt)}`)
    expect(text).toMatch(/undo/i)
    expect(text).not.toMatch(/saved on/i)
  })

  it('no label, heading or accessible name anywhere claims a version was "saved on" a date', async () => {
    const c = await mountTools()
    expect(c.text()).not.toMatch(/saved on/i)
    expect(c.text()).not.toMatch(/recent saves/i)
    for (const row of c.findAll('.revision')) expect(row.text()).toMatch(/^Before /)
    for (const b of restoreButtons(c)) {
      expect(b.attributes('aria-label')).toContain('live before')
      expect(b.attributes('aria-label')).not.toMatch(/saved on/i)
    }
  })
})

describe('AdminTools: telling the shell a restore is in flight', () => {
  it('reports true while the request runs and false when it ends', async () => {
    let release!: () => void
    restoreGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restoring')).toEqual([[true]]))
    release()
    await vi.waitFor(() => expect(c.emitted('restoring')).toEqual([[true], [false]]))
  })

  it('also reports false when the restore fails', async () => {
    restoreStatus = 500
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restoring')).toEqual([[true], [false]]))
  })

  it('never reports anything when the confirmation is declined', async () => {
    confirmMock.mockReturnValue(false)
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    expect(c.emitted('restoring')).toBeUndefined()
  })
})

describe('AdminTools: refreshing the list keeps it on screen', () => {
  it('does not unmount the rows while the list is reloading', async () => {
    const c = await mountTools()
    const before = c.findAll('.revision').map((r) => r.element)
    let release!: () => void
    revisionsGate = new Promise<void>((resolve) => { release = resolve })
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    // The restore is done and the list request is now held open.
    await vi.waitFor(() => expect(revisionsCalls).toBeGreaterThan(1))
    expect(c.findAll('.revision').map((r) => r.element)).toEqual(before)
    expect(c.find('.revisions-loading').exists()).toBe(false)
    release()
    await vi.waitFor(() => expect(c.find('.revisions-loading').exists()).toBe(false))
  })

  it('keeps keyboard focus on the Restore button that was used', async () => {
    const c = await mountSuspended(AdminTools, { attachTo: document.body })
    mounted.push(c)
    await vi.waitFor(() => expect(c.findAll('.revision')).toHaveLength(2))
    const button = restoreButtons(c)[1]!.element as HTMLButtonElement
    button.focus()
    expect(document.activeElement).toBe(button)
    await restoreButtons(c)[1]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    await vi.waitFor(() => expect(revisionsCalls).toBeGreaterThan(1))
    expect(restoreButtons(c)[1]!.element).toBe(button)
    expect(document.activeElement).toBe(button)
  })

  it('keeps the list when a refresh fails, and says why', async () => {
    const c = await mountTools()
    revisionsStatus = 503
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('restored')).toHaveLength(1))
    await vi.waitFor(() => expect(c.find('.revisions-retry').exists()).toBe(true))
    expect(c.findAll('.revision')).toHaveLength(2)
  })
})

describe('AdminTools: a dropped connection (no status at all)', () => {
  it('restore: says nothing was changed, hands nothing to the shell, and can be retried', async () => {
    networkDown.add('/api/admin/restore')
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('Could not restore')
    expect(alertText(c)).toContain('Nothing was changed')
    expect(c.emitted('restored')).toBeUndefined()
    expect(c.emitted('expired')).toBeUndefined()
    expect(restoreButtons(c).every((b) => b.attributes('disabled') === undefined)).toBe(true)
    expect(c.emitted('restoring')).toEqual([[true], [false]])
  })

  it('export: downloads nothing and says so', async () => {
    networkDown.add('/api/admin/content')
    const c = await mountTools()
    await c.find('button.export').trigger('click')
    await vi.waitFor(() => expect(c.find('[role="alert"]').exists()).toBe(true))
    expect(alertText(c)).toContain('Could not export')
    expect(downloads).toEqual([])
    expect(blobs).toEqual([])
  })

  it('list: shows a retry that recovers once the connection is back', async () => {
    networkDown.add('/api/admin/revisions')
    const c = await mountTools()
    expect(alertText(c)).toContain('Could not load')
    networkDown.clear()
    await c.find('button.revisions-retry').trigger('click')
    await vi.waitFor(() => expect(c.findAll('.revision')).toHaveLength(2))
  })
})

describe('AdminTools: a 401 over unsaved typing', () => {
  it('tells the owner their edits are safe and how to carry on', async () => {
    restoreStatus = 401
    const c = await mountTools({ dirty: true })
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('expired')).toHaveLength(1))
    expect(alertText(c)).toContain('Your edits are still here')
    expect(alertText(c)).toContain('another tab')
  })

  it('does not claim that when there is nothing unsaved', async () => {
    restoreStatus = 401
    const c = await mountTools({ dirty: false })
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.emitted('expired')).toHaveLength(1))
    expect(alertText(c)).not.toContain('edits are still here')
  })

  it('uses the same wording for a 401 on export and on the list', async () => {
    contentStatus = 401
    const c = await mountTools({ dirty: true })
    await c.find('button.export').trigger('click')
    await vi.waitFor(() => expect(c.emitted('expired')).toHaveLength(1))
    expect(alertText(c)).toContain('Your edits are still here')

    revisionsStatus = 401
    const d = await mountTools({ dirty: true })
    expect(alertText(d)).toContain('Your edits are still here')
  })
})

describe('AdminTools: never shows what the server stored', () => {
  it('a 422 renders only the issue paths and messages, not stored values sent alongside', async () => {
    restoreStatus = 422
    restoreIssues = [{ path: 'meta.url', message: 'Must be a URL', value: 'SECRET-STORED-VALUE' }]
    restoreStored = { meta: { title: 'SECRET-STORED-TITLE' } }
    const c = await mountTools()
    await restoreButtons(c)[0]!.trigger('click')
    await vi.waitFor(() => expect(c.find('.tools-issues').exists()).toBe(true))
    expect(c.findAll('.tools-issues li').map((li) => li.text())).toEqual(['meta.url: Must be a URL'])
    expect(c.html()).not.toContain('SECRET-STORED')
  })
})

describe('AdminTools: export re-entry', () => {
  it('a second export while one is running is refused even if the disabled attribute is bypassed', async () => {
    let release!: () => void
    contentGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountTools()
    const button = c.find('button.export')
    await button.trigger('click')
    await vi.waitFor(() => expect(contentCalls).toBe(1))
    expect(button.attributes('disabled')).toBeDefined()
    button.element.removeAttribute('disabled')
    await button.trigger('click')
    release()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(contentCalls).toBe(1)
    expect(blobs).toHaveLength(1)
  })
})
