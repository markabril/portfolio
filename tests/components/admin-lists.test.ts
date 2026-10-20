// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AdminListRow from '~/components/admin/AdminListRow.vue'
import AdminSectionSkills from '~/components/admin/AdminSectionSkills.vue'
import AdminSectionProjects from '~/components/admin/AdminSectionProjects.vue'
import AdminSectionExperience from '~/components/admin/AdminSectionExperience.vue'
import AdminSectionEducation from '~/components/admin/AdminSectionEducation.vue'
import AdminSectionCertifications from '~/components/admin/AdminSectionCertifications.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
const lastSave = (c: Wrapper) => c.emitted('save')?.at(-1)?.[0] as any
const submit = (c: Wrapper) => c.find('form').trigger('submit')
const val = (c: Wrapper, selector: string) => (c.find(selector).element as HTMLInputElement).value
const checked = (c: Wrapper, selector: string) => (c.find(selector).element as HTMLInputElement).checked

/** Every form control has a label that points at it, and ids are unique. */
function expectEveryControlLabelled(c: Wrapper) {
  const controls = c.findAll('input, select, textarea')
  expect(controls.length).toBeGreaterThan(0)
  const ids = controls.map((el) => el.attributes('id'))
  for (const id of ids) {
    expect(id, 'control without an id').toBeTruthy()
    expect(c.findAll(`label[for="${id}"]`), `label for ${id}`).toHaveLength(1)
  }
  expect(new Set(ids).size).toBe(ids.length)
}

/* ---------------------------------------------------------------- fixtures */

const project = (n: number) => ({
  slug: `project-${n}`,
  title: `Project ${n}`,
  summary: `Summary ${n}`,
  year: 2020 + n,
  role: `Role ${n}`,
  featured: n % 2 === 1,
  size: (['wide', 'tall', 'standard'] as const)[n % 3]!,
  tags: [`tag-${n}a`, `tag-${n}b`],
  cover: { src: `/p${n}.png`, alt: `Cover ${n}` },
  links: { live: `https://live${n}.example.com`, repo: `https://repo${n}.example.com` },
  body: `Body ${n}`,
})
const experience = (n: number) => ({
  company: `Company ${n}`,
  role: `Role ${n}`,
  start: `20${10 + n}-01`,
  end: n === 2 ? null : `20${10 + n}-12`,
  location: `Place ${n}`,
  highlights: [`Highlight ${n}a`, `Highlight ${n}b`],
  tech: [`tech-${n}a`, `tech-${n}b`],
})
const education = (n: number) => ({
  school: `School ${n}`,
  credential: `Credential ${n}`,
  start: `${2000 + n}`,
  end: `${2004 + n}`,
})
const certification = (n: number) => ({
  name: `Cert ${n}`,
  issuer: `Issuer ${n}`,
  year: `${2020 + n}`,
  ...(n === 2 ? {} : { credentialUrl: `https://cred${n}.example.com`, credentialId: `ID-${n}` }),
})
const group = (g: number) => ({
  name: `Group ${g}`,
  items: [1, 2, 3].map((i) => ({
    name: `Skill ${g}.${i}`,
    icon: `icon:${g}-${i}`,
    level: (['core', 'working', 'familiar'] as const)[i % 3]!,
  })),
})

/* ------------------------------------------------------------ AdminListRow */

describe('AdminListRow', () => {
  const mount = (props: { index: number; count: number; title: string }) =>
    mountSuspended(AdminListRow, { props, slots: { default: '<p class="slot">inside</p>' } })

  it('is a fieldset whose legend is the title, with the slot inside', async () => {
    const c = await mount({ index: 1, count: 3, title: 'Ledger API' })
    expect(c.element.tagName).toBe('FIELDSET')
    expect(c.find('legend').text()).toBe('Ledger API')
    expect(c.find('.slot').exists()).toBe(true)
  })

  it('falls back to a numbered label when the title is empty', async () => {
    const c = await mount({ index: 1, count: 3, title: '' })
    expect(c.find('legend').text()).toBe('Item 2')
  })

  it('disables up on the first row and down on the last, and nothing in the middle', async () => {
    const first = await mount({ index: 0, count: 3, title: 'a' })
    expect(first.find('button.move-up').attributes('disabled')).toBeDefined()
    expect(first.find('button.move-down').attributes('disabled')).toBeUndefined()
    const last = await mount({ index: 2, count: 3, title: 'a' })
    expect(last.find('button.move-up').attributes('disabled')).toBeUndefined()
    expect(last.find('button.move-down').attributes('disabled')).toBeDefined()
    const middle = await mount({ index: 1, count: 3, title: 'a' })
    expect(middle.find('button.move-up').attributes('disabled')).toBeUndefined()
    expect(middle.find('button.move-down').attributes('disabled')).toBeUndefined()
    const only = await mount({ index: 0, count: 1, title: 'a' })
    expect(only.find('button.move-up').attributes('disabled')).toBeDefined()
    expect(only.find('button.move-down').attributes('disabled')).toBeDefined()
  })

  it('emits remove, up and down from the matching buttons', async () => {
    const c = await mount({ index: 1, count: 3, title: 'a' })
    await c.find('button.remove-item').trigger('click')
    await c.find('button.move-up').trigger('click')
    await c.find('button.move-down').trigger('click')
    expect(c.emitted('remove')).toHaveLength(1)
    expect(c.emitted('up')).toHaveLength(1)
    expect(c.emitted('down')).toHaveLength(1)
  })

  it('its buttons never submit the surrounding form, and name the row they act on', async () => {
    const c = await mount({ index: 1, count: 3, title: 'Ledger API' })
    for (const sel of ['button.remove-item', 'button.move-up', 'button.move-down']) {
      expect(c.find(sel).attributes('type')).toBe('button')
      expect(c.find(sel).attributes('aria-label')).toContain('Ledger API')
    }
  })
})

/* ------------------------------------------------- behaviour all four share */

/*
 * Projects, Experience, Education and Certifications are flat lists of rows
 * with the same contract. One table drives the checks that must hold for every
 * one of them. (Skills is nested and has its own block below.)
 */
