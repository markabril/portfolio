import { gsap } from 'gsap'
import { getCurrentInstance, onMounted, onUnmounted, type Ref } from 'vue'
import { useReducedMotion } from './useReducedMotion'

interface RevealOptions {
  selector?: string
  stagger?: number
  y?: number
}

export function useReveal(scope: Ref<HTMLElement | null>, options: RevealOptions = {}) {
  const { selector = '[data-reveal]', stagger = 0.08, y = 24 } = options
  if (useReducedMotion()) return

  let ctx: { revert: () => void } | undefined

  const start = () => {
    const root = scope.value
    if (!root) return
    ctx = gsap.context(() => {
      const targets = root.querySelectorAll(selector)
      if (!targets.length) return
      gsap.from(targets, {
        opacity: 0,
        y,
        duration: 0.7,
        ease: 'power3.out',
        stagger,
        scrollTrigger: { trigger: root, start: 'top 80%', once: true },
      })
    }, root)
  }

  // Vue's lifecycle hooks are no-ops outside an active component instance
  // (e.g. called directly in a test). Run synchronously there instead of
  // silently doing nothing.
  const instance = getCurrentInstance()
  if (instance) onMounted(start)
  else start()

  if (instance) onUnmounted(() => ctx?.revert())
}
