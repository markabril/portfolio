// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AdminField from '~/components/admin/AdminField.vue'
import AdminSectionMeta from '~/components/admin/AdminSectionMeta.vue'
import AdminSectionProfile from '~/components/admin/AdminSectionProfile.vue'
import AdminSectionAbout from '~/components/admin/AdminSectionAbout.vue'
import AdminSectionContact from '~/components/admin/AdminSectionContact.vue'
import AdminSectionTheme from '~/components/admin/AdminSectionTheme.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

/** The control a visible label points at, found the way a screen reader would. */
function byLabel(c: Wrapper, text: string) {
  const label = c.findAll('label').find((l) => l.text() === text)
  if (!label) throw new Error(`no label "${text}"; have: ${c.findAll('label').map((l) => l.text()).join(' | ')}`)
  const target = c.find(`[id="${label.attributes('for')}"]`)
  if (!target.exists()) throw new Error(`label "${text}" points at a missing id`)
  return target
}
const valueOf = (c: Wrapper, text: string) => (byLabel(c, text).element as HTMLInputElement).value
const lastSave = (c: Wrapper) => c.emitted('save')?.at(-1)?.[0] as Record<string, any>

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

describe('AdminField', () => {
  it('binds the label to the input and emits what is typed', async () => {
    const c = await mountSuspended(AdminField, { props: { id: 'x', label: 'Thing', modelValue: 'a' } })
    expect(c.find('label[for="x"]').text()).toBe('Thing')
    await c.find('input#x').setValue('b')
    expect(c.emitted('update:modelValue')?.[0]).toEqual(['b'])
  })

  it('renders a textarea for type=textarea, honouring rows', async () => {
    const c = await mountSuspended(AdminField, {
      props: { id: 'x', label: 'Thing', modelValue: 'a', type: 'textarea', rows: 14 },
    })
    expect(c.find('input').exists()).toBe(false)
    expect(c.find('textarea#x').attributes('rows')).toBe('14')
    await c.find('textarea#x').setValue('b')
    expect(c.emitted('update:modelValue')?.[0]).toEqual(['b'])
  })

  it('passes the colour type through to the input', async () => {
    const c = await mountSuspended(AdminField, {
      props: { id: 'x', label: 'Thing', modelValue: '#ffffff', type: 'color' },
    })
    expect(c.find('input#x').attributes('type')).toBe('color')
  })

  it('shows the hint and ties it to the control for assistive tech', async () => {
    const c = await mountSuspended(AdminField, {
      props: { id: 'x', label: 'Thing', modelValue: '', hint: 'Be careful.' },
    })
    const hint = c.find('.hint')
    expect(hint.text()).toBe('Be careful.')
    expect(c.find('input#x').attributes('aria-describedby')).toBe(hint.attributes('id'))
  })

  it('has no hint element and no aria-describedby without a hint', async () => {
    const c = await mountSuspended(AdminField, { props: { id: 'x', label: 'Thing', modelValue: '' } })
    expect(c.find('.hint').exists()).toBe(false)
    expect(c.find('input#x').attributes('aria-describedby')).toBeUndefined()
  })
})