const flat = [
  {
    name: 'Projects',
    component: AdminSectionProjects,
    rows: () => [project(1), project(2), project(3)],
    id: (r: any) => r.slug,
    // A field in the first row that the owner edits, and what to expect after.
    edit: { selector: '#project-0-title', key: 'title', typed: 'Edited title' },
    serverTouch: (rows: any[]) => ((rows[0].title = 'From server'), rows),
  },
  {
    name: 'Experience',
    component: AdminSectionExperience,
    rows: () => [experience(1), experience(2), experience(3)],
    id: (r: any) => r.company,
    edit: { selector: '#experience-0-company', key: 'company', typed: 'Edited company' },
    serverTouch: (rows: any[]) => ((rows[0].company = 'From server'), rows),
  },
  {
    name: 'Education',
    component: AdminSectionEducation,
    rows: () => [education(1), education(2), education(3)],
    id: (r: any) => r.school,
    edit: { selector: '#education-0-school', key: 'school', typed: 'Edited school' },
    serverTouch: (rows: any[]) => ((rows[0].school = 'From server'), rows),
  },
  {
    name: 'Certifications',
    component: AdminSectionCertifications,
    rows: () => [certification(1), certification(2), certification(3)],
    id: (r: any) => r.name,
    edit: { selector: '#certification-0-name', key: 'name', typed: 'Edited cert' },
    serverTouch: (rows: any[]) => ((rows[0].name = 'From server'), rows),
  },
] as const

describe.each(flat)('$name: list behaviour', (k) => {
  const mount = (model: any = k.rows()) => mountSuspended(k.component as any, { props: { model } })
  const ids = (c: Wrapper) => (lastSave(c) as any[]).map(k.id)

  it('renders one row per entry, and none for an empty list', async () => {
    expect((await mount()).findAll('.list-row')).toHaveLength(3)
    const empty = await mount([])
    expect(empty.findAll('.list-row')).toHaveLength(0)
    expect(empty.find('button.add-item').exists()).toBe(true)
  })

  it('saves an untouched list back unchanged', async () => {
    const rows = k.rows()
    const c = await mount(rows)
    await submit(c)
    expect(lastSave(c)).toEqual(k.rows())
  })

  it('labels every control and gives each a unique id', async () => {
    expectEveryControlLabelled(await mount())
  })

  it('moves a row down: the whole row travels, not just the visible fields', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.findAll('button.move-down')[0]!.trigger('click')
    await submit(c)
    // Deep equality on every row: a reorder that only swapped the visible text
    // would leave the hidden fields (size, tags, links, ...) with the wrong row.
    expect(lastSave(c)).toEqual([original[1], original[0], original[2]])
  })

  it('moves a row up', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.findAll('button.move-up')[2]!.trigger('click')
    await submit(c)
    expect(lastSave(c)).toEqual([original[0], original[2], original[1]])
  })

  it('a reordered list is what the screen shows, not just what is saved', async () => {
    const c = await mount()
    await c.findAll('button.move-down')[0]!.trigger('click')
    const legends = c.findAll('.list-row > legend').map((l) => l.text())
    expect(legends[0]).not.toBe(c.findAll('.list-row > legend')[1]!.text())
    expect(c.findAll('.list-row')).toHaveLength(3)
  })

  it('a moved row keeps its DOM (and so keyboard focus) instead of being rebuilt by position', async () => {
    const c = await mount()
    const rows = c.findAll('.list-row')
    const first = rows[0]!.element
    const second = rows[1]!.element
    await c.findAll('button.move-down')[0]!.trigger('click')
    const after = c.findAll('.list-row')
    expect(after[1]!.element).toBe(first)
    expect(after[0]!.element).toBe(second)
  })

  it('an edit made before a move travels with its row', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await c.findAll('button.move-down')[0]!.trigger('click')
    await submit(c)
    const saved = lastSave(c)
    expect(saved[1][k.edit.key]).toBe(k.edit.typed)
    expect(saved[0]).toEqual(original[1])
    expect(saved[2]).toEqual(original[2])
  })

  it('an edit made after a move lands on the row now in that position', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.findAll('button.move-down')[0]!.trigger('click')
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await submit(c)
    const saved = lastSave(c)
    // Position 0 now holds what was row 1; the edit applies to it.
    expect(saved[0][k.edit.key]).toBe(k.edit.typed)
    expect(saved[1]).toEqual(original[0])
  })

  it('removes the clicked row from the MIDDLE and leaves both neighbours intact', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.findAll('button.remove-item')[1]!.trigger('click')
    expect(c.findAll('.list-row')).toHaveLength(2)
    await submit(c)
    expect(lastSave(c)).toEqual([original[0], original[2]])
  })

  it('removes the first row and the last row', async () => {
    const original = k.rows()
    const first = await mount(k.rows())
    await first.findAll('button.remove-item')[0]!.trigger('click')
    await submit(first)
    expect(lastSave(first)).toEqual([original[1], original[2]])

    const last = await mount(k.rows())
    await last.findAll('button.remove-item')[2]!.trigger('click')
    await submit(last)
    expect(lastSave(last)).toEqual([original[0], original[1]])
  })

  it('can remove every row and save an empty list', async () => {
    const c = await mount([k.rows()[0]])
    await c.find('button.remove-item').trigger('click')
    await submit(c)
    expect(lastSave(c)).toEqual([])
  })

  it('the controls that follow a removal belong to the surviving rows', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.findAll('button.remove-item')[0]!.trigger('click')
    // Editing what is now the first row must change the row that was second.
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await submit(c)
    expect(lastSave(c)[0][k.edit.key]).toBe(k.edit.typed)
    expect(lastSave(c)[1]).toEqual(original[2])
  })

  it('adds a row at the end, keeping the others', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.find('button.add-item').trigger('click')
    expect(c.findAll('.list-row')).toHaveLength(4)
    await submit(c)
    const saved = lastSave(c)
    expect(saved).toHaveLength(4)
    expect(saved.slice(0, 3)).toEqual(original)
  })

  it('a new row can be removed again straight away', async () => {
    const original = k.rows()
    const c = await mount(k.rows())
    await c.find('button.add-item').trigger('click')
    await c.findAll('button.remove-item')[3]!.trigger('click')
    await submit(c)
    expect(lastSave(c)).toEqual(original)
  })

  it('emits change on add, remove, move and edit, and not on mount or submit', async () => {
    const c = await mount()
    expect(c.emitted('change')).toBeUndefined()
    await c.find('button.add-item').trigger('click')
    expect(c.emitted('change')).toHaveLength(1)
    await c.findAll('button.remove-item')[3]!.trigger('click')
    expect(c.emitted('change')).toHaveLength(2)
    await c.findAll('button.move-down')[0]!.trigger('click')
    expect(c.emitted('change')).toHaveLength(3)
    await c.find(k.edit.selector).setValue(k.edit.typed)
    expect(c.emitted('change')!.length).toBeGreaterThanOrEqual(4)
    const before = c.emitted('change')!.length
    await submit(c)
    expect(c.emitted('change')).toHaveLength(before)
  })

  it('does not emit save until the form is submitted; add/remove/move buttons are not submit buttons', async () => {
    const c = await mount()
    expect(c.find('button.add-item').attributes('type')).toBe('button')
    await c.find('button.add-item').trigger('click')
    await c.findAll('button.move-down')[0]!.trigger('click')
    await c.findAll('button.remove-item')[0]!.trigger('click')
    expect(c.emitted('save')).toBeUndefined()
    expect(c.find('button[type="submit"]').exists()).toBe(true)
  })

  it('never mutates the prop through add, remove, move and edit', async () => {
    const model = k.rows()
    const c = await mount(model)
    await c.find('button.add-item').trigger('click')
    await c.findAll('button.move-down')[0]!.trigger('click')
    await c.findAll('button.remove-item')[1]!.trigger('click')
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await submit(c)
    expect(model).toEqual(k.rows())
  })

  it('works when the prop is a reactive proxy, as it is inside the real editor', async () => {
    const model = reactive(k.rows())
    const c = await mount(model)
    await c.findAll('button.move-down')[0]!.trigger('click')
    await submit(c)
    expect(ids(c)).toEqual([k.id(k.rows()[1]), k.id(k.rows()[0]), k.id(k.rows()[2])])
  })

  it('later edits do not alter an object that was already emitted', async () => {
    const c = await mount()
    await submit(c)
    const first = lastSave(c)
    const snapshot = clone(first)
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await c.findAll('button.remove-item')[0]!.trigger('click')
    expect(first).toEqual(snapshot)
  })

  it('keeps an unsaved edit when the model prop is replaced', async () => {
    const c = await mount()
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await c.setProps({ model: k.serverTouch(k.rows()) })
    expect(val(c, k.edit.selector)).toBe(k.edit.typed)
  })

  it("takes the server's copy when the owner has typed nothing since saving", async () => {
    const c = await mount()
    await c.find(k.edit.selector).setValue(k.edit.typed)
    await submit(c)
    await c.setProps({ model: k.serverTouch(k.rows()) })
    expect(val(c, k.edit.selector)).toBe('From server')
  })

  it('keeps a removal made after submit while the save was in flight', async () => {
    const c = await mount()
    await submit(c)
    await c.findAll('button.remove-item')[0]!.trigger('click')
    await c.setProps({ model: k.serverTouch(k.rows()) })
    expect(c.findAll('.list-row')).toHaveLength(2)
  })
})

