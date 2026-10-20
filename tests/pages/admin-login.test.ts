// @vitest-environment nuxt
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, readBody } from 'h3'
import LoginPage from '~/pages/admin/login.vue'

// Which status the stubbed login route answers with, and what it received.
let respondWith = 200
let received: unknown[] = []
// When set, the stubbed route holds its answer until this resolves, so a test can
// observe the page while a request is in flight.
let gate: Promise<void> | null = null

registerEndpoint('/api/admin/login', {
  method: 'POST',
  handler: async (event) => {
    received.push(await readBody(event))
    if (gate) await gate
    if (respondWith !== 200) {
      throw createError({ statusCode: respondWith, statusMessage: 'stub' })
    }
    return { ok: true }
  },
})

const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }))
mockNuxtImport('navigateTo', () => navigateToMock)

// The stubbed route answers over a real (in-process) request, so wait for the
// button to leave its disabled "sending" state rather than for a fixed tick.
async function submitAndSettle(c: Awaited<ReturnType<typeof mountSuspended>>) {
  await c.find('form').trigger('submit')
  await vi.waitFor(() => {
    expect(c.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
}

async function signIn(password: string) {
  const c = await mountSuspended(LoginPage)
  await c.find('input#admin-password').setValue(password)
  await submitAndSettle(c)
  return c
}

beforeEach(() => {
  respondWith = 200
  received = []
  gate = null
  navigateToMock.mockReset()
  vi.unstubAllGlobals()
})

describe('admin login page markup', () => {
  it('renders a labelled password field and a submit button', async () => {
    const c = await mountSuspended(LoginPage)
    const input = c.find('input#admin-password')
    expect(input.exists()).toBe(true)
    expect(input.attributes('type')).toBe('password')
    // A label bound by `for` is what a screen reader announces.
    expect(c.find('label[for="admin-password"]').exists()).toBe(true)
    expect(c.find('button[type="submit"]').exists()).toBe(true)
  })

  it('does not render the password in the markup', async () => {
    const c = await mountSuspended(LoginPage)
    expect(c.html()).not.toContain('value="')
  })

  it('announces errors politely', async () => {
    const c = await mountSuspended(LoginPage)
    expect(c.find('[aria-live="polite"]').exists()).toBe(true)
  })

  it('shows no error before anything is submitted', async () => {
    const c = await mountSuspended(LoginPage)
    expect(c.find('[aria-live="polite"]').text()).toBe('')
  })

  it('hints the browser to offer the saved password', async () => {
    const c = await mountSuspended(LoginPage)
    expect(c.find('input#admin-password').attributes('autocomplete')).toBe('current-password')
  })
})

describe('admin login page behaviour', () => {
  it('posts the typed password and redirects to /admin on success', async () => {
    const c = await signIn('correct horse')
    expect(received).toEqual([{ password: 'correct horse' }])
    expect(navigateToMock).toHaveBeenCalledTimes(1)
    expect(navigateToMock).toHaveBeenCalledWith('/admin')
    expect(c.find('[aria-live="polite"]').text()).toBe('')
  })

  it('clears the password field after a successful sign-in', async () => {
    const c = await signIn('correct horse')
    expect((c.find('input#admin-password').element as HTMLInputElement).value).toBe('')
  })

  it('shows a generic error and does not redirect on 401', async () => {
    respondWith = 401
    const c = await signIn('wrong')
    expect(c.find('[aria-live="polite"]').text()).toContain('That password was not correct.')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('keeps the typed password on a 401 so it can be corrected', async () => {
    respondWith = 401
    const c = await signIn('wrong')
    expect((c.find('input#admin-password').element as HTMLInputElement).value).toBe('wrong')
  })

  it('tells the visitor to wait 15 minutes on 429', async () => {
    respondWith = 429
    const c = await signIn('anything')
    const text = c.find('[aria-live="polite"]').text()
    expect(text).toContain('15 minutes')
    expect(text).not.toContain('not correct')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('says the server has no admin password on 503, not that the password was wrong', async () => {
    respondWith = 503
    const c = await signIn('anything')
    const text = c.find('[aria-live="polite"]').text()
    expect(text).toContain('not configured')
    expect(text).not.toContain('not correct')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('does not call a 500 a wrong password', async () => {
    respondWith = 500
    const c = await signIn('anything')
    const text = c.find('[aria-live="polite"]').text()
    expect(text).toContain('Sign in failed. The server may be unavailable.')
    expect(text).not.toContain('not correct')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('does not call a network failure (no status at all) a wrong password', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const c = await signIn('anything')
    const text = c.find('[aria-live="polite"]').text()
    expect(text).toContain('Sign in failed. The server may be unavailable.')
    expect(text).not.toContain('not correct')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('reads the status from the ofetch "status"-only error shape', async () => {
    // Newer ofetch puts the code on `status`; `statusCode` is absent.
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue({ status: 401 }))
    const c = await signIn('wrong')
    expect(c.find('[aria-live="polite"]').text()).toContain('That password was not correct.')
  })

  it('also maps 429 from the status-only shape', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue({ status: 429 }))
    const c = await signIn('wrong')
    expect(c.find('[aria-live="polite"]').text()).toContain('15 minutes')
  })

  it('disables the button and says so while the request is in flight', async () => {
    let release!: () => void
    gate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountSuspended(LoginPage)
    await c.find('input#admin-password').setValue('correct horse')
    await c.find('form').trigger('submit')
    const button = c.find('button[type="submit"]')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.text()).toContain('Signing in')
    release()
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledTimes(1))
  })

  it('ignores a second submit while one is in flight', async () => {
    let release!: () => void
    gate = new Promise<void>((resolve) => { release = resolve })
    const c = await mountSuspended(LoginPage)
    await c.find('input#admin-password').setValue('correct horse')
    await c.find('form').trigger('submit')
    await vi.waitFor(() => expect(received).toHaveLength(1))
    await c.find('form').trigger('submit')
    await c.find('form').trigger('submit')
    // Give any (wrongly) started second request time to reach the route.
    await new Promise((resolve) => setTimeout(resolve, 100))
    release()
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledTimes(1))
    expect(received).toHaveLength(1)
  })

  it('keeps the button disabled until navigation has finished', async () => {
    let finishNavigation!: () => void
    navigateToMock.mockReturnValue(new Promise<void>((resolve) => { finishNavigation = resolve }))
    const c = await mountSuspended(LoginPage)
    await c.find('input#admin-password').setValue('correct horse')
    await c.find('form').trigger('submit')
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledTimes(1))
    expect(c.find('button[type="submit"]').attributes('disabled')).toBeDefined()
    // A fast second click during navigation must not post again.
    await c.find('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(received).toHaveLength(1)
    finishNavigation()
    await vi.waitFor(() => {
      expect(c.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
    })
  })

  it('does not report a navigation failure as a wrong password', async () => {
    navigateToMock.mockRejectedValue(new Error('navigation aborted'))
    const c = await signIn('correct horse')
    const text = c.find('[aria-live="polite"]').text()
    // Not "you are signed in": over plain HTTP the Secure cookie is dropped, so a
    // 200 does not guarantee a session.
    expect(text).toContain('Sign in succeeded, but the page could not be opened. Try /admin.')
    expect(text).not.toContain('signed in')
    expect(text).not.toContain('not correct')
  })

  it('re-enables the button after a failure so the visitor can retry', async () => {
    respondWith = 401
    const c = await signIn('wrong')
    expect(c.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('replaces a previous error when the next attempt succeeds', async () => {
    respondWith = 401
    const c = await signIn('wrong')
    expect(c.find('[aria-live="polite"]').text()).not.toBe('')
    respondWith = 200
    await submitAndSettle(c)
    expect(c.find('[aria-live="polite"]').text()).toBe('')
    expect(navigateToMock).toHaveBeenCalledWith('/admin')
  })
})
