// @vitest-environment nuxt
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockComponent, mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, readBody } from 'h3'
import EditorPage from '~/pages/admin/index.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

/*
 * These tests exercise the SHELL's contract with the section forms (`:model` in,
 * `change` / `save` out), so Site & SEO and Profile are replaced here by tiny
 * stand-ins that honour that contract. The real forms are covered in
 * tests/components/admin-sections.test.ts and admin-editor-sections.test.ts.
 * The stand-ins live in this test file only; nothing in app/ is stubbed.
 *
 * mockComponent is what swaps them in: the real components exist in the Nuxt
 * registry, so the template compiles to direct imports that mockComponent
 * intercepts (a mount-time `global.components` option would not apply).
 */
const stubs = await vi.hoisted(async () => {
  const { defineComponent, h } = await import('vue')
  const Meta = defineComponent({
    props: { model: { type: Object, required: true } },
    emits: ['change', 'save'],
    setup(props, { emit }) {
      return () =>
        h('div', { class: 'stub-meta' }, [
          h('span', { class: 'stub-title' }, (props.model as { title: string }).title),
          h('button', { class: 'stub-change', onClick: () => emit('change') }, 'edit'),
          h(
            'button',
            {
              class: 'stub-save',
              onClick: () => emit('save', { ...(props.model as object), title: 'Edited title' }),
            },
            'save',
          ),
        ])
    },
  })
  const Profile = defineComponent({
    props: { model: { type: Object, required: true } },
    emits: ['change', 'save'],
    setup(props) {
      return () => h('div', { class: 'stub-profile' }, (props.model as { name: string }).name)
    },
  })
  return { Meta, Profile }
})
mockComponent('AdminSectionMeta', () => stubs.Meta)
mockComponent('AdminSectionProfile', () => stubs.Profile)

const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }))
mockNuxtImport('navigateTo', () => navigateToMock)

// What the stubbed endpoints do on the next request.
let getStatus = 200
let putStatus = 200
let putIssues: unknown = undefined
let putReturns: unknown = undefined
let putReceived: unknown[] = []
// When set, the PUT handler waits for it, so a test can edit while a save is in flight.
let putGate: Promise<void> | undefined
let logoutCalls = 0
let logoutStatus = 200

// The history panel lists revisions on mount; these tests are not about it.
let revisionList: { id: string; savedAt: number }[] = []
let restoreGate: Promise<void> | undefined
registerEndpoint('/api/admin/revisions', () => revisionList)
registerEndpoint('/api/admin/restore', {
  method: 'POST',
  handler: async () => {
    if (restoreGate) await restoreGate
    return validPortfolio
  },
})
registerEndpoint('/api/admin/content', {
  method: 'GET',
  handler: () => {
    if (getStatus !== 200) throw createError({ statusCode: getStatus, statusMessage: 'stub' })
    return validPortfolio
  },
})
registerEndpoint('/api/admin/content', {
  method: 'PUT',
  handler: async (event) => {
    putReceived.push(await readBody(event))
    if (putGate) await putGate
    if (putStatus !== 200) {
      throw createError({
        statusCode: putStatus,
        statusMessage: 'stub',
        data: putIssues === undefined ? undefined : { issues: putIssues },
      })
    }
    return putReturns ?? validPortfolio
  },
})
registerEndpoint('/api/admin/logout', {
  method: 'POST',
  handler: () => {
    logoutCalls++
    if (logoutStatus !== 200) throw createError({ statusCode: logoutStatus, statusMessage: 'stub' })
    return { ok: true }
  },
})

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
const mounted: Wrapper[] = []
async function mountEditor() {
  const c = await mountSuspended(EditorPage)
  mounted.push(c)
  return c
}
const status = (c: Wrapper) => c.find('.status').text()
const alertText = (c: Wrapper) => c.find('[role="alert"]').text()
const signOutButton = (c: Wrapper) => c.findAll('button').find((b) => b.text() === 'Sign out')!

async function clickSave(c: Wrapper) {
  await c.find('.stub-save').trigger('click')
  await vi.waitFor(() => {
    expect(putReceived.length).toBeGreaterThan(0)
    expect(status(c)).not.toContain('Saving')
  })
}

let confirmMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  getStatus = 200
  putStatus = 200
  putIssues = undefined
  putReturns = undefined
  putReceived = []
  putGate = undefined
  logoutCalls = 0
  logoutStatus = 200
  navigateToMock.mockReset()
  revisionList = []
  restoreGate = undefined
  confirmMock = vi.fn(() => true)
  vi.stubGlobal('confirm', confirmMock)
})

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  vi.unstubAllGlobals()
})

describe('admin editor: loading', () => {
  it('sends the visitor to the sign-in page on 401', async () => {
    getStatus = 401
    await mountEditor()
    expect(navigateToMock).toHaveBeenCalledTimes(1)
    expect(navigateToMock).toHaveBeenCalledWith('/admin/login')
  })

  it('does NOT redirect on 503: it says the admin is unavailable and points at the server log', async () => {
    getStatus = 503
    const c = await mountEditor()
    expect(navigateToMock).not.toHaveBeenCalled()
    const text = alertText(c)
    expect(text).toContain('unavailable')
    expect(text).toContain('server log')
    // The shell is still on screen, so the owner can sign out or retry.
    expect(c.text()).toContain('Sign out')
  })

  it('does not redirect on any other failure and offers a retry that recovers', async () => {
    getStatus = 500
    const c = await mountEditor()
    expect(navigateToMock).not.toHaveBeenCalled()
    expect(alertText(c)).toContain('Could not load')
    expect(c.find('.stub-meta').exists()).toBe(false)

    getStatus = 200
    await c.find('button.retry').trigger('click')
    await vi.waitFor(() => expect(c.find('.stub-meta').exists()).toBe(true))
    expect(c.find('[role="alert"]').exists()).toBe(false)
    expect(c.find('.stub-title').text()).toBe(validPortfolio.meta.title)
  })

  it('shows no error alert when the content loads', async () => {
    const c = await mountEditor()
    expect(c.find('[role="alert"]').exists()).toBe(false)
    expect(c.find('.stub-title').text()).toBe(validPortfolio.meta.title)
  })
})