/* ---------------------------------------------------------------- Projects */

describe('AdminSectionProjects', () => {
  const mount = (model: any = [project(1), project(2), project(3)]) =>
    mountSuspended(AdminSectionProjects, { props: { model } })

  it('renders a row per project', async () => {
    const c = await mountSuspended(AdminSectionProjects, {
      props: { model: structuredClone(validPortfolio.projects) },
    })
    expect(c.findAll('.list-row')).toHaveLength(validPortfolio.projects.length)
  })

  it('adds a project with a usable empty shape', async () => {
    const c = await mountSuspended(AdminSectionProjects, {
      props: { model: structuredClone(validPortfolio.projects) },
    })
    await c.find('button.add-item').trigger('click')
    await c.find('form').trigger('submit')

    const saved = c.emitted('save')?.[0]?.[0] as unknown[]
    expect(saved).toHaveLength(validPortfolio.projects.length + 1)
    // The new row must carry every required key, or the save is rejected for
    // a reason the owner cannot see on screen.
    expect(saved.at(-1)).toMatchObject({
      slug: '',
      title: '',
      summary: '',
      year: '',
      role: '',
      featured: false,
      size: 'standard',
      tags: [],
      cover: { src: '', alt: '' },
      links: {},
      body: '',
    })
  })

  it('a new project has no optional link keys at all', async () => {
    const c = await mount([])
    await c.find('button.add-item').trigger('click')
    await submit(c)
    const links = lastSave(c)[0].links
    expect(links).toEqual({})
    expect(links).not.toHaveProperty('live')
    expect(links).not.toHaveProperty('repo')
  })

  it('reorders a project', async () => {
    const model = structuredClone(validPortfolio.projects)
    model.push({ ...structuredClone(model[0]!), slug: 'second' })
    const c = await mountSuspended(AdminSectionProjects, { props: { model } })

    await c.findAll('button.move-down')[0]!.trigger('click')
    await c.find('form').trigger('submit')

    const saved = c.emitted('save')?.[0]?.[0] as { slug: string }[]
    expect(saved[0]!.slug).toBe('second')
    expect(saved[1]!.slug).toBe(validPortfolio.projects[0]!.slug)
  })

  it('removes a project', async () => {
    const model = structuredClone(validPortfolio.projects)
    const c = await mountSuspended(AdminSectionProjects, { props: { model } })

    await c.findAll('button.remove-item')[0]!.trigger('click')
    await c.find('form').trigger('submit')

    expect(c.emitted('save')?.[0]?.[0] as unknown[]).toHaveLength(model.length - 1)
  })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    const p = project(2)
    const i = 1
    expect(val(c, `#project-${i}-title`)).toBe(p.title)
    expect(val(c, `#project-${i}-slug`)).toBe(p.slug)
    expect(val(c, `#project-${i}-summary`)).toBe(p.summary)
    expect(val(c, `#project-${i}-year`)).toBe('2022')
    expect(val(c, `#project-${i}-role`)).toBe(p.role)
    expect(val(c, `#project-${i}-size`)).toBe(p.size)
    expect(checked(c, `#project-${i}-featured`)).toBe(p.featured)
    expect(val(c, `#project-${i}-tags`)).toBe('tag-2a, tag-2b')
    expect(val(c, `#project-${i}-cover`)).toBe(p.cover.src)
    expect(val(c, `#project-${i}-alt`)).toBe(p.cover.alt)
    expect(val(c, `#project-${i}-live`)).toBe(p.links.live)
    expect(val(c, `#project-${i}-repo`)).toBe(p.links.repo)
    expect(val(c, `#project-${i}-body`)).toBe(p.body)
  })

  it('titles each row with its project title, updating as the owner types', async () => {
    const c = await mount()
    expect(c.findAll('.list-row > legend')[1]!.text()).toBe('Project 2')
    await c.find('#project-1-title').setValue('Renamed')
    expect(c.findAll('.list-row > legend')[1]!.text()).toBe('Renamed')
  })

  it('offers exactly the three tile sizes the schema allows', async () => {
    const c = await mount()
    const options = c.findAll('#project-0-size option').map((o) => (o.element as HTMLOptionElement).value)
    expect(options).toEqual(['standard', 'wide', 'tall'])
  })

  it('has a tall Markdown case-study box that says raw HTML is discarded', async () => {
    const c = await mount()
    const body = c.find('#project-0-body')
    expect(body.element.tagName).toBe('TEXTAREA')
    expect(Number(body.attributes('rows'))).toBeGreaterThanOrEqual(12)
    expect(c.find('#project-0-body-hint').text().toLowerCase()).toContain('html')
  })

  it('saves every edited field to the right key, on the right row only', async () => {
    const c = await mount()
    await c.find('#project-1-title').setValue('T')
    await c.find('#project-1-slug').setValue('t-slug')
    await c.find('#project-1-summary').setValue('S')
    await c.find('#project-1-year').setValue('2031')
    await c.find('#project-1-role').setValue('R')
    await c.find('#project-1-size').setValue('tall')
    await c.find('#project-1-featured').setValue(true)
    await c.find('#project-1-tags').setValue('x, y')
    await c.find('#project-1-cover').setValue('/c.png')
    await c.find('#project-1-alt').setValue('A')
    await c.find('#project-1-live').setValue('https://l.example.com')
    await c.find('#project-1-repo').setValue('https://r.example.com')
    await c.find('#project-1-body').setValue('B')
    await submit(c)
    const saved = lastSave(c)
    expect(saved[1]).toEqual({
      slug: 't-slug',
      title: 'T',
      summary: 'S',
      year: 2031,
      role: 'R',
      featured: true,
      size: 'tall',
      tags: ['x', 'y'],
      cover: { src: '/c.png', alt: 'A' },
      links: { live: 'https://l.example.com', repo: 'https://r.example.com' },
      body: 'B',
    })
    expect(saved[0]).toEqual(project(1))
    expect(saved[2]).toEqual(project(3))
  })

  it('can switch featured off again', async () => {
    const c = await mount()
    expect(checked(c, '#project-0-featured')).toBe(true)
    await c.find('#project-0-featured').setValue(false)
    await submit(c)
    expect(lastSave(c)[0].featured).toBe(false)
  })

  describe('year', () => {
    it('is saved as a NUMBER when the owner types digits (the schema wants an integer)', async () => {
      const c = await mount()
      await c.find('#project-0-year').setValue('2024')
      await submit(c)
      expect(lastSave(c)[0].year).toBe(2024)
      expect(typeof lastSave(c)[0].year).toBe('number')
    })

    it('an untouched year stays a number', async () => {
      const c = await mount()
      await submit(c)
      expect(lastSave(c)[0].year).toBe(2021)
    })

    it('tolerates stray spaces around the digits', async () => {
      const c = await mount()
      await c.find('#project-0-year').setValue(' 2024 ')
      await submit(c)
      expect(lastSave(c)[0].year).toBe(2024)
    })

    it('keeps text that is not a whole number as typed, so the server rejects it visibly', async () => {
      const c = await mount()
      await c.find('#project-0-year').setValue('last year')
      await submit(c)
      expect(lastSave(c)[0].year).toBe('last year')
      expect(val(c, '#project-0-year')).toBe('last year')
    })

    it('does not turn a blank year into 0', async () => {
      const c = await mount()
      await c.find('#project-0-year').setValue('')
      await submit(c)
      expect(lastSave(c)[0].year).toBe('')
    })
  })

  describe('tags', () => {
    it('splits on commas, trims, and drops empties', async () => {
      const c = await mount()
      await c.find('#project-0-tags').setValue(' a ,b,, c ,')
      await submit(c)
      expect(lastSave(c)[0].tags).toEqual(['a', 'b', 'c'])
    })

    it('an empty box is an empty list, not [""]', async () => {
      const c = await mount()
      await c.find('#project-0-tags').setValue('')
      await submit(c)
      expect(lastSave(c)[0].tags).toEqual([])
    })

    it('does not rewrite what the owner is typing (a trailing comma survives)', async () => {
      const c = await mount()
      await c.find('#project-0-tags').setValue('a, b, ')
      expect(val(c, '#project-0-tags')).toBe('a, b, ')
    })
  })

  describe('optional links', () => {
    it('keeps links the owner left alone', async () => {
      const c = await mount()
      await submit(c)
      expect(lastSave(c)[0].links).toEqual(project(1).links)
    })

    it('a cleared live link is ABSENT, not an empty string (z.url() would reject "")', async () => {
      const c = await mount()
      await c.find('#project-0-live').setValue('')
      await submit(c)
      const links = lastSave(c)[0].links
      expect(links).not.toHaveProperty('live')
      expect(links.repo).toBe(project(1).links.repo)
    })

    it('a cleared repo link is absent and live is kept', async () => {
      const c = await mount()
      await c.find('#project-0-repo').setValue('')
      await submit(c)
      const links = lastSave(c)[0].links
      expect(links).not.toHaveProperty('repo')
      expect(links.live).toBe(project(1).links.live)
    })

    it('both cleared gives an empty links object', async () => {
      const c = await mount()
      await c.find('#project-0-live').setValue('')
      await c.find('#project-0-repo').setValue('')
      await submit(c)
      expect(lastSave(c)[0].links).toEqual({})
    })

    it('a whitespace-only link is absent too', async () => {
      const c = await mount()
      await c.find('#project-0-live').setValue('   ')
      await submit(c)
      expect(lastSave(c)[0].links).not.toHaveProperty('live')
    })

    it('a project that had no links shows empty boxes and saves with none', async () => {
      const bare = { ...project(1), links: {} }
      const c = await mount([bare])
      expect(val(c, '#project-0-live')).toBe('')
      expect(val(c, '#project-0-repo')).toBe('')
      await submit(c)
      expect(lastSave(c)[0].links).toEqual({})
    })

    it('a link typed into a project that had none is saved', async () => {
      const c = await mount([{ ...project(1), links: {} }])
      await c.find('#project-0-live').setValue('https://new.example.com')
      await submit(c)
      expect(lastSave(c)[0].links).toEqual({ live: 'https://new.example.com' })
    })
  })

  it('does not mutate the prop for nested cover, link and tag edits', async () => {
    const model = [project(1), project(2)]
    const c = await mount(model)
    await c.find('#project-0-cover').setValue('/x.png')
    await c.find('#project-0-live').setValue('')
    await c.find('#project-0-tags').setValue('q')
    await submit(c)
    expect(model).toEqual([project(1), project(2)])
  })
})