describe('AdminSectionMeta', () => {
  it('shows the current values in labelled fields', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: validPortfolio.meta } })
    const title = c.find('input#meta-title')
    expect((title.element as HTMLInputElement).value).toBe(validPortfolio.meta.title)
    expect(c.find('label[for="meta-title"]').exists()).toBe(true)
  })

  it('puts each schema field in the right control', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: validPortfolio.meta } })
    const m = validPortfolio.meta
    expect(valueOf(c, 'Browser tab / search title')).toBe(m.title)
    expect(valueOf(c, 'Search description')).toBe(m.description)
    expect(valueOf(c, 'Site address')).toBe(m.url)
    expect(valueOf(c, 'Social preview image path')).toBe(m.ogImage)
    expect(valueOf(c, 'Language code')).toBe(m.locale)
    expect(byLabel(c, 'Search description').element.tagName).toBe('TEXTAREA')
    expect(byLabel(c, 'Site address').attributes('type')).toBe('url')
  })

  it('labels every control', async () => {
    expectEveryControlLabelled(await mountSuspended(AdminSectionMeta, { props: { model: validPortfolio.meta } }))
  })

  it('emits save with the edited value, and does not mutate the prop', async () => {
    const model = structuredClone(validPortfolio.meta)
    const c = await mountSuspended(AdminSectionMeta, { props: { model } })

    await c.find('input#meta-title').setValue('New title')
    await c.find('form').trigger('submit')

    expect(c.emitted('save')?.[0]?.[0]).toMatchObject({ title: 'New title' })
    expect(model.title).toBe(validPortfolio.meta.title)
  })

  it('saves every field, not only the edited one', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: clone(validPortfolio.meta) } })
    await c.find('input#meta-title').setValue('New title')
    await c.find('form').trigger('submit')
    expect(lastSave(c)).toEqual({ ...validPortfolio.meta, title: 'New title' })
  })

  it('emits change when a field is edited', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: validPortfolio.meta } })
    await c.find('input#meta-title').setValue('Edited')
    expect(c.emitted('change')).toBeTruthy()
  })

  it('does not emit change or save before anything is done', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: validPortfolio.meta } })
    expect(c.emitted('change')).toBeUndefined()
    expect(c.emitted('save')).toBeUndefined()
  })

  it('keeps showing what the owner typed after saving (a rejected save must not reset it)', async () => {
    const model = clone(validPortfolio.meta)
    const c = await mountSuspended(AdminSectionMeta, { props: { model } })
    await c.find('input#meta-title').setValue('Typed')
    await c.find('form').trigger('submit')
    expect((c.find('input#meta-title').element as HTMLInputElement).value).toBe('Typed')
    expect(model.title).toBe(validPortfolio.meta.title)
  })

  it('later edits do not alter an object that was already emitted', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: clone(validPortfolio.meta) } })
    await c.find('form').trigger('submit')
    const first = lastSave(c)
    await c.find('input#meta-title').setValue('Later')
    expect(first.title).toBe(validPortfolio.meta.title)
  })

  it('shows the new content when the model changes and the owner has typed nothing', async () => {
    const c = await mountSuspended(AdminSectionMeta, { props: { model: clone(validPortfolio.meta) } })
    await c.setProps({ model: { ...validPortfolio.meta, title: 'From server' } })
    expect((c.find('input#meta-title').element as HTMLInputElement).value).toBe('From server')
  })
})

describe('AdminSectionProfile', () => {
  const mount = (model = clone(validPortfolio.profile)) =>
    mountSuspended(AdminSectionProfile, { props: { model } })

  it('edits socials as a list, and can add and remove one', async () => {
    const c = await mountSuspended(AdminSectionProfile, {
      props: { model: structuredClone(validPortfolio.profile) },
    })
    const before = c.findAll('.social-row').length

    await c.find('button.add-social').trigger('click')
    expect(c.findAll('.social-row')).toHaveLength(before + 1)

    await c.findAll('button.remove-social')[0]!.trigger('click')
    expect(c.findAll('.social-row')).toHaveLength(before)
  })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    const p = validPortfolio.profile
    expect(valueOf(c, 'Name')).toBe(p.name)
    expect(valueOf(c, 'Initials')).toBe(p.initials)
    expect(valueOf(c, 'Role')).toBe(p.role)
    expect(valueOf(c, 'Tagline')).toBe(p.tagline)
    expect(valueOf(c, 'Location')).toBe(p.location)
    expect(valueOf(c, 'Avatar image path')).toBe(p.avatar)
    expect(valueOf(c, 'Resume link')).toBe(p.resumeUrl)
    expect(valueOf(c, 'Availability label')).toBe(p.availability.label)
    expect(valueOf(c, 'Availability')).toBe(p.availability.status)
  })

  it('offers exactly the three availability statuses the schema allows', async () => {
    const c = await mount()
    const options = byLabel(c, 'Availability').findAll('option').map((o) => (o.element as HTMLOptionElement).value)
    expect(options).toEqual(['open', 'limited', 'closed'])
  })

  it('shows the existing socials in their rows', async () => {
    const c = await mount()
    const row = c.findAll('.social-row')[0]!
    const inputs = row.findAll('input').map((i) => (i.element as HTMLInputElement).value)
    expect(inputs).toEqual(['github', 'GitHub', 'https://github.com/example'])
  })

  it('labels every control, including each social row', async () => {
    const c = await mount()
    await c.find('button.add-social').trigger('click')
    expectEveryControlLabelled(c)
  })

  it('saves edits to simple, availability and social fields together', async () => {
    const c = await mount()
    await byLabel(c, 'Name').setValue('New Name')
    await byLabel(c, 'Availability').setValue('closed')
    await byLabel(c, 'Availability label').setValue('Not taking work')
    await c.findAll('.social-row')[0]!.findAll('input')[2]!.setValue('https://github.com/other')
    await c.find('form').trigger('submit')
    const saved = lastSave(c)
    expect(saved.name).toBe('New Name')
    expect(saved.availability).toEqual({ status: 'closed', label: 'Not taking work' })
    expect(saved.socials).toEqual([{ platform: 'github', label: 'GitHub', url: 'https://github.com/other' }])
    expect(saved.role).toBe(validPortfolio.profile.role)
  })

  it('adds a blank social with an https:// starting point', async () => {
    const c = await mount()
    await c.find('button.add-social').trigger('click')
    await c.find('form').trigger('submit')
    expect(lastSave(c).socials.at(-1)).toEqual({ platform: '', label: '', url: 'https://' })
  })

  it('removes the social that was clicked, not another one', async () => {
    const model = clone(validPortfolio.profile)
    model.socials.push({ platform: 'linkedin', label: 'LinkedIn', url: 'https://linkedin.com/in/x' })
    const c = await mount(model)
    await c.findAll('button.remove-social')[0]!.trigger('click')
    await c.find('form').trigger('submit')
    expect(lastSave(c).socials.map((s: { platform: string }) => s.platform)).toEqual(['linkedin'])
  })

  it('emits change on add and on remove', async () => {
    const c = await mount()
    await c.find('button.add-social').trigger('click')
    expect(c.emitted('change')).toHaveLength(1)
    await c.findAll('button.remove-social')[0]!.trigger('click')
    expect(c.emitted('change')).toHaveLength(2)
  })

  it('never mutates the prop, even for nested social and list edits', async () => {
    const model = clone(validPortfolio.profile)
    const c = await mount(model)
    await c.find('button.add-social').trigger('click')
    await c.findAll('button.remove-social')[0]!.trigger('click')
    await c.findAll('.social-row')[0]!.findAll('input')[0]!.setValue('mastodon')
    await byLabel(c, 'Availability').setValue('limited')
    await c.find('form').trigger('submit')
    expect(model).toEqual(validPortfolio.profile)
  })

  it('the add and remove buttons are real buttons that do not submit the form', async () => {
    const c = await mount()
    expect(c.find('button.add-social').attributes('type')).toBe('button')
    expect(c.find('button.remove-social').attributes('type')).toBe('button')
    await c.find('button.add-social').trigger('click')
    expect(c.emitted('save')).toBeUndefined()
  })
})

