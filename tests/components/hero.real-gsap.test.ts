// @vitest-environment nuxt
// tests/components/hero.real-gsap.test.ts
//
// I2 regression test with REAL gsap (not mocked) — same rationale and
// technique as tests/composables/useReveal.real-gsap.test.ts (C1): the old
// code called `$gsap.from('[data-hero-line]', { opacity: 0, yPercent: 110, ... })`
// with no CSS from-state at all, so the hero snapped visible -> hidden ->
// visible on hydration (SSR paint, then the animation's own from-state
// applying at mount, then the animation running). Fixed by adding CSS
// from-states under `html.motion-ready` and switching to `$gsap.to(...)`.
//
// Unlike useReveal, HeroSection reads gsap through `useNuxtApp().$gsap`
// (provided by app/plugins/gsap.client.ts). Empirically (checked directly
// against this installed @nuxt/test-utils@4.3.2 version, contradicting an
// older comment in HeroSection.vue itself claiming the .client plugin
// "does not run in the test environment"), that plugin DOES run as part of
// the `nuxt` Vitest environment's own bootstrap: `useNuxtApp().$gsap` is
// already the real gsap module and `$reducedMotion` is already `false`
// before any component is even mounted. So no gsap mocking/seeding is
// needed at all here — mounting HeroSection normally already exercises its
// real `onMounted` code against real gsap.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { gsap } from 'gsap'
import HeroSection from '~/components/sections/HeroSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const FROM_STATE_RULES = `
html.motion-ready [data-hero-line] { opacity: 0; transform: translateY(110%); }
html.motion-ready [data-hero-fade] { opacity: 0; transform: translateY(18px); }
`

describe('HeroSection (real gsap, I2 regression)', () => {
  let styleEl: HTMLStyleElement

  beforeEach(() => {
    styleEl = document.createElement('style')
    styleEl.textContent = FROM_STATE_RULES
    document.head.appendChild(styleEl)
    document.documentElement.classList.add('motion-ready')
  })

  afterEach(() => {
    styleEl.remove()
    document.documentElement.classList.remove('motion-ready')
    gsap.globalTimeline.clear()
  })

  it('animates the hero line/fade targets to visible (opacity 1), not 0 -> 0', async () => {
    const c = await mountSuspended(HeroSection, {
      props: { profile: validPortfolio.profile },
      attachTo: document.body,
    })
    const line = c.element.querySelector('[data-hero-line]') as HTMLElement
    const fade = c.element.querySelector('[data-hero-fade]') as HTMLElement

    // Sanity: the CSS from-state genuinely applies before the animation
    // runs, so a pass below is not just "there was nothing to hide".
    expect(getComputedStyle(line).opacity).toBe('0')
    expect(getComputedStyle(fade).opacity).toBe('0')

    const lineTweens = gsap.getTweensOf(line)
    const fadeTweens = gsap.getTweensOf(fade)
    expect(lineTweens.length).toBeGreaterThan(0)
    expect(fadeTweens.length).toBeGreaterThan(0)

    for (const tween of [...lineTweens, ...fadeTweens]) tween.progress(1)

    expect(line.style.opacity).toBe('1')
    expect(fade.style.opacity).toBe('1')
  })
})
