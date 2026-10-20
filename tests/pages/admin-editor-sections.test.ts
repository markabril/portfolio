// @vitest-environment nuxt
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, readBody } from 'h3'
import EditorPage from '~/pages/admin/index.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

/*
 * The editor shell wired to the REAL section components (no stand-ins): picking
 * a section renders its form, and the form is handed that section's slice of the
 * document. A wrong `:model` binding in the shell fails here.
 */
let putStatus = 200
let lastPut: { section: string; value: unknown } | null = null
// Lets a test hold a save in flight, count the requests, and choose the server copy.
let putGate: Promise<void> | undefined
let putCount = 0
let putReturns: unknown
// The history panel lists revisions on mount; these tests are not about it.
registerEndpoint('/api/admin/revisions', () => [])
registerEndpoint('/api/admin/content', { method: 'GET', handler: () => validPortfolio })
registerEndpoint('/api/admin/content', {
  method: 'PUT',
  handler: async (event) => {
    lastPut = await readBody(event)
    putCount++
    if (putGate) await putGate
    if (putStatus !== 200) {
      throw createError({
        statusCode: putStatus,
        statusMessage: 'stub',
        data: { issues: [{ path: 'meta.url', message: 'Must be a URL' }] },
      })
    }
    return putReturns ?? validPortfolio
  },
})

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
const mounted: Wrapper[] = []
afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  putStatus = 200
  lastPut = null
  putGate = undefined
  putCount = 0
  putReturns = undefined
  vi.unstubAllGlobals()
})

async function open(label: string) {
  const c = await mountSuspended(EditorPage)
  mounted.push(c)
  if (label !== 'Site & SEO') {
    await c.findAll('.section-nav button').find((b) => b.text() === label)!.trigger('click')
  }
  return c
}
const value = (c: Wrapper, selector: string) => (c.find(selector).element as HTMLInputElement).value

describe('admin editor renders each simple section with its own slice', () => {
  it('Site & SEO gets content.meta', async () => {
    const c = await open('Site & SEO')
    expect(value(c, '#meta-title')).toBe(validPortfolio.meta.title)
    expect(value(c, '#meta-url')).toBe(validPortfolio.meta.url)
  })

  it('Profile gets content.profile', async () => {
    const c = await open('Profile')
    expect(c.find('#meta-title').exists()).toBe(false)
    expect(value(c, '#profile-name')).toBe(validPortfolio.profile.name)
    expect(value(c, '#profile-role')).toBe(validPortfolio.profile.role)
    expect(c.findAll('.social-row')).toHaveLength(validPortfolio.profile.socials.length)
  })

  it('About gets content.about', async () => {
    const c = await open('About')
    expect(value(c, '#about-heading')).toBe(validPortfolio.about.heading)
    expect(value(c, '#about-body')).toBe(validPortfolio.about.body)
    expect(c.findAll('.highlight-row')).toHaveLength(validPortfolio.about.highlights.length)
  })

  it('Contact gets content.contact', async () => {
    const c = await open('Contact')
    expect(value(c, '#contact-heading')).toBe(validPortfolio.contact.heading)
    expect(value(c, '#contact-email')).toBe(validPortfolio.contact.email)
    // About also has a heading: prove this is the contact one.
    expect(validPortfolio.contact.heading).not.toBe(validPortfolio.about.heading)
  })

  it('Theme gets content.theme, each colour in its own input', async () => {
    const c = await open('Theme')
    expect(value(c, '#theme-accent')).toBe(validPortfolio.theme.accent)
    expect(value(c, '#theme-accent-alt')).toBe(validPortfolio.theme.accentAlt)
  })
})