describe('AdminSectionAbout', () => {
  const mount = (model = clone(validPortfolio.about)) =>
    mountSuspended(AdminSectionAbout, { props: { model } })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    expect(valueOf(c, 'Heading')).toBe(validPortfolio.about.heading)
    expect(valueOf(c, 'Body')).toBe(validPortfolio.about.body)
    const row = c.findAll('.highlight-row')[0]!
    expect(row.findAll('input').map((i) => (i.element as HTMLInputElement).value)).toEqual(['6', 'yrs', 'shipping'])
  })

  it('has a tall Markdown body that says raw HTML is discarded', async () => {
    const c = await mount()
    const body = byLabel(c, 'Body')
    expect(body.element.tagName).toBe('TEXTAREA')
    expect(body.attributes('rows')).toBe('14')
    expect(c.find('.hint').text()).toBe('Markdown. Raw HTML is discarded by design.')
  })

  it('labels every control', async () => {
    const c = await mount()
    await c.find('button.add-highlight').trigger('click')
    expectEveryControlLabelled(c)
  })

  it('adds and removes highlights', async () => {
    const c = await mount()
    await c.find('button.add-highlight').trigger('click')
    expect(c.findAll('.highlight-row')).toHaveLength(2)
    await c.findAll('button.remove-highlight')[0]!.trigger('click')
    expect(c.findAll('.highlight-row')).toHaveLength(1)
    expect(c.emitted('change')).toHaveLength(2)
  })

  it('removes the highlight that was clicked', async () => {
    const model = clone(validPortfolio.about)
    model.highlights.push({ value: '40', label: 'projects' })
    const c = await mount(model)
    await c.findAll('button.remove-highlight')[0]!.trigger('click')
    await c.find('form').trigger('submit')
    expect(lastSave(c).highlights).toEqual([{ value: '40', label: 'projects' }])
  })

  it('does not invent an empty unit: a highlight without a unit saves without the key', async () => {
    const model = clone(validPortfolio.about)
    model.highlights = [{ value: '40', label: 'projects' }]
    const c = await mount(model)
    await c.find('form').trigger('submit')
    expect(lastSave(c).highlights[0]).toEqual({ value: '40', label: 'projects' })
    expect('unit' in lastSave(c).highlights[0]).toBe(false)
  })

  it('drops the unit when the owner clears it, and keeps it when filled in', async () => {
    const c = await mount()
    await c.findAll('.highlight-row')[0]!.findAll('input')[1]!.setValue('')
    await c.find('form').trigger('submit')
    expect('unit' in lastSave(c).highlights[0]).toBe(false)

    await c.findAll('.highlight-row')[0]!.findAll('input')[1]!.setValue('yrs')
    await c.find('form').trigger('submit')
    expect(lastSave(c).highlights[0].unit).toBe('yrs')
  })

  it('a freshly added highlight has no unit key until one is typed', async () => {
    const c = await mount()
    await c.find('button.add-highlight').trigger('click')
    await c.find('form').trigger('submit')
    expect(lastSave(c).highlights.at(-1)).toEqual({ value: '', label: '' })
  })

  it('saves edits and never mutates the prop', async () => {
    const model = clone(validPortfolio.about)
    const c = await mount(model)
    await byLabel(c, 'Heading').setValue('Who I am')
    await byLabel(c, 'Body').setValue('# New')
    await c.findAll('.highlight-row')[0]!.findAll('input')[0]!.setValue('7')
    await c.find('button.add-highlight').trigger('click')
    await c.find('form').trigger('submit')
    const saved = lastSave(c)
    expect(saved.heading).toBe('Who I am')
    expect(saved.body).toBe('# New')
    expect(saved.highlights[0]).toEqual({ value: '7', unit: 'yrs', label: 'shipping' })
    expect(model).toEqual(validPortfolio.about)
    expect(c.emitted('change')).toBeTruthy()
  })
})