/* -------------------------------------------------------------- Experience */

describe('AdminSectionExperience', () => {
  const mount = (model: any = [experience(1), experience(2), experience(3)]) =>
    mountSuspended(AdminSectionExperience, { props: { model } })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    const e = experience(1)
    expect(val(c, '#experience-0-company')).toBe(e.company)
    expect(val(c, '#experience-0-role')).toBe(e.role)
    expect(val(c, '#experience-0-start')).toBe(e.start)
    expect(val(c, '#experience-0-end')).toBe(e.end)
    expect(val(c, '#experience-0-location')).toBe(e.location)
    expect(val(c, '#experience-0-highlights')).toBe('Highlight 1a\nHighlight 1b')
    expect(val(c, '#experience-0-tech')).toBe('tech-1a, tech-1b')
  })

  it('adds an entry with every required key and a null end', async () => {
    const c = await mount([])
    await c.find('button.add-item').trigger('click')
    await submit(c)
    expect(lastSave(c)).toEqual([
      { company: '', role: '', start: '', end: null, location: '', highlights: [], tech: [] },
    ])
  })

  describe('end date (null means "Present")', () => {
    it('shows an empty box for a current job, and says empty means Present', async () => {
      const c = await mount()
      expect(val(c, '#experience-1-end')).toBe('')
      expect(c.find('#experience-1-end-hint').text()).toContain('Present')
    })

    it('saves an untouched current job with end null, not ""', async () => {
      const c = await mount()
      await submit(c)
      expect(lastSave(c)[1].end).toBeNull()
    })

    it('saves a typed end date as that string', async () => {
      const c = await mount()
      await c.find('#experience-1-end').setValue('2024-05')
      await submit(c)
      expect(lastSave(c)[1].end).toBe('2024-05')
    })

    it('clearing an end date makes the job current again (null)', async () => {
      const c = await mount()
      await c.find('#experience-0-end').setValue('')
      await submit(c)
      expect(lastSave(c)[0].end).toBeNull()
    })

    it('a whitespace-only end date is null too', async () => {
      const c = await mount()
      await c.find('#experience-0-end').setValue('   ')
      await submit(c)
      expect(lastSave(c)[0].end).toBeNull()
    })

    it('only the edited row changes its end', async () => {
      const c = await mount()
      await c.find('#experience-1-end').setValue('2025')
      await submit(c)
      expect(lastSave(c)[0].end).toBe(experience(1).end)
      expect(lastSave(c)[2].end).toBe(experience(3).end)
    })
  })

  describe('highlights and tech', () => {
    it('highlights are one per line, so a comma inside a highlight is not a split', async () => {
      const c = await mount()
      await c.find('#experience-0-highlights').setValue('Cut latency, saved 40%\nLed the team')
      await submit(c)
      expect(lastSave(c)[0].highlights).toEqual(['Cut latency, saved 40%', 'Led the team'])
    })

    it('drops blank lines and trims each highlight', async () => {
      const c = await mount()
      await c.find('#experience-0-highlights').setValue('  a  \n\n   \nb\n')
      await submit(c)
      expect(lastSave(c)[0].highlights).toEqual(['a', 'b'])
    })

    it('an empty highlights box is an empty list', async () => {
      const c = await mount()
      await c.find('#experience-0-highlights').setValue('')
      await submit(c)
      expect(lastSave(c)[0].highlights).toEqual([])
    })

    it('tech is comma separated, trimmed, without empties', async () => {
      const c = await mount()
      await c.find('#experience-0-tech').setValue(' vue ,nuxt,, ts ')
      await submit(c)
      expect(lastSave(c)[0].tech).toEqual(['vue', 'nuxt', 'ts'])
    })

    it('an empty tech box is an empty list', async () => {
      const c = await mount()
      await c.find('#experience-0-tech').setValue('')
      await submit(c)
      expect(lastSave(c)[0].tech).toEqual([])
    })

    it('does not rewrite what the owner is typing in either box', async () => {
      const c = await mount()
      await c.find('#experience-0-tech').setValue('a, ')
      await c.find('#experience-0-highlights').setValue('one\n')
      expect(val(c, '#experience-0-tech')).toBe('a, ')
      expect(val(c, '#experience-0-highlights')).toBe('one\n')
    })
  })

  it('saves every edited field to its own key', async () => {
    const c = await mount()
    await c.find('#experience-2-company').setValue('C')
    await c.find('#experience-2-role').setValue('R')
    await c.find('#experience-2-start').setValue('2019-03')
    await c.find('#experience-2-location').setValue('L')
    await submit(c)
    expect(lastSave(c)[2]).toMatchObject({ company: 'C', role: 'R', start: '2019-03', location: 'L' })
    expect(lastSave(c)[0]).toEqual(experience(1))
  })
})

