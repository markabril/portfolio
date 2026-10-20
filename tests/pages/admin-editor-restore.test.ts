// @vitest-environment nuxt
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import EditorPage from '~/pages/admin/index.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

/*
 * The editor shell wired to the REAL section forms and the REAL history panel.
 * Restore replaces the live content, so what matters here is what the editor
 * shows afterwards: the restored copy after a success (even over unsaved typing),
 * and exactly what it showed before after a failure.
 */
const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }))
mockNuxtImport('navigateTo', () => navigateToMock)

const RESTORED = {
  ...validPortfolio,
  meta: { ...validPortfolio.meta, title: 'Restored title' },
  profile: { ...validPortfolio.profile, name: 'Restored name' },
}

let restoreStatus = 200
let contentStatus = 200
let restoreCalls = 0
let calls: string[] = []
// Held open by a test to keep the restore request in flight.
let restoreGate: Promise<void> | undefined
let putCalls = 0
// When true the restore request fails with no status at all (dropped connection).
let networkDown = false

registerEndpoint('/api/admin/content', {
  method: 'GET',
  handler: () => {
    calls.push('content')
    if (contentStatus !== 200) throw createError({ statusCode: contentStatus, statusMessage: 'stub' })
    return validPortfolio
  },
})
registerEndpoint('/api/admin/revisions', () => {
  calls.push('revisions')
  return [{ id: 'rev-1', savedAt: 1_700_000_000_000 }]
})
registerEndpoint('/api/admin/restore', {
  method: 'POST',
  handler: async () => {
    restoreCalls++
    if (restoreGate) await restoreGate
    if (restoreStatus !== 200) {
      throw createError({
        statusCode: restoreStatus,
        statusMessage: 'stub',
        // Extra fields a careless server might add; the page must show none of them.
        data: restoreStatus === 422
          ? { issues: [{ path: 'meta.url', message: 'Must be a URL', value: 'SECRET-STORED-VALUE' }], stored: { title: 'SECRET-STORED-TITLE' } }
          : undefined,
      })
    }
    return RESTORED
  },
})

registerEndpoint('/api/admin/content', {
  method: 'PUT',
  handler: () => {
    putCalls++
    return validPortfolio
  },
})

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
const mounted: Wrapper[] = []
async function mountEditor() {
  const c = await mountSuspended(EditorPage)
  mounted.push(c)
  await vi.waitFor(() => expect(c.findAll('button.restore')).toHaveLength(1))
  return c
}

const titleInput = (c: Wrapper) => c.find('#meta-title')
const sectionButton = (c: Wrapper, label: string) =>
  c.findAll('.section-nav button').find((b) => b.text() === label)!

async function typeTitle(c: Wrapper, value: string) {
  await titleInput(c).setValue(value)
}
async function clickRestore(c: Wrapper) {
  await c.find('button.restore').trigger('click')
  await vi.waitFor(() => expect(restoreCalls).toBe(1))
}

let confirmMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  restoreStatus = 200
  contentStatus = 200
  restoreCalls = 0
  calls = []
  restoreGate = undefined
  putCalls = 0
  networkDown = false
  const realFetch = globalThis.$fetch
  vi.stubGlobal(
    '$fetch',
    Object.assign(
      ((url: string, opts?: unknown) =>
        networkDown && url === '/api/admin/restore'
          ? Promise.reject(new TypeError('Failed to fetch'))
          : (realFetch as (u: string, o?: unknown) => Promise<unknown>)(url, opts)) as typeof realFetch,
      realFetch,
    ),
  )
  navigateToMock.mockReset()
  confirmMock = vi.fn(() => true)
  vi.stubGlobal('confirm', confirmMock)
})

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  vi.unstubAllGlobals()
})

