import { gsap } from 'gsap'
import { getCurrentInstance, onMounted, onUnmounted, type Ref } from 'vue'
import { useReducedMotion } from './useReducedMotion'

interface RevealOptions {
  selector?: string
  stagger?: number
}

export function useReveal(scope: Ref<HTMLElement | null>, options: RevealOptions = {}) {
  const { selector = '[data-reveal]', stagger = 0.08 } = options
  if (useReducedMotion()) return

  let ctx: { revert: () => void } | undefined

  const start = () => {
    const root = scope.value
    if (!root) return
    ctx = gsap.context(() => {
      const targets = root.querySelectorAll(selector)
      if (!targets.length) return
      // `main.css` owns the from-state (`html.motion-ready [data-reveal]`:
      // opacity 0, translateY(24px)) so there is nothing to hide before this
      // plugin loads. Animating with `.from()` here would tween FROM the
      // current computed values (0 → 0), leaving every target invisible —
      // it must be `.to()`, animating up to the visible end state instead.
      gsap.to(targets, {
        opacity: 1,
        y: 0,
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