/* --------------------------------------------------------------- Education */

describe('AdminSectionEducation', () => {
  const mount = (model: any = [education(1), education(2), education(3)]) =>
    mountSuspended(AdminSectionEducation, { props: { model } })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    const e = education(3)
    expect(val(c, '#education-2-school')).toBe(e.school)
    expect(val(c, '#education-2-credential')).toBe(e.credential)
    expect(val(c, '#education-2-start')).toBe(e.start)
    expect(val(c, '#education-2-end')).toBe(e.end)
  })

  it('adds an entry whose four keys are all empty strings', async () => {
    const c = await mount([])
    await c.find('button.add-item').trigger('click')
    await submit(c)
    expect(lastSave(c)).toEqual([{ school: '', credential: '', start: '', end: '' }])
  })

  it('saves every edited field to its own key', async () => {
    const c = await mount()
    await c.find('#education-1-school').setValue('S')
    await c.find('#education-1-credential').setValue('C')
    await c.find('#education-1-start').setValue('1999')
    await c.find('#education-1-end').setValue('2003')
    await submit(c)
    expect(lastSave(c)[1]).toEqual({ school: 'S', credential: 'C', start: '1999', end: '2003' })
  })
})

/* ---------------------------------------------------------- Certifications */

describe('AdminSectionCertifications', () => {
  const mount = (model: any = [certification(1), certification(2), certification(3)]) =>
    mountSuspended(AdminSectionCertifications, { props: { model } })

  it('adds a certification with the right empty shape', async () => {
    const c = await mountSuspended(AdminSectionCertifications, {
      props: { model: structuredClone(validPortfolio.certifications) },
    })
    await c.find('button.add-item').trigger('click')
    await c.find('form').trigger('submit')

    const saved = c.emitted('save')?.[0]?.[0] as unknown[]
    expect(saved.at(-1)).toMatchObject({ name: '', issuer: '', year: '' })
  })

  it('a new certification has no credential keys at all', async () => {
    const c = await mount([])
    await c.find('button.add-item').trigger('click')
    await submit(c)
    expect(lastSave(c)[0]).toEqual({ name: '', issuer: '', year: '' })
    expect(lastSave(c)[0]).not.toHaveProperty('credentialUrl')
    expect(lastSave(c)[0]).not.toHaveProperty('credentialId')
  })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    expect(val(c, '#certification-0-name')).toBe('Cert 1')
    expect(val(c, '#certification-0-issuer')).toBe('Issuer 1')
    expect(val(c, '#certification-0-year')).toBe('2021')
    expect(val(c, '#certification-0-url')).toBe('https://cred1.example.com')
    expect(val(c, '#certification-0-id')).toBe('ID-1')
  })

  it('a certification without credential details shows empty boxes and saves WITHOUT the keys', async () => {
    const c = await mount()
    expect(val(c, '#certification-1-url')).toBe('')
    expect(val(c, '#certification-1-id')).toBe('')
    await submit(c)
    expect(lastSave(c)[1]).toEqual({ name: 'Cert 2', issuer: 'Issuer 2', year: '2022' })
    expect(lastSave(c)[1]).not.toHaveProperty('credentialUrl')
    expect(lastSave(c)[1]).not.toHaveProperty('credentialId')
  })

  it('keeps credential details the owner left alone', async () => {
    const c = await mount()
    await submit(c)
    expect(lastSave(c)[0]).toEqual(certification(1))
  })

  it('a cleared credential URL is absent (z.url() rejects ""), the ID is kept', async () => {
    const c = await mount()
    await c.find('#certification-0-url').setValue('')
    await submit(c)
    expect(lastSave(c)[0]).not.toHaveProperty('credentialUrl')
    expect(lastSave(c)[0].credentialId).toBe('ID-1')
  })

  it('a cleared credential ID is absent (min(1) rejects ""), the URL is kept', async () => {
    const c = await mount()
    await c.find('#certification-0-id').setValue('')
    await submit(c)
    expect(lastSave(c)[0]).not.toHaveProperty('credentialId')
    expect(lastSave(c)[0].credentialUrl).toBe('https://cred1.example.com')
  })

  it('whitespace-only credential fields are absent', async () => {
    const c = await mount()
    await c.find('#certification-0-url').setValue('  ')
    await c.find('#certification-0-id').setValue('  ')
    await submit(c)
    expect(lastSave(c)[0]).not.toHaveProperty('credentialUrl')
    expect(lastSave(c)[0]).not.toHaveProperty('credentialId')
  })

  it('credential details typed into a certification that had none are saved on that row only', async () => {
    const c = await mount()
    await c.find('#certification-1-url').setValue('https://new.example.com')
    await c.find('#certification-1-id').setValue('NEW-1')
    await submit(c)
    expect(lastSave(c)[1]).toEqual({
      name: 'Cert 2',
      issuer: 'Issuer 2',
      year: '2022',
      credentialUrl: 'https://new.example.com',
      credentialId: 'NEW-1',
    })
    expect(lastSave(c)[2]).toEqual(certification(3))
  })

  it('moving a certification carries its credential details with it', async () => {
    const c = await mount()
    await c.findAll('button.move-down')[0]!.trigger('click')
    await submit(c)
    expect(lastSave(c)[1]).toEqual(certification(1))
    expect(lastSave(c)[0]).toEqual(certification(2))
    expect(lastSave(c)[0]).not.toHaveProperty('credentialUrl')
  })

  it('saves every edited field to its own key', async () => {
    const c = await mount()
    await c.find('#certification-2-name').setValue('N')
    await c.find('#certification-2-issuer').setValue('I')
    await c.find('#certification-2-year').setValue('2019')
    await submit(c)
    expect(lastSave(c)[2]).toMatchObject({ name: 'N', issuer: 'I', year: '2019' })
  })
})