describe('AdminSectionContact', () => {
  const mount = (model = clone(validPortfolio.contact)) =>
    mountSuspended(AdminSectionContact, { props: { model } })

  it('puts each schema field in the right control', async () => {
    const c = await mount()
    const k = validPortfolio.contact
    expect(valueOf(c, 'Heading')).toBe(k.heading)
    expect(valueOf(c, 'Intro text')).toBe(k.body)
    expect(valueOf(c, 'Where messages are delivered')).toBe(k.email)
    expect(valueOf(c, 'Message shown after sending')).toBe(k.successMessage)
    expect(byLabel(c, 'Intro text').element.tagName).toBe('TEXTAREA')
    expect(byLabel(c, 'Intro text').attributes('rows')).toBe('3')
    expect(byLabel(c, 'Where messages are delivered').attributes('type')).toBe('email')
  })

  it('labels every control', async () => {
    expectEveryControlLabelled(await mount())
  })

  it('saves edits and never mutates the prop', async () => {
    const model = clone(validPortfolio.contact)
    const c = await mount(model)
    await byLabel(c, 'Where messages are delivered').setValue('me@example.org')
    await c.find('form').trigger('submit')
    expect(lastSave(c)).toEqual({ ...validPortfolio.contact, email: 'me@example.org' })
    expect(model).toEqual(validPortfolio.contact)
    expect(c.emitted('change')).toBeTruthy()
  })
})

describe('AdminSectionTheme', () => {
  const mount = (model = clone(validPortfolio.theme)) =>
    mountSuspended(AdminSectionTheme, { props: { model } })

  it('offers colour inputs for both accents', async () => {
    const c = await mountSuspended(AdminSectionTheme, { props: { model: validPortfolio.theme } })
    expect(c.find('input#theme-accent').attributes('type')).toBe('color')
    expect(c.find('input#theme-accent-alt').attributes('type')).toBe('color')
  })

  it('puts each colour in its own input, not swapped', async () => {
    const c = await mount()
    expect((c.find('input#theme-accent').element as HTMLInputElement).value).toBe(validPortfolio.theme.accent)
    expect((c.find('input#theme-accent-alt').element as HTMLInputElement).value).toBe(validPortfolio.theme.accentAlt)
    expect(validPortfolio.theme.accent).not.toBe(validPortfolio.theme.accentAlt)
  })

  it('labels both inputs and explains what they drive', async () => {
    const c = await mount()
    expectEveryControlLabelled(c)
    expect(c.text()).toContain('These drive the whole gradient palette.')
  })

  it('saves each colour to the right key and never mutates the prop', async () => {
    const model = clone(validPortfolio.theme)
    const c = await mount(model)
    await c.find('input#theme-accent').setValue('#112233')
    await c.find('input#theme-accent-alt').setValue('#445566')
    await c.find('form').trigger('submit')
    expect(lastSave(c)).toEqual({ accent: '#112233', accentAlt: '#445566' })
    expect(model).toEqual(validPortfolio.theme)
    expect(c.emitted('change')).toHaveLength(2)
  })
})

/*
 * After a successful save the editor swaps in the server's copy of the document,
 * which changes every section's `model` prop. That refresh must never wipe what
 * the owner typed while the save was in flight.
 */
