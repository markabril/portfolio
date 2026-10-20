// @vitest-environment nuxt
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Datastore from '@seald-io/nedb'
import { createEvent, type H3Event } from 'h3'
import getHandler from '~~/server/api/admin/content.get'
import putHandler from '~~/server/api/admin/content.put'
import {
  ContentValidationError,
  editContent,
  getContent,
  getStores,
  restoreRevision,
  saveContent,
  setStoresForTests,
} from '~~/server/utils/content-store'
import type { Portfolio } from '~~/schema/portfolio'
import { validPortfolio } from '../fixtures/portfolio.fixture'

/* A real h3 event, so readBody runs h3's own parsing (including its JSON errors). */
function makeEvent(method: string, body?: unknown, raw?: string): H3Event {
  const req = new IncomingMessage(new Socket())
  req.method = method
  req.url = '/api/admin/content'
  req.headers['content-type'] = 'application/json'
  const text = raw ?? JSON.stringify(body)
  Object.defineProperty(req, 'body', { get: () => text })
  return createEvent(req, new ServerResponse(req))
}

type Failure = { statusCode: number; statusMessage: string; data?: { issues: { path: string; message: string }[] } }
const put = (body: unknown, raw?: string) => putHandler(makeEvent('PUT', body, raw))
const failure = async (body: unknown, raw?: string) => (await put(body, raw).catch((e: unknown) => e)) as Failure

beforeEach(async () => {
  setStoresForTests({ content: new Datastore(), revisions: new Datastore(), sessions: new Datastore() })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await saveContent(validPortfolio)
})

afterEach(() => vi.restoreAllMocks())

describe('GET /api/admin/content', () => {
  it('returns the stored content, not the bundled seed', async () => {
    const stored = { ...validPortfolio, profile: { ...validPortfolio.profile, name: 'Stored Via Admin' } }
    await saveContent(stored)
    const content = (await getHandler(makeEvent('GET'))) as Portfolio
    expect(content).toEqual(stored)
    expect(content.profile.name).toBe('Stored Via Admin')
  })
})

