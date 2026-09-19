import { gsap } from 'gsap'
import { getCurrentInstance, onMounted, onUnmounted, type Ref } from 'vue'
import { useReducedMotion } from './useReducedMotion'

const STRENGTH = 0.35
const MAX_OFFSET = 14

export function useMagnetic(scope: Ref<HTMLElement | null>, selector = '[data-magnetic]') {
  if (useReducedMotion()) return

  // Touch devices have no hover state, so the effect only misfires there.
  const finePointer =
    typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches

  if (!finePointer) return

  const cleanups: (() => void)[] = []

  const start = () => {
    const root = scope.value
    if (!root) return

    for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
      const onMove = (event: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        const dx = event.clientX - (rect.left + rect.width / 2)
        const dy = event.clientY - (rect.top + rect.height / 2)
        gsap.to(el, {
          x: gsap.utils.clamp(-MAX_OFFSET, MAX_OFFSET, dx * STRENGTH),
          y: gsap.utils.clamp(-MAX_OFFSET, MAX_OFFSET, dy * STRENGTH),
          duration: 0.4,
          ease: 'power3.out',
        })
      }

      const onLeave = () => {
        gsap.to(el, { x: 0, y: 0, duration: 0.5, ease: 'elastic.out(1, 0.4)' })
      }

      el.addEventListener('pointermove', onMove)
      el.addEventListener('pointerleave', onLeave)
      cleanups.push(() => {
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerleave', onLeave)
        gsap.set(el, { x: 0, y: 0 })
      })
    }
  }

  // Vue's lifecycle hooks are no-ops outside an active component instance
  // (e.g. called directly in a test). Run synchronously there instead of
  // silently doing nothing.
  const instance = getCurrentInstance()
  if (instance) onMounted(start)
  else start()

  if (instance) {
    onUnmounted(() => {
      for (const cleanup of cleanups) cleanup()
    })
  }
}