describe('admin editor with real section forms', () => {
  it('a rejected save leaves the owner\'s typing on screen, shows the issues, and stays dirty', async () => {
    const confirmMock = vi.fn(() => false)
    vi.stubGlobal('confirm', confirmMock)
    putStatus = 422
    const c = await open('Site & SEO')

    await c.find('#meta-title').setValue('Half-finished title')
    await c.find('form').trigger('submit')
    await vi.waitFor(() => expect(c.find('.issues').exists()).toBe(true))

    expect(c.find('.issues').text()).toContain('meta.url: Must be a URL')
    expect(value(c, '#meta-title')).toBe('Half-finished title')

    // Still guarded: the edit was not saved.
    await c.findAll('.section-nav button').find((b) => b.text() === 'Profile')!.trigger('click')
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(c.find('#meta-title').exists()).toBe(true)
  })

  it('a successful save reports success and shows the server copy', async () => {
    const c = await open('Site & SEO')
    await c.find('#meta-title').setValue('Fine title')
    await c.find('form').trigger('submit')
    await vi.waitFor(() => expect(c.find('.status').text()).toContain('Saved'))
    expect(value(c, '#meta-title')).toBe(validPortfolio.meta.title)
  })

  it('a second Save while the first is in flight is dropped, and what was typed after the first Save survives the first response', async () => {
    let release!: () => void
    putGate = new Promise<void>((resolve) => { release = resolve })
    const c = await open('Site & SEO')

    await c.find('#meta-title').setValue('A')
    await c.find('form').trigger('submit')
    await vi.waitFor(() => expect(putCount).toBe(1))
    await vi.waitFor(() => expect(c.find('.status').text()).toContain('Saving'))
    // The section is told, and cannot be submitted again from the button...
    expect(c.find('button.save').attributes('disabled')).toBeDefined()

    await c.find('#meta-title').setValue('AB')
    // ...nor with Enter in a field, which submits the form regardless.
    await c.find('form').trigger('submit')
    expect(putCount).toBe(1)

    // The server saw only A, and answers with a copy that contains only A.
    putReturns = { ...validPortfolio, meta: { ...validPortfolio.meta, title: 'A' } }
    release()
    await vi.waitFor(() => expect(c.find('.status').text()).not.toContain('Saving'))

    // The field holds AB, which was never saved: the page must not claim the site
    // is up to date beside it.
    expect(c.find('.status').text()).not.toContain('Saved')
    expect(value(c, '#meta-title')).toBe('AB')
    expect(c.find('button.save').attributes('disabled')).toBeUndefined()

    // B was never saved, so the page must still guard it.
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
  })
})

describe('admin editor renders each list section with its own slice', () => {
  it('Skills gets content.skills', async () => {
    const c = await open('Skills')
    expect(value(c, '#skills-group-0-name')).toBe(validPortfolio.skills.groups[0]!.name)
    expect(value(c, '#skills-group-0-item-0-name')).toBe(validPortfolio.skills.groups[0]!.items[0]!.name)
    expect(c.findAll('.group-row')).toHaveLength(validPortfolio.skills.groups.length)
  })

  it('Projects gets content.projects', async () => {
    const c = await open('Projects')
    expect(value(c, '#project-0-slug')).toBe(validPortfolio.projects[0]!.slug)
    expect(value(c, '#project-0-year')).toBe(String(validPortfolio.projects[0]!.year))
    expect(c.findAll('.list-row')).toHaveLength(validPortfolio.projects.length)
  })

  it('Experience gets content.experience', async () => {
    const c = await open('Experience')
    expect(value(c, '#experience-0-company')).toBe(validPortfolio.experience[0]!.company)
    expect(value(c, '#experience-0-end')).toBe('')
    expect(c.findAll('.list-row')).toHaveLength(validPortfolio.experience.length)
  })

  it('Education gets content.education', async () => {
    const c = await open('Education')
    expect(value(c, '#education-0-school')).toBe(validPortfolio.education[0]!.school)
    expect(value(c, '#education-0-credential')).toBe(validPortfolio.education[0]!.credential)
    expect(c.findAll('.list-row')).toHaveLength(validPortfolio.education.length)
  })

  it('Certifications gets content.certifications', async () => {
    const c = await open('Certifications')
    expect(value(c, '#certification-0-name')).toBe(validPortfolio.certifications[0]!.name)
    expect(value(c, '#certification-1-name')).toBe(validPortfolio.certifications[1]!.name)
    expect(c.findAll('.list-row')).toHaveLength(validPortfolio.certifications.length)
  })

  it('each list section sends its own section name and a valid value on save, from the real (reactive) content', async () => {
    const cases: [string, string][] = [
      ['Skills', 'skills'],
      ['Projects', 'projects'],
      ['Experience', 'experience'],
      ['Education', 'education'],
      ['Certifications', 'certifications'],
    ]
    for (const [label, section] of cases) {
      lastPut = null
      const c = await open(label)
      await c.find('form').trigger('submit')
      await vi.waitFor(() => expect(lastPut).not.toBeNull())
      expect(lastPut!.section).toBe(section)
      expect(lastPut!.value).toEqual((validPortfolio as Record<string, unknown>)[section])
    }
  })
})