describe('PUT /api/admin/content', () => {
  it('replaces one section, keeps the others, and returns the saved document', async () => {
    const profile = { ...validPortfolio.profile, name: 'Renamed Owner' }
    const saved = (await put({ section: 'profile', value: profile })) as Portfolio

    expect(saved.profile.name).toBe('Renamed Owner')
    expect(saved).toEqual({ ...validPortfolio, profile })
    expect(await getContent()).toEqual(saved)
  })

  it('can edit every section the document has', async () => {
    const sections = Object.keys(validPortfolio) as (keyof Portfolio)[]
    expect(sections.sort()).toEqual(
      ['about', 'certifications', 'contact', 'education', 'experience', 'meta', 'profile', 'projects', 'skills', 'theme'].sort(),
    )
    for (const section of sections) {
      await expect(put({ section, value: validPortfolio[section] })).resolves.toEqual(validPortfolio)
    }
  })

  it('saves a revision of what it replaced', async () => {
    await put({ section: 'theme', value: { accent: '#112233', accentAlt: '#445566' } })
    expect(await getStores().revisions.countAsync({})).toBeGreaterThanOrEqual(1)
  })

  describe('validation', () => {
    it('answers 422 with field-level errors, not a 500, for an invalid section', async () => {
      const error = await failure({ section: 'profile', value: { ...validPortfolio.profile, name: '' } })
      expect(error.statusCode).toBe(422)
      expect(error.data?.issues).toEqual([{ path: 'profile.name', message: expect.any(String) }])
    })

    it('reports every bad field, each with its own path the editor can show', async () => {
      const error = await failure({
        section: 'profile',
        value: { ...validPortfolio.profile, name: '', initials: 'TOOLONG', socials: [{ ...validPortfolio.profile.socials[0], url: 'nope' }] },
      })
      expect(error.statusCode).toBe(422)
      const paths = error.data!.issues.map((i) => i.path).sort()
      expect(paths).toEqual(['profile.initials', 'profile.name', 'profile.socials.0.url'])
    })

    it('does not save anything when validation fails', async () => {
      await failure({ section: 'profile', value: { ...validPortfolio.profile, name: '' } })
      expect(await getContent()).toEqual(validPortfolio)
      expect(await getStores().revisions.countAsync({})).toBe(0)
    })

    it('validates the MERGED document: a cross-field rule on projects is enforced', async () => {
      const dupe = [validPortfolio.projects[0]!, { ...validPortfolio.projects[0]! }]
      const error = await failure({ section: 'projects', value: dupe })
      expect(error.statusCode).toBe(422)
      expect(error.data?.issues).toEqual([{ path: 'projects', message: 'project slugs must be unique' }])
      expect(await getContent()).toEqual(validPortfolio)
    })

    it('rejects a value of the wrong type for the section', async () => {
      for (const value of [null, 'a string', 42, [], true]) {
        const error = await failure({ section: 'profile', value })
        expect(error.statusCode).toBe(422)
        expect(error.data!.issues.length).toBeGreaterThan(0)
      }
      expect((await failure({ section: 'projects', value: { not: 'an array' } })).statusCode).toBe(422)
    })

    it('drops keys the schema does not know rather than storing them', async () => {
      const saved = (await put({
        section: 'theme',
        value: { accent: '#112233', accentAlt: '#445566', injected: '<script>' },
      })) as Portfolio
      expect(saved.theme).toEqual({ accent: '#112233', accentAlt: '#445566' })
      expect(JSON.stringify(await getContent())).not.toContain('injected')
    })

    it('cannot smuggle an edit to another section inside the value of this one', async () => {
      const saved = (await put({
        section: 'meta',
        value: {
          ...validPortfolio.meta,
          profile: { ...validPortfolio.profile, name: 'Smuggled Name' },
          theme: { accent: '#000001', accentAlt: '#000002' },
          projects: [],
        },
      })) as Portfolio
      expect(saved).toEqual(validPortfolio)
      expect(await getContent()).toEqual(validPortfolio)
      expect(JSON.stringify(await getContent())).not.toContain('Smuggled')
    })

    it('never puts the submitted value or stored content in the error', async () => {
      const error = await failure({ section: 'contact', value: { ...validPortfolio.contact, email: 'not-an-email-SENTINEL' } })
      expect(error.statusCode).toBe(422)
      expect(JSON.stringify(error)).not.toContain('SENTINEL')
    })
  })

  describe('malformed requests', () => {
    it('answers 400 for an unknown section', async () => {
      for (const section of ['nope', '', 'PROFILE', ' profile', 'profile ', '__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
        const error = await failure({ section, value: {} })
        expect(error.statusCode).toBe(400)
      }
    })

    it('answers 400 when the section is not a string', async () => {
      for (const section of [undefined, null, 1, true, ['profile'], { toString: 'profile' }]) {
        expect((await failure({ section, value: validPortfolio.profile })).statusCode).toBe(400)
      }
    })

    it('answers 400 when there is no value to save', async () => {
      expect((await failure({ section: 'profile' })).statusCode).toBe(400)
    })

    it('answers 400 for a body that is not an object, or not JSON', async () => {
      expect((await failure(null)).statusCode).toBe(400)
      expect((await failure('profile')).statusCode).toBe(400)
      expect((await failure([])).statusCode).toBe(400)
      expect((await failure(undefined, 'this is { not json')).statusCode).toBe(400)
    })

    it('leaves the stored content untouched by any malformed request', async () => {
      await failure({ section: '__proto__', value: { polluted: true } })
      await failure(undefined, '{broken')
      expect(await getContent()).toEqual(validPortfolio)
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    })
  })

  describe('concurrency', () => {
    it('does not lose an edit when two sections are saved at the same time', async () => {
      const profile = { ...validPortfolio.profile, name: 'Concurrent Profile' }
      const theme = { accent: '#abcdef', accentAlt: '#fedcba' }
      await Promise.all([put({ section: 'profile', value: profile }), put({ section: 'theme', value: theme })])

      const final = await getContent()
      expect(final.profile.name).toBe('Concurrent Profile')
      expect(final.theme).toEqual(theme)
    })

    it('does not let a section PUT interleave with a different caller of editContent', async () => {
      // Caller B reads the document, then stalls inside its mutator. A PUT of a
      // different section starts meanwhile. Were they not serialised, the PUT
      // would read, save and finish during the stall, and B would then save its
      // stale snapshot over it, silently losing the theme.
      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      let entered!: () => void
      const hasRead = new Promise<void>((resolve) => (entered = resolve))

      const direct = editContent(async (current) => {
        entered()
        await gate
        return { ...current, profile: { ...current.profile, name: 'Direct Caller' } }
      })
      await hasRead

      const theme = { accent: '#abcdef', accentAlt: '#fedcba' }
      const viaPut = put({ section: 'theme', value: theme })
      // Long enough for an unserialised PUT to run to completion.
      await new Promise((resolve) => setTimeout(resolve, 50))
      release()
      await Promise.all([direct, viaPut])

      const final = await getContent()
      expect(final.profile.name).toBe('Direct Caller')
      expect(final.theme).toEqual(theme)
    })

    it('does not let a revision restore land inside another editor read-merge window', async () => {
      const original = await getContent()
      await saveContent({ ...original, profile: { ...original.profile, name: 'Newer' } })
      const [revision] = await getStores().revisions.findAsync({}).sort({ savedAt: -1 }).limit(1)

      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      let entered!: () => void
      const hasRead = new Promise<void>((resolve) => (entered = resolve))
      const stalledEdit = editContent(async (current) => {
        entered()
        await gate
        return { ...current, theme: { accent: '#111111', accentAlt: '#222222' } }
      })
      await hasRead

      const restore = restoreRevision(revision!._id as string)
      await new Promise((resolve) => setTimeout(resolve, 50))
      release()
      await Promise.all([stalledEdit, restore])

      // The restore ran AFTER the edit, so the restored document wins whole.
      expect(await getContent()).toEqual(original)
    })

    it('does not let a failed save block the ones queued behind it', async () => {
      const results = await Promise.allSettled([
        put({ section: 'profile', value: { ...validPortfolio.profile, name: '' } }),
        put({ section: 'theme', value: { accent: '#010101', accentAlt: '#020202' } }),
      ])
      expect(results[0]!.status).toBe('rejected')
      expect(results[1]!.status).toBe('fulfilled')
      expect((await getContent()).theme.accent).toBe('#010101')
    })
  })
})

describe('editContent', () => {
  it('hands the mutator a private copy, so mutating it in place cannot corrupt the cache', async () => {
    await expect(
      editContent((current) => {
        current.profile.name = 'Mutated In Place'
        return { ...current, theme: { accent: 'not-a-colour', accentAlt: '#000000' } } // invalid: nothing saved
      }),
    ).rejects.toBeInstanceOf(ContentValidationError)
    expect((await getContent()).profile.name).toBe(validPortfolio.profile.name)
  })

  it('throws ContentValidationError with path and message only, and saves nothing', async () => {
    const error = (await editContent((c) => ({ ...c, contact: { ...c.contact, email: 'nope-SENTINEL' } })).catch(
      (e: unknown) => e,
    )) as ContentValidationError
    expect(error).toBeInstanceOf(ContentValidationError)
    expect(error.issues).toEqual([{ path: 'contact.email', message: expect.any(String) }])
    expect(JSON.stringify(error.issues)).not.toContain('SENTINEL')
    expect(await getContent()).toEqual(validPortfolio)
    expect(await getStores().revisions.countAsync({})).toBe(0)
  })

  it('does not let a throwing mutator block the edits queued behind it', async () => {
    const results = await Promise.allSettled([
      editContent(() => {
        throw new Error('mutator blew up')
      }),
      editContent((c) => ({ ...c, theme: { accent: '#010101', accentAlt: '#020202' } })),
    ])
    expect(results[0]!.status).toBe('rejected')
    expect(results[1]!.status).toBe('fulfilled')
    expect((await getContent()).theme.accent).toBe('#010101')
  })

  it('runs callers strictly one at a time, in the order they asked', async () => {
    const order: string[] = []
    const slow = (label: string, ms: number) =>
      editContent(async (c) => {
        order.push(`${label}:start`)
        await new Promise((resolve) => setTimeout(resolve, ms))
        order.push(`${label}:end`)
        return c
      })
    await Promise.all([slow('a', 30), slow('b', 0), slow('c', 10)])
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end'])
  })
})
