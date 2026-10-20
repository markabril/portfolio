// @vitest-environment nuxt
// tests/components/aurora.real-gsap.test.ts
//
// I1 regression test with REAL gsap (not mocked). `gsap.context(fn, root)`
// scopes any selector text used inside `fn` to descendants of `root` — but
// `root.value` in AuroraBackdrop.vue IS the `.aurora` element itself, not an
// ancestor of it, so the old `$gsap.to('.aurora', {...})` call's selector
// never matched anything and the scroll-linked parallax tween was silently
// never created. Fixed by targeting `root.value` directly instead of
// re-selecting it by class.
//
// See tests/components/hero.real-gsap.test.ts for why `useNuxtApp().$gsap`
// needs no mocking/seeding here: it is already the real gsap module inside
// `@nuxt/test-utils`'s `nuxt` Vitest environment.
import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { gsap } from 'gsap'
import AuroraBackdrop from '~/components/layout/AuroraBackdrop.vue'

const theme = { accent: '#7c3aed', accentAlt: '#06b6d4' }

describe('AuroraBackdrop (real gsap, I1 regression)', () => {
  afterEach(() => {
    gsap.globalTimeline.clear()
  })

  it('creates a parallax tween targeting the .aurora root element', async () => {
    const c = await mountSuspended(AuroraBackdrop, {
      props: { theme },
      attachTo: document.body,
    })
    const root = c.element as HTMLElement
    expect(root.classList.contains('aurora')).toBe(true)

    const tweens = gsap.getTweensOf(root)
    expect(tweens.length).toBeGreaterThan(0)
  })
})