/* ------------------------------------------------------------------ Skills */

describe('AdminSectionSkills', () => {
  const model = () => ({ groups: [group(1), group(2), group(3)] })
  const mount = (m: any = model()) => mountSuspended(AdminSectionSkills, { props: { model: m } })
  const groups = (c: Wrapper) => c.findAll('.group-row')
  /** A control inside group g's own row actions, not a nested skill's. */
  const groupBtn = (c: Wrapper, g: number, cls: string) =>
    groups(c)[g]!.find(`:scope > .row-actions > button.${cls}`)
  const skillRows = (c: Wrapper, g: number) => groups(c)[g]!.findAll('.skill-row')
  const skillBtn = (c: Wrapper, g: number, s: number, cls: string) =>
    skillRows(c, g)[s]!.find(`:scope > .row-actions > button.${cls}`)

  it('renders a row per group and a nested row per skill', async () => {
    const c = await mount()
    expect(groups(c)).toHaveLength(3)
    expect(skillRows(c, 0)).toHaveLength(3)
    expect(skillRows(c, 2)).toHaveLength(3)
    // Group rows and skill rows are both list rows.
    expect(c.findAll('.list-row')).toHaveLength(3 + 9)
  })

  it('puts each field in the right control', async () => {
    const c = await mount()
    expect(val(c, '#skills-group-1-name')).toBe('Group 2')
    expect(val(c, '#skills-group-1-item-2-name')).toBe('Skill 2.3')
    expect(val(c, '#skills-group-1-item-2-icon')).toBe('icon:2-3')
    expect(val(c, '#skills-group-1-item-2-level')).toBe('core')
    expect(val(c, '#skills-group-1-item-1-level')).toBe('familiar')
    expect(val(c, '#skills-group-0-item-0-level')).toBe('working')
  })

  it('offers exactly the three levels the schema allows', async () => {
    const c = await mount()
    const options = c.findAll('#skills-group-0-item-0-level option').map((o) => (o.element as HTMLOptionElement).value)
    expect(options).toEqual(['core', 'working', 'familiar'])
  })

  it('labels every control and gives each a unique id, nested ones included', async () => {
    expectEveryControlLabelled(await mount())
  })

  it('saves an untouched model back unchanged', async () => {
    const c = await mount()
    await submit(c)
    expect(lastSave(c)).toEqual(model())
  })

  it('saves in the { groups } shape the section expects', async () => {
    const c = await mount()
    await submit(c)
    expect(Object.keys(lastSave(c))).toEqual(['groups'])
  })

  describe('groups', () => {
    it('adds a group with a name and no items', async () => {
      const c = await mount()
      await c.find('button.add-group').trigger('click')
      expect(groups(c)).toHaveLength(4)
      await submit(c)
      expect(lastSave(c).groups).toHaveLength(4)
      expect(lastSave(c).groups.at(-1)).toEqual({ name: '', items: [] })
      expect(lastSave(c).groups.slice(0, 3)).toEqual(model().groups)
    })

    it('add-group is the only add-item button at the top level of the form', async () => {
      const c = await mount()
      expect(c.findAll('button.add-item')).toHaveLength(1)
      expect(c.find('button.add-item').classes()).toContain('add-group')
    })

    it('removes a group from the MIDDLE with all its skills, leaving the neighbours intact', async () => {
      const c = await mount()
      await groupBtn(c, 1, 'remove-item').trigger('click')
      expect(groups(c)).toHaveLength(2)
      await submit(c)
      expect(lastSave(c).groups).toEqual([model().groups[0], model().groups[2]])
    })

    it('moves a group down carrying its skills', async () => {
      const m = model().groups
      const c = await mount()
      await groupBtn(c, 0, 'move-down').trigger('click')
      await submit(c)
      expect(lastSave(c).groups).toEqual([m[1], m[0], m[2]])
    })

    it('moves a group up carrying its skills', async () => {
      const m = model().groups
      const c = await mount()
      await groupBtn(c, 2, 'move-up').trigger('click')
      await submit(c)
      expect(lastSave(c).groups).toEqual([m[0], m[2], m[1]])
    })

    it('the first group cannot move up and the last cannot move down', async () => {
      const c = await mount()
      expect(groupBtn(c, 0, 'move-up').attributes('disabled')).toBeDefined()
      expect(groupBtn(c, 2, 'move-down').attributes('disabled')).toBeDefined()
    })

    it('renaming a group saves under that group only', async () => {
      const c = await mount()
      await c.find('#skills-group-1-name').setValue('Backend')
      await submit(c)
      expect(lastSave(c).groups.map((g: any) => g.name)).toEqual(['Group 1', 'Backend', 'Group 3'])
      expect(lastSave(c).groups[1].items).toEqual(group(2).items)
    })

    it('a group row is titled with its name', async () => {
      const c = await mount()
      expect(groups(c)[1]!.find(':scope > legend').text()).toBe('Group 2')
    })
  })

  describe('skills inside a group', () => {
    it('adds a blank skill to the group whose button was clicked, and to no other', async () => {
      const c = await mount()
      await groups(c)[1]!.find('button.add-skill').trigger('click')
      expect(skillRows(c, 1)).toHaveLength(4)
      expect(skillRows(c, 0)).toHaveLength(3)
      await submit(c)
      const g = lastSave(c).groups
      expect(g[1].items).toHaveLength(4)
      expect(g[1].items.at(-1)).toEqual({ name: '', icon: '', level: 'working' })
      expect(g[0]).toEqual(group(1))
      expect(g[2]).toEqual(group(3))
    })

    it('removes a skill from the MIDDLE of its group, leaving its neighbours and other groups alone', async () => {
      const c = await mount()
      await skillBtn(c, 1, 1, 'remove-item').trigger('click')
      expect(skillRows(c, 1)).toHaveLength(2)
      await submit(c)
      const g = lastSave(c).groups
      expect(g[1].items).toEqual([group(2).items[0], group(2).items[2]])
      expect(g[0]).toEqual(group(1))
      expect(g[2]).toEqual(group(3))
    })

    it('reorders skills within one group and only that group', async () => {
      const c = await mount()
      await skillBtn(c, 1, 0, 'move-down').trigger('click')
      await submit(c)
      const g = lastSave(c).groups
      expect(g[1].items).toEqual([group(2).items[1], group(2).items[0], group(2).items[2]])
      expect(g[0]).toEqual(group(1))
      expect(g[2]).toEqual(group(3))
    })

    it('moves a skill up', async () => {
      const c = await mount()
      await skillBtn(c, 2, 2, 'move-up').trigger('click')
      await submit(c)
      const items = group(3).items
      expect(lastSave(c).groups[2].items).toEqual([items[0], items[2], items[1]])
    })

    it('the first skill cannot move up and the last cannot move down, in every group', async () => {
      const c = await mount()
      for (let g = 0; g < 3; g++) {
        expect(skillBtn(c, g, 0, 'move-up').attributes('disabled')).toBeDefined()
        expect(skillBtn(c, g, 2, 'move-down').attributes('disabled')).toBeDefined()
        expect(skillBtn(c, g, 1, 'move-up').attributes('disabled')).toBeUndefined()
      }
    })

    it('edits a skill name, icon and level on the right skill', async () => {
      const c = await mount()
      await c.find('#skills-group-2-item-1-name').setValue('Rust')
      await c.find('#skills-group-2-item-1-icon').setValue('simple-icons:rust')
      await c.find('#skills-group-2-item-1-level').setValue('core')
      await submit(c)
      const g = lastSave(c).groups
      expect(g[2].items[1]).toEqual({ name: 'Rust', icon: 'simple-icons:rust', level: 'core' })
      expect(g[2].items[0]).toEqual(group(3).items[0])
      expect(g[2].items[2]).toEqual(group(3).items[2])
      expect(g[1]).toEqual(group(2))
    })

    it('a skill row is titled with its name', async () => {
      const c = await mount()
      expect(skillRows(c, 0)[0]!.find(':scope > legend').text()).toBe('Skill 1.1')
    })

    it('a group can end up with no skills', async () => {
      const c = await mount({ groups: [{ name: 'Solo', items: [group(1).items[0]] }] })
      await skillBtn(c, 0, 0, 'remove-item').trigger('click')
      await submit(c)
      expect(lastSave(c).groups).toEqual([{ name: 'Solo', items: [] }])
    })

    it('a skill moved after its group was moved still lands in the right group', async () => {
      const c = await mount()
      await groupBtn(c, 0, 'move-down').trigger('click') // now: G2, G1, G3
      await skillBtn(c, 1, 0, 'move-down').trigger('click') // G1's first skill
      await submit(c)
      const g = lastSave(c).groups
      expect(g[0]).toEqual(group(2))
      expect(g[1].items).toEqual([group(1).items[1], group(1).items[0], group(1).items[2]])
      expect(g[1].name).toBe('Group 1')
    })
  })

  describe('change, mutation and re-seeding', () => {
    it('emits change for every kind of edit and not on mount or submit', async () => {
      const c = await mount()
      expect(c.emitted('change')).toBeUndefined()
      await c.find('button.add-group').trigger('click')
      await groups(c)[0]!.find('button.add-skill').trigger('click')
      await skillBtn(c, 0, 0, 'move-down').trigger('click')
      await skillBtn(c, 0, 0, 'remove-item').trigger('click')
      await groupBtn(c, 0, 'move-down').trigger('click')
      await groupBtn(c, 0, 'remove-item').trigger('click')
      await c.find('#skills-group-0-name').setValue('x')
      await c.find('#skills-group-0-item-0-name').setValue('y')
      await c.find('#skills-group-0-item-0-level').setValue('core')
      expect(c.emitted('change')!.length).toBeGreaterThanOrEqual(9)
      const before = c.emitted('change')!.length
      await submit(c)
      expect(c.emitted('change')).toHaveLength(before)
    })

    it('none of the row buttons submits the form', async () => {
      const c = await mount()
      await c.find('button.add-group').trigger('click')
      await groups(c)[0]!.find('button.add-skill').trigger('click')
      await skillBtn(c, 0, 0, 'move-down').trigger('click')
      await skillBtn(c, 0, 0, 'remove-item').trigger('click')
      expect(c.emitted('save')).toBeUndefined()
      expect(c.find('button.add-skill').attributes('type')).toBe('button')
      expect(c.find('button.add-group').attributes('type')).toBe('button')
    })

    it('never mutates the prop, including nested skills', async () => {
      const m = model()
      const c = await mount(m)
      await c.find('button.add-group').trigger('click')
      await groups(c)[0]!.find('button.add-skill').trigger('click')
      await skillBtn(c, 1, 0, 'move-down').trigger('click')
      await skillBtn(c, 2, 1, 'remove-item').trigger('click')
      await groupBtn(c, 0, 'move-down').trigger('click')
      await c.find('#skills-group-0-item-0-level').setValue('core')
      await submit(c)
      expect(m).toEqual(model())
    })

    it('works when the prop is a reactive proxy, as it is inside the real editor', async () => {
      const c = await mount(reactive(model()))
      await groupBtn(c, 0, 'move-down').trigger('click')
      await submit(c)
      expect(lastSave(c).groups.map((g: any) => g.name)).toEqual(['Group 2', 'Group 1', 'Group 3'])
    })

    it('keeps an unsaved edit when the model prop is replaced', async () => {
      const c = await mount()
      await c.find('#skills-group-0-name').setValue('Typed')
      const fresh = model()
      fresh.groups[0]!.name = 'From server'
      await c.setProps({ model: fresh })
      expect(val(c, '#skills-group-0-name')).toBe('Typed')
    })

    it("takes the server's copy when nothing was typed since saving", async () => {
      const c = await mount()
      await c.find('#skills-group-0-name').setValue('Typed')
      await submit(c)
      const fresh = model()
      fresh.groups[0]!.name = 'From server'
      await c.setProps({ model: fresh })
      expect(val(c, '#skills-group-0-name')).toBe('From server')
    })

    it('keeps a removal made after submit while the save was in flight', async () => {
      const c = await mount()
      await submit(c)
      await groupBtn(c, 0, 'remove-item').trigger('click')
      await c.setProps({ model: model() })
      expect(groups(c)).toHaveLength(2)
    })
  })
})