describe('admin editor: backup and history panel', () => {
  it('is rendered inside the editor body, after the section panel', async () => {
    const c = await mountEditor()
    const body = c.find('.body')
    expect(body.find('.panel').exists()).toBe(true)
    expect(body.find('.tools').exists()).toBe(true)
    const kids = Array.from(body.element.children).map((el) => el.className)
    expect(kids.findIndex((k) => String(k).includes('tools'))).toBeGreaterThan(
      kids.findIndex((k) => String(k).includes('panel')),
    )
  })

  it('loads the content before anything else is requested', async () => {
    await mountEditor()
    expect(calls[0]).toBe('content')
    expect(calls).toContain('revisions')
  })

  it('does not render (or request) the panel when the content could not load', async () => {
    contentStatus = 503
    const c = await mountSuspended(EditorPage)
    mounted.push(c)
    expect(c.find('.load-problem').exists()).toBe(true)
    expect(c.find('.tools').exists()).toBe(false)
    expect(calls).not.toContain('revisions')
  })
})

describe('admin editor: after a restore', () => {
  it('shows the restored content in the section form, replacing the loaded copy', async () => {
    const c = await mountEditor()
    expect((titleInput(c).element as HTMLInputElement).value).toBe(validPortfolio.meta.title)
    await clickRestore(c)
    await vi.waitFor(() => expect((titleInput(c).element as HTMLInputElement).value).toBe('Restored title'))
    await sectionButton(c, 'Profile').trigger('click')
    expect((c.find('#profile-name').element as HTMLInputElement).value).toBe('Restored name')
  })

  it('discards unsaved typing: the form must not keep showing the pre-restore draft', async () => {
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await clickRestore(c)
    await vi.waitFor(() => expect((titleInput(c).element as HTMLInputElement).value).toBe('Restored title'))
  })

  it('clears the unsaved-changes guards, since there is nothing unsaved any more', async () => {
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await clickRestore(c)
    await vi.waitFor(() => expect((titleInput(c).element as HTMLInputElement).value).toBe('Restored title'))
    confirmMock.mockClear()

    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(false)
    await sectionButton(c, 'Profile').trigger('click')
    expect(confirmMock).not.toHaveBeenCalled()
  })

  it('warns about the unsaved typing before replacing it', async () => {
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await clickRestore(c)
    expect(String(confirmMock.mock.calls[0]![0])).toMatch(/unsaved/i)
  })

  it('does not leave an earlier "Saved" notice or stale issues on screen', async () => {
    const c = await mountEditor()
    await clickRestore(c)
    await vi.waitFor(() => expect(c.find('.tools-status').text()).toContain('Restored'))
    expect(c.find('.panel .status').text()).not.toContain('Saved')
    expect(c.find('.issues').exists()).toBe(false)
  })
})

describe('admin editor: a declined or failed restore', () => {
  it('declining changes nothing: no request, and the unsaved typing is still there and still guarded', async () => {
    confirmMock.mockReturnValue(false)
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await c.find('button.restore').trigger('click')
    expect(restoreCalls).toBe(0)
    expect((titleInput(c).element as HTMLInputElement).value).toBe('Half-typed edit')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
  })

  async function expectEditorUntouched(c: Wrapper) {
    await vi.waitFor(() => expect(c.find('.tools-problem').exists()).toBe(true))
    expect((titleInput(c).element as HTMLInputElement).value).toBe('Half-typed edit')
    expect(navigateToMock).not.toHaveBeenCalled()
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    // The form is usable again afterwards, not left frozen.
    expect(c.find('fieldset.sections').attributes('disabled')).toBeUndefined()
    // And the loaded copy underneath is untouched too.
    await sectionButton(c, 'Profile').trigger('click')
    expect((c.find('#profile-name').element as HTMLInputElement).value).toBe(validPortfolio.profile.name)
  }

  for (const status of [400, 404, 422, 500, 503]) {
    it(`a ${status} leaves the editor showing exactly what it showed, typing included, still guarded`, async () => {
      restoreStatus = status
      const c = await mountEditor()
      await typeTitle(c, 'Half-typed edit')
      await clickRestore(c)
      await expectEditorUntouched(c)
    })
  }

  it('a dropped connection (no status at all) leaves the editor exactly as it was too', async () => {
    networkDown = true
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await c.find('button.restore').trigger('click')
    await expectEditorUntouched(c)
    expect(c.find('.tools-problem').text()).toContain('Could not restore')
  })

  it('a 422 does not put stored values on the page', async () => {
    restoreStatus = 422
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await clickRestore(c)
    await expectEditorUntouched(c)
    expect(c.find('.tools-issues').text()).toBe('meta.url: Must be a URL')
    expect(c.html()).not.toContain('SECRET-STORED')
  })

  it('a 401 sends the owner to the sign-in page, like every other admin call', async () => {
    restoreStatus = 401
    const c = await mountEditor()
    await clickRestore(c)
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledWith('/admin/login'))
    expect(navigateToMock).toHaveBeenCalledTimes(1)
  })

  it('a 401 over unsaved typing keeps the owner on the page with their edits, and says they are safe', async () => {
    restoreStatus = 401
    const c = await mountEditor()
    await typeTitle(c, 'Half-typed edit')
    await clickRestore(c)
    await vi.waitFor(() => expect(c.find('.tools-problem').exists()).toBe(true))
    expect(c.find('.tools-problem').text()).toContain('Your edits are still here')
    expect(navigateToMock).not.toHaveBeenCalled()
    expect((titleInput(c).element as HTMLInputElement).value).toBe('Half-typed edit')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
  })
})