describe('admin editor: sign out', () => {
  it('posts to logout and then goes to the sign-in page', async () => {
    const c = await mountEditor()
    await signOutButton(c).trigger('click')
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledWith('/admin/login'))
    expect(logoutCalls).toBe(1)
  })

  it('stays put and says so when the logout request fails', async () => {
    logoutStatus = 503
    const c = await mountEditor()
    await signOutButton(c).trigger('click')
    await vi.waitFor(() => expect(alertText(c)).toContain('sign out'))
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('asks before signing out over unsaved changes, and does nothing if declined', async () => {
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    confirmMock.mockReturnValue(false)
    await signOutButton(c).trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(logoutCalls).toBe(0)
    expect(navigateToMock).not.toHaveBeenCalled()
  })
})

describe('admin editor: saving', () => {
  it('sends { section, value } to PUT /api/admin/content', async () => {
    const c = await mountEditor()
    await clickSave(c)
    expect(putReceived).toEqual([
      { section: 'meta', value: { ...validPortfolio.meta, title: 'Edited title' } },
    ])
  })

  it('replaces local state with whatever the server returns, not what was sent', async () => {
    // The server normalised the title; the editor must show the server's copy.
    putReturns = { ...validPortfolio, meta: { ...validPortfolio.meta, title: 'Server normalised' } }
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.stub-title').text()).toBe('Server normalised'))
    expect(status(c)).toContain('Saved')
  })

  it('shows 422 field issues against their paths and does not claim success', async () => {
    putStatus = 422
    putIssues = [
      { path: 'profile.socials.0.url', message: 'Must be a URL' },
      { path: 'meta.title', message: 'Required' },
    ]
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    const items = c.findAll('.issues li').map((li) => li.text())
    expect(items).toEqual(['profile.socials.0.url: Must be a URL', 'meta.title: Required'])
    expect(status(c)).not.toContain('Saved')
    // Local state is untouched by a rejected save.
    expect(c.find('.stub-title').text()).toBe(validPortfolio.meta.title)
  })

  it("on 401 keeps the page (and the owner's edits) and says the session expired", async () => {
    putStatus = 401
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    expect(c.find('.issues').text()).toContain('session')
    expect(navigateToMock).not.toHaveBeenCalled()
    expect(c.find('.stub-meta').exists()).toBe(true)
  })

  it('on 503 says the admin is unavailable, not that the input was wrong', async () => {
    putStatus = 503
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    const text = c.find('.issues').text()
    expect(text).toContain('unavailable')
    expect(text).toContain('server log')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('on 400 reports an editor fault rather than blaming the input', async () => {
    putStatus = 400
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    expect(c.find('.issues').text()).toContain('editor')
  })

  it('falls back to a generic message for an unexpected failure', async () => {
    putStatus = 500
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    expect(c.find('.issues').text()).toContain('Could not save')
  })

  it('clears the previous issues when the next save succeeds', async () => {
    putStatus = 422
    putIssues = [{ path: 'meta.title', message: 'Required' }]
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    putStatus = 200
    putReceived = []
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(false))
    expect(status(c)).toContain('Saved')
  })

  it('hides the Saved notice again as soon as the owner edits something', async () => {
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(status(c)).toContain('Saved'))
    await c.find('.stub-change').trigger('click')
    expect(status(c)).not.toContain('Saved')
  })
})

describe('admin editor: unsaved changes', () => {
  const profileButton = (c: Wrapper) =>
    c.findAll('.section-nav button').find((b) => b.text() === 'Profile')!

  it('switches section without asking when nothing has changed', async () => {
    const c = await mountEditor()
    await profileButton(c).trigger('click')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(c.find('.stub-profile').exists()).toBe(true)
    expect(profileButton(c).attributes('aria-current')).toBe('true')
  })

  it('hands the Profile section content.profile, not another part of the document', async () => {
    const c = await mountEditor()
    await profileButton(c).trigger('click')
    expect(c.find('.stub-profile').text()).toBe(validPortfolio.profile.name)
    expect(validPortfolio.profile.name).not.toBe(validPortfolio.meta.title)
  })

  it('asks before leaving a dirty section and stays put when declined', async () => {
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    confirmMock.mockReturnValue(false)
    await profileButton(c).trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(c.find('.stub-meta').exists()).toBe(true)
    expect(c.find('.stub-profile').exists()).toBe(false)
  })

  it('switches when confirmed, and does not ask again for the next section', async () => {
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    await profileButton(c).trigger('click')
    expect(c.find('.stub-profile').exists()).toBe(true)
    const metaButton = c.findAll('.section-nav button').find((b) => b.text() === 'Site & SEO')!
    await metaButton.trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
  })

  it('a successful save clears the dirty state', async () => {
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    await clickSave(c)
    await vi.waitFor(() => expect(status(c)).toContain('Saved'))
    await profileButton(c).trigger('click')
    expect(confirmMock).not.toHaveBeenCalled()
  })

  it('keeps the dirty state when the owner edits again while a save is in flight', async () => {
    let release!: () => void
    putGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    await c.find('.stub-save').trigger('click')
    // The request has reached the server and is waiting on the gate.
    await vi.waitFor(() => expect(putReceived.length).toBe(1))
    expect(status(c)).toContain('Saving')
    await c.find('.stub-change').trigger('click')
    release()
    await vi.waitFor(() => expect(status(c)).not.toContain('Saving'))

    // The edit made mid-save is not covered by that save, so it must still be guarded.
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    confirmMock.mockReturnValue(false)
    await profileButton(c).trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(c.find('.stub-meta').exists()).toBe(true)
    expect(c.find('.stub-profile').exists()).toBe(false)
  })

  it('a rejected save keeps the dirty state', async () => {
    putStatus = 422
    putIssues = [{ path: 'meta.title', message: 'Required' }]
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    await profileButton(c).trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
  })

  it('clears stale issues when moving to another section', async () => {
    putStatus = 422
    putIssues = [{ path: 'meta.title', message: 'Required' }]
    const c = await mountEditor()
    await clickSave(c)
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    await profileButton(c).trigger('click')
    expect(c.find('.issues').exists()).toBe(false)
  })

  it('asks the browser to confirm closing the tab only while there are unsaved changes', async () => {
    const c = await mountEditor()
    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    await c.find('.stub-change').trigger('click')
    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
  })

  it('stops listening for beforeunload once the editor is gone', async () => {
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    c.unmount()
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('admin editor: a restore in flight', () => {
  it('drops a save the sections emit anyway: the shell itself refuses while restoring', async () => {
    revisionList = [{ id: 'rev-1', savedAt: 1_700_000_000_000 }]
    let release!: () => void
    restoreGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountEditor()
    await vi.waitFor(() => expect(c.findAll('button.restore')).toHaveLength(1))
    await c.find('button.restore').trigger('click')
    await vi.waitFor(() => expect(c.find('.tools-status').text()).toContain('Restoring'))
    // A section that emits save regardless of its props (the stub does).
    await c.find('.stub-save').trigger('click')
    release()
    await vi.waitFor(() => expect(c.find('.tools-status').text()).toContain('Restored'))
    expect(putReceived).toEqual([])
  })
})

describe('admin editor: while a save is in flight', () => {
  const profileButton = (c: Wrapper) =>
    c.findAll('.section-nav button').find((b) => b.text() === 'Profile')!
  const navButtons = (c: Wrapper) => c.findAll('.section-nav button')

  // Starts a save that the server holds open, with unsaved typing behind it.
  async function saveInFlight() {
    let release!: () => void
    putGate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountEditor()
    await c.find('.stub-change').trigger('click')
    await c.find('.stub-save').trigger('click')
    await vi.waitFor(() => expect(putReceived.length).toBe(1))
    expect(status(c)).toContain('Saving')
    return { c, release }
  }

  // A disabled button is the visible half of the guard; the handler's own early
  // return is the half that still holds if the button is ever enabled. Removing
  // the attribute and clicking exercises the handler on its own.
  const clickPastDisabled = async (button: ReturnType<typeof signOutButton>) => {
    button.element.removeAttribute('disabled')
    await button.trigger('click')
  }

  it('disables every section button and Sign out, and enables them again afterwards', async () => {
    const { c, release } = await saveInFlight()
    expect(navButtons(c)).toHaveLength(10)
    for (const button of navButtons(c)) expect(button.attributes('disabled')).toBeDefined()
    expect(signOutButton(c).attributes('disabled')).toBeDefined()

    release()
    await vi.waitFor(() => expect(status(c)).not.toContain('Saving'))
    for (const button of navButtons(c)) expect(button.attributes('disabled')).toBeUndefined()
    expect(signOutButton(c).attributes('disabled')).toBeUndefined()
  })

  it('does not switch section, and does not show the unsaved-changes prompt', async () => {
    const { c, release } = await saveInFlight()
    await profileButton(c).trigger('click')
    await clickPastDisabled(profileButton(c))

    // The prompt would say the work is unsaved when it is being saved; confirming
    // it would unmount the section and destroy the draft a failed save needs.
    expect(confirmMock).not.toHaveBeenCalled()
    expect(c.find('.stub-meta').exists()).toBe(true)
    expect(c.find('.stub-profile').exists()).toBe(false)
    release()
    await vi.waitFor(() => expect(status(c)).not.toContain('Saving'))
  })

  it('does not sign out, so the logout cannot revoke the session under the save', async () => {
    const { c, release } = await saveInFlight()
    await signOutButton(c).trigger('click')
    await clickPastDisabled(signOutButton(c))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(logoutCalls).toBe(0)
    expect(navigateToMock).not.toHaveBeenCalled()
    release()
    await vi.waitFor(() => expect(status(c)).not.toContain('Saving'))
  })

  it('keeps the draft when the save fails, because the section could not be left', async () => {
    putStatus = 422
    putIssues = [{ path: 'meta.title', message: 'Required' }]
    const { c, release } = await saveInFlight()
    await clickPastDisabled(profileButton(c))
    release()
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))
    expect(c.find('.stub-meta').exists()).toBe(true)
    // Still guarded: the edit was never saved.
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
  })

  it('allows switching again once the save has finished', async () => {
    const { c, release } = await saveInFlight()
    release()
    await vi.waitFor(() => expect(status(c)).not.toContain('Saving'))
    await profileButton(c).trigger('click')
    expect(c.find('.stub-profile').exists()).toBe(true)
  })

  it('does not say the site is up to date when an edit was made mid-save', async () => {
    const { c, release } = await saveInFlight()
    await c.find('.stub-change').trigger('click')
    release()
    await vi.waitFor(() => expect(status(c)).not.toContain('Saving'))
    expect(status(c)).not.toContain('Saved')
  })
})