/* ------------------------------------------------------- saving in flight */

/*
 * The editor shell ignores a second submit while a save is in flight. If the
 * section still treated that submit as "handed over", its draft would look
 * saved, and the first response would re-seed it and wipe what was typed in
 * between. So while `saving` is true the section must neither emit nor move
 * its baseline, and must not offer a Save button that can be pressed.
 */
const savingCases = [
  { name: 'Skills', component: AdminSectionSkills, model: () => ({ groups: [group(1)] }), field: '#skills-group-0-name' },
  { name: 'Projects', component: AdminSectionProjects, model: () => [project(1)], field: '#project-0-title' },
  { name: 'Experience', component: AdminSectionExperience, model: () => [experience(1)], field: '#experience-0-company' },
  { name: 'Education', component: AdminSectionEducation, model: () => [education(1)], field: '#education-0-school' },
  { name: 'Certifications', component: AdminSectionCertifications, model: () => [certification(1)], field: '#certification-0-name' },
] as const

describe.each(savingCases)('$name: while a save is in flight', (k) => {
  const mount = (props: Record<string, unknown> = {}) =>
    mountSuspended(k.component as any, { props: { model: k.model(), ...props } })
  const saveButton = (c: Wrapper) => c.find('button[type="submit"]')

  it('enables Save when idle and disables it while saving', async () => {
    const c = await mount({ saving: false })
    expect(saveButton(c).attributes('disabled')).toBeUndefined()
    await c.setProps({ saving: true })
    expect(saveButton(c).attributes('disabled')).toBeDefined()
    await c.setProps({ saving: false })
    expect(saveButton(c).attributes('disabled')).toBeUndefined()
  })

  it('works with no saving prop at all (defaults to idle)', async () => {
    const c = await mount()
    expect(saveButton(c).attributes('disabled')).toBeUndefined()
    await submit(c)
    expect(c.emitted('save')).toHaveLength(1)
  })

  it('a second submit while saving emits nothing (Enter in a field still submits the form)', async () => {
    const c = await mount({ saving: false })
    await c.find(k.field).setValue('A')
    await submit(c)
    expect(c.emitted('save')).toHaveLength(1)

    // The parent has started the request but has not replaced `model` yet.
    await c.setProps({ saving: true })
    await c.find(k.field).setValue('A and B')
    await submit(c)
    expect(c.emitted('save')).toHaveLength(1)
  })

  it('the typing done while saving is not lost when the first response arrives', async () => {
    const c = await mount({ saving: false })
    await c.find(k.field).setValue('A')
    await submit(c)
    await c.setProps({ saving: true })
    await c.find(k.field).setValue('A and B')
    await submit(c) // swallowed
    await c.setProps({ saving: false, model: k.model() })
    expect(val(c, k.field)).toBe('A and B')
  })

  it('once saving ends, a submit goes through again with the latest draft', async () => {
    const c = await mount({ saving: true })
    await c.find(k.field).setValue('Later')
    await submit(c)
    expect(c.emitted('save')).toBeUndefined()
    await c.setProps({ saving: false })
    await submit(c)
    expect(c.emitted('save')).toHaveLength(1)
  })
})