describe('admin editor: while a restore is in flight', () => {
  let release!: () => void
  beforeEach(() => {
    restoreGate = new Promise<void>((resolve) => { release = resolve })
  })

  async function startRestore() {
    const c = await mountEditor()
    await c.find('button.restore').trigger('click')
    await vi.waitFor(() => expect(restoreCalls).toBe(1))
    return c
  }

  it('freezes the section forms, so nothing can be typed into content about to be replaced', async () => {
    const c = await startRestore()
    await vi.waitFor(() => expect(c.find('fieldset.sections').attributes('disabled')).toBeDefined())
    // happy-dom does not propagate a fieldset's disabled state to its controls (browsers do),
    // so assert the control sits inside the disabled fieldset.
    expect(titleInput(c).element.closest('fieldset[disabled]')).not.toBeNull()
    release()
    await vi.waitFor(() => expect(c.find('fieldset.sections').attributes('disabled')).toBeUndefined())
    expect(titleInput(c).element.closest('fieldset[disabled]')).toBeNull()
  })

  it('disables Save', async () => {
    const c = await startRestore()
    await vi.waitFor(() => expect(c.find('button.save').attributes('disabled')).toBeDefined())
    release()
    await vi.waitFor(() => expect(c.find('button.save').attributes('disabled')).toBeUndefined())
  })

  it('refuses a submit that reaches the form anyway (Enter in a field): nothing is sent', async () => {
    const c = await startRestore()
    await vi.waitFor(() => expect(c.find('fieldset.sections').attributes('disabled')).toBeDefined())
    await c.find('form').trigger('submit')
    release()
    await vi.waitFor(() => expect((titleInput(c).element as HTMLInputElement).value).toBe('Restored title'))
    expect(putCalls).toBe(0)
  })

  it('ends with the restored content on screen, not a save racing it', async () => {
    const c = await startRestore()
    await c.find('form').trigger('submit')
    release()
    await vi.waitFor(() => expect((titleInput(c).element as HTMLInputElement).value).toBe('Restored title'))
    expect(c.find('.panel .status').text()).not.toContain('Saved')
  })
})

describe('admin editor: navigation while a restore is in flight', () => {
  it('disables the section buttons and Sign out, and neither switches section nor signs out', async () => {
    let release!: () => void
    restoreGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountEditor()
    await typeTitle(c, 'unsaved typing')
    await clickRestore(c)

    const buttons = c.findAll('.section-nav button')
    for (const button of buttons) expect(button.attributes('disabled')).toBeDefined()
    const signOut = c.findAll('button').find((b) => b.text() === 'Sign out')!
    expect(signOut.attributes('disabled')).toBeDefined()

    // And the handlers refuse on their own, with the buttons forced enabled.
    const profile = sectionButton(c, 'Profile')
    profile.element.removeAttribute('disabled')
    signOut.element.removeAttribute('disabled')
    confirmMock.mockClear()
    await profile.trigger('click')
    await signOut.trigger('click')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(titleInput(c).exists()).toBe(true)
    expect(navigateToMock).not.toHaveBeenCalled()

    release()
    await vi.waitFor(() => expect((titleInput(c).element as HTMLInputElement).value).toBe('Restored title'))
    for (const button of c.findAll('.section-nav button')) expect(button.attributes('disabled')).toBeUndefined()
  })
})
