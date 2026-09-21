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
})
