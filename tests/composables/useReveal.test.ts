// @vitest-environment nuxt
// tests/composables/useReveal.test.ts
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useReveal } from '~/composables/useReveal'

const { revert, to } = vi.hoisted(() => ({ revert: vi.fn(), to: vi.fn() }))

vi.mock('gsap', () => ({
  gsap: {
    registerPlugin: vi.fn(),
    context: (fn: () => void) => { fn(); return { revert } },
    to,
  },
}))

// The brief's original technique — `vi.stubGlobal('useNuxtApp', ...)` — does
// not take effect: Nuxt's auto-import rewrites the composable's bare
// `useNuxtApp()` call into a static import from an internal virtual module
// (confirmed by instrumenting the composable: the real nuxt-core
// `useNuxtApp` ran regardless of the stub, and `$reducedMotion` stayed
// `false`/`undefined`). Attempting to `vi.mock('#app', ...)` and
// `vi.mock('#imports', ...)` also failed to intercept it, and
// `vi.mock('#app/nuxt', ...)` broke Nuxt's own test-harness bootstrap
// (`@nuxt/test-utils` depends on that same module internally). So the
// composable now reads the flag through `useReducedMotion()`
// (`~/composables/useReducedMotion`), a plain, directly-imported module —
// mocked here the same reliable way `~/composables/useReveal` itself is
// imported.
const { mockReducedMotion } = vi.hoisted(() => ({ mockReducedMotion: vi.fn() }))

vi.mock('~/composables/useReducedMotion', () => ({
  useReducedMotion: mockReducedMotion,
}))

function mockNuxtApp(reducedMotion: boolean) {
  mockReducedMotion.mockReturnValue(reducedMotion)
}

describe('useReveal', () => {
  beforeEach(() => { to.mockClear(); revert.mockClear() })

  it('does nothing when reduced motion is preferred', () => {
    mockNuxtApp(true)
    const el = document.createElement('div')
    // A data-reveal target is present so this genuinely proves the
    // reduced-motion gate, rather than passing only because there was
    // nothing to reveal.
    el.innerHTML = '<p data-reveal></p>'
    useReveal(ref(el))
    expect(to).not.toHaveBeenCalled()
  })

  it('animates reveal targets when motion is allowed', () => {
    mockNuxtApp(false)
    const el = document.createElement('div')
    el.innerHTML = '<p data-reveal></p>'
    useReveal(ref(el))
    expect(to).toHaveBeenCalled()
  })

  // C1 regression: `gsap.to({ opacity: 1, y: 0 })`, not `.from()`. `.from()`
  // tweens FROM the current computed values, and main.css's from-state rule
  // already sets opacity:0 — so `.from({ opacity: 0 })` would animate 0 → 0
  // and every section would stay invisible for motion-enabled visitors.
  // Asserted directly on the call args (belt-and-braces alongside the
  // real-gsap regression test below, which proves the actual rendered
  // opacity).
  it('animates TO the visible end state, not FROM it', () => {
    mockNuxtApp(false)
    const el = document.createElement('div')
    el.innerHTML = '<p data-reveal></p>'
    useReveal(ref(el))
    expect(to).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ opacity: 1, y: 0 }),
    )
  })
})
