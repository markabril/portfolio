// @vitest-environment nuxt
// tests/composables/useMagnetic.test.ts
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useMagnetic } from '~/composables/useMagnetic'

// See tests/composables/useReveal.test.ts for why `useNuxtApp` is not
// stubbed directly: Nuxt's auto-import rewrites the bare `useNuxtApp()`
// call in the composable to a static import from an internal virtual
// module, which `vi.stubGlobal('useNuxtApp', ...)` cannot intercept.
// `useMagnetic` reads the flag through the same `useReducedMotion()` seam
// as `useReveal`, mocked here the same way.
const { mockReducedMotion } = vi.hoisted(() => ({ mockReducedMotion: vi.fn() }))

vi.mock('~/composables/useReducedMotion', () => ({
  useReducedMotion: mockReducedMotion,
}))

function setup(reducedMotion: boolean, finePointer: boolean) {
  mockReducedMotion.mockReturnValue(reducedMotion)
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: fine') ? finePointer : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const root = document.createElement('div')
  root.innerHTML = '<button data-magnetic>Go</button>'
  return root
}

describe('useMagnetic', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('binds a pointer listener on a fine-pointer device', () => {
    const root = setup(false, true)
    const spy = vi.spyOn(root.querySelector('button')!, 'addEventListener')
    useMagnetic(ref(root))
    expect(spy).toHaveBeenCalledWith('pointermove', expect.any(Function))
  })

  it('binds nothing when reduced motion is preferred', () => {
    const root = setup(true, true)
    const spy = vi.spyOn(root.querySelector('button')!, 'addEventListener')
    useMagnetic(ref(root))
    expect(spy).not.toHaveBeenCalled()
  })

  it('binds nothing on a coarse-pointer device', () => {
    const root = setup(false, false)
    const spy = vi.spyOn(root.querySelector('button')!, 'addEventListener')
    useMagnetic(ref(root))
    expect(spy).not.toHaveBeenCalled()
  })
})
