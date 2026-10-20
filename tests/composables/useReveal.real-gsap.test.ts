// @vitest-environment happy-dom
// tests/composables/useReveal.real-gsap.test.ts
//
// C1 regression test with REAL gsap (not mocked). The mocked test in
// useReveal.test.ts only proves what arguments `gsap.to`/`gsap.from` was
// called with; it cannot catch a bug that only shows up in what gsap
// actually paints. That is exactly the shape of the C1 bug: `main.css` sets
// `html.motion-ready [data-reveal] { opacity: 0; transform: translateY(24px) }`
// as the from-state, and the old code called `gsap.from(targets, { opacity: 0, y })`
// — `.from()` tweens FROM the current computed values, i.e. opacity 0 -> 0,
// so the mocked call-arguments test could pass while every section stayed
// invisible for real.
//
// The Browser pane used elsewhere in this repo for manual checks reports
// `prefers-reduced-motion: reduce`, so `motion-ready` is never added there
// and this animated path cannot be observed in it at all — this test is the
// only place that exercises it.
//
// happy-dom (not the `nuxt` test-utils environment) is used deliberately so
// the real `gsap` module runs unmocked; `useReducedMotion` is still mocked
// (a plain module, not a Nuxt runtime seam) so `useReveal` doesn't have to
// resolve `useNuxtApp()` outside of Nuxt's test harness.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { gsap } from 'gsap'

const { mockReducedMotion } = vi.hoisted(() => ({ mockReducedMotion: vi.fn() }))

// useReveal.ts imports `useReducedMotion` from the relative `./useReducedMotion`;
// this alias resolves to the same absolute module file, so the mock applies
// there too (same technique as useReveal.test.ts / useMagnetic.test.ts).
vi.mock('~/composables/useReducedMotion', () => ({
  useReducedMotion: mockReducedMotion,
}))

const { useReveal } = await import('~/composables/useReveal')

const FROM_STATE_RULE = 'html.motion-ready [data-reveal] { opacity: 0; transform: translateY(24px); }'

describe('useReveal (real gsap, C1 regression)', () => {
  let styleEl: HTMLStyleElement
  let root: HTMLElement

  beforeEach(() => {
    mockReducedMotion.mockReturnValue(false)

    styleEl = document.createElement('style')
    styleEl.textContent = FROM_STATE_RULE
    document.head.appendChild(styleEl)
    document.documentElement.classList.add('motion-ready')

    root = document.createElement('div')
    root.innerHTML = '<p data-reveal>Hello</p>'
    document.body.appendChild(root)
  })

  afterEach(() => {
    styleEl.remove()
    document.documentElement.classList.remove('motion-ready')
    root.remove()
    gsap.globalTimeline.clear()
  })

  it('animates data-reveal targets to visible (opacity 1), not 0 -> 0', () => {
    const target = root.querySelector('[data-reveal]') as HTMLElement

    // Sanity: the CSS from-state genuinely applies before the animation
    // runs, so a pass below is not just "there was nothing to hide".
    expect(getComputedStyle(target).opacity).toBe('0')

    useReveal(ref(root))

    const tween = gsap.getTweensOf(target)[0]
    expect(tween).toBeTruthy()

    // ScrollTrigger isn't registered in this test, so the `scrollTrigger`
    // key on the tween is inert and the tween is immediately scrubbable.
    tween!.progress(1)

    expect(target.style.opacity).toBe('1')
    expect(getComputedStyle(target).opacity).toBe('1')
  })
})