describe('draft survives a refreshed model prop', () => {
  const cases = [
    { name: 'Meta', component: AdminSectionMeta, model: () => clone(validPortfolio.meta), field: '#meta-title', server: { title: 'From server' } },
    { name: 'Profile', component: AdminSectionProfile, model: () => clone(validPortfolio.profile), field: '#profile-name', server: { name: 'From server' } },
    { name: 'About', component: AdminSectionAbout, model: () => clone(validPortfolio.about), field: '#about-heading', server: { heading: 'From server' } },
    { name: 'Contact', component: AdminSectionContact, model: () => clone(validPortfolio.contact), field: '#contact-heading', server: { heading: 'From server' } },
    { name: 'Theme', component: AdminSectionTheme, model: () => clone(validPortfolio.theme), field: '#theme-accent', server: { accent: '#010203' } },
  ] as const

  const fieldValue = (c: Wrapper, selector: string) => (c.find(selector).element as HTMLInputElement).value
  const typed = (name: string) => (name === 'Theme' ? '#abcdef' : 'Typed by owner')

  for (const k of cases) {
    it(`${k.name}: keeps an unsaved edit when the model prop is replaced`, async () => {
      const c = await mountSuspended(k.component as any, { props: { model: k.model() } })
      await c.find(k.field).setValue(typed(k.name))
      await c.setProps({ model: { ...k.model(), ...k.server } })
      expect(fieldValue(c, k.field)).toBe(typed(k.name))
    })

    it(`${k.name}: takes the server's copy when the owner has typed nothing since saving`, async () => {
      const c = await mountSuspended(k.component as any, { props: { model: k.model() } })
      await c.find(k.field).setValue(typed(k.name))
      await c.find('form').trigger('submit')
      // The server answers with its own normalised copy; no edits since submit.
      await c.setProps({ model: { ...k.model(), ...k.server } })
      expect(fieldValue(c, k.field)).toBe(Object.values(k.server)[0])
    })

    it(`${k.name}: keeps an edit typed AFTER submit while the save was in flight`, async () => {
      const c = await mountSuspended(k.component as any, { props: { model: k.model() } })
      await c.find('form').trigger('submit')
      await c.find(k.field).setValue(typed(k.name))
      await c.setProps({ model: { ...k.model(), ...k.server } })
      expect(fieldValue(c, k.field)).toBe(typed(k.name))
    })
  }
})

/*
 * While a save is in flight the shell refuses a second one. The section must
 * refuse it FIRST: a submit that reaches snapshot() moves the draft's baseline,
 * so when the first save's response arrived the draft would look unedited and be
 * overwritten, silently losing what was typed after the first Save.
 */
describe('submits while a save is in flight', () => {
  const cases = [
    { name: 'Meta', component: AdminSectionMeta, model: () => clone(validPortfolio.meta), field: '#meta-title', server: { title: 'From server' } },
    { name: 'Profile', component: AdminSectionProfile, model: () => clone(validPortfolio.profile), field: '#profile-name', server: { name: 'From server' } },
    { name: 'About', component: AdminSectionAbout, model: () => clone(validPortfolio.about), field: '#about-heading', server: { heading: 'From server' } },
    { name: 'Contact', component: AdminSectionContact, model: () => clone(validPortfolio.contact), field: '#contact-heading', server: { heading: 'From server' } },
    { name: 'Theme', component: AdminSectionTheme, model: () => clone(validPortfolio.theme), field: '#theme-accent', server: { accent: '#010203' } },
  ] as const
  const typed = (name: string) => (name === 'Theme' ? '#abcdef' : 'Typed by owner')

  for (const k of cases) {
    it(`${k.name}: disables Save and emits nothing from a submit (Enter) while saving`, async () => {
      const c = await mountSuspended(k.component as any, { props: { model: k.model(), saving: true } })
      expect(c.find('button[type="submit"]').attributes('disabled')).toBeDefined()
      await c.find('form').trigger('submit')
      expect(c.emitted('save')).toBeUndefined()
    })

    it(`${k.name}: Save is enabled when not saving`, async () => {
      const c = await mountSuspended(k.component as any, { props: { model: k.model() } })
      expect(c.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
    })

    it(`${k.name}: a refused submit does not move the baseline, so a later refresh keeps the edit`, async () => {
      const c = await mountSuspended(k.component as any, { props: { model: k.model(), saving: true } })
      await c.find(k.field).setValue(typed(k.name))
      await c.find('form').trigger('submit') // refused: saving
      await c.setProps({ saving: false, model: { ...k.model(), ...k.server } })
      expect((c.find(k.field).element as HTMLInputElement).value).toBe(typed(k.name))
    })
  }
})
