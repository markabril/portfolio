// @vitest-environment nuxt
// tests/components/contact.test.ts
import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ContactSection from '~/components/sections/ContactSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const props = { contact: validPortfolio.contact, socials: validPortfolio.profile.socials }

describe('ContactSection', () => {
  it('labels every input', async () => {
    const c = await mountSuspended(ContactSection, { props })
    for (const id of ['contact-name', 'contact-email', 'contact-message']) {
      expect(c.find(`label[for="${id}"]`).exists()).toBe(true)
      expect(c.find(`#${id}`).exists()).toBe(true)
    }
  })

  it('hides the honeypot from users and assistive technology', async () => {
    const c = await mountSuspended(ContactSection, { props })
    const honeypot = c.find('input[name="company"]')
    expect(honeypot.exists()).toBe(true)
    expect(honeypot.attributes('tabindex')).toBe('-1')
    expect(honeypot.attributes('aria-hidden')).toBe('true')
  })

  it('exposes status messages to assistive technology', async () => {
    const c = await mountSuspended(ContactSection, { props })
    expect(c.find('[aria-live="polite"]').exists()).toBe(true)
  })

  // I4: client-side validation must mirror server/utils/contact-schema.ts
  // exactly, with a visible hint so a visitor knows *why* the message field
  // rejects short input, rather than a bare, unexplained browser bubble.
  it('validates client-side with the same bounds as the server schema', async () => {
    const c = await mountSuspended(ContactSection, { props })
    expect(c.find('form').attributes('novalidate')).toBeUndefined()

    const name = c.find('#contact-name')
    expect(name.attributes('minlength')).toBe('2')
    expect(name.attributes('maxlength')).toBe('80')

    const message = c.find('#contact-message')
    expect(message.attributes('minlength')).toBe('20')
    expect(message.attributes('maxlength')).toBe('2000')

    const hintId = message.attributes('aria-describedby')
    expect(hintId).toBeTruthy()
    const hint = c.find(`#${hintId}`)
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('20 characters')
  })

  it('shows the email address as a direct fallback link', async () => {
    const c = await mountSuspended(ContactSection, { props })
    const mailto = c.findAll('a').find((a) => a.attributes('href') === 'mailto:hello@example.com')
    expect(mailto).toBeTruthy()
  })

  it('shows the success message after a successful submit', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ ok: true }))
    const c = await mountSuspended(ContactSection, { props })
    await c.find('#contact-name').setValue('Jane Doe')
    await c.find('#contact-email').setValue('jane@example.com')
    await c.find('#contact-message').setValue('I would like to talk about a contract role.')
    await c.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 0))
    expect(c.text()).toContain(validPortfolio.contact.successMessage)
  })

  it('shows an error and keeps the draft when the request fails', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(new Error('network')))
    const c = await mountSuspended(ContactSection, { props })
    await c.find('#contact-name').setValue('Jane Doe')
    await c.find('#contact-email').setValue('jane@example.com')
    await c.find('#contact-message').setValue('I would like to talk about a contract role.')
    await c.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 0))
    expect(c.text()).toContain('could not be sent')
    expect((c.find('#contact-name').element as HTMLInputElement).value).toBe('Jane Doe')
  })

  // Task 19 audit, addendum item 5: 400/502/503 previously all rendered the
  // same "could not be sent" text. A 400 is the visitor's own fault (bad
  // input the server-side zod schema rejected) and is actionable by them; a
  // 5xx is an outage on our end. They now read differently, and only the
  // outage case offers the mailto fallback framing ("email me directly").
  it('tells the visitor to check the fields on a 400, distinct from a server outage', async () => {
    const error = Object.assign(new Error('Bad Request'), { statusCode: 400 })
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(error))
    const c = await mountSuspended(ContactSection, { props })
    await c.find('#contact-name').setValue('Jane Doe')
    await c.find('#contact-email').setValue('jane@example.com')
    await c.find('#contact-message').setValue('I would like to talk about a contract role.')
    await c.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 0))
    expect(c.text()).toContain('check')
    expect(c.text()).not.toContain('could not be sent')
    expect((c.find('#contact-name').element as HTMLInputElement).value).toBe('Jane Doe')
  })

  it('keeps the generic outage message and mailto fallback on a 502/503', async () => {
    const error = Object.assign(new Error('Bad Gateway'), { statusCode: 502 })
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(error))
    const c = await mountSuspended(ContactSection, { props })
    await c.find('#contact-name').setValue('Jane Doe')
    await c.find('#contact-email').setValue('jane@example.com')
    await c.find('#contact-message').setValue('I would like to talk about a contract role.')
    await c.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 0))
    expect(c.text()).toContain('could not be sent')
    const mailto = c.findAll('a').find((a) => a.attributes('href') === 'mailto:hello@example.com')
    expect(mailto).toBeTruthy()
  })
})
