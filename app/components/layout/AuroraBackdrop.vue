<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'
import { onMounted, onUnmounted, ref } from 'vue'

const props = defineProps<{ theme: Portfolio['theme'] }>()

const root = ref<HTMLElement | null>(null)
let ctx: { revert: () => void } | undefined

onMounted(() => {
  const el = document.documentElement
  el.style.setProperty('--accent', props.theme.accent)
  el.style.setProperty('--accent-alt', props.theme.accentAlt)

  const { $gsap } = useNuxtApp() as unknown as { $gsap: typeof import('gsap').gsap }
  // Two different guards, two different jobs:
  // - `!$gsap`: the .client plugin does not run in the test environment, so
  //   without this the call throws on mount. It also fails safe in production.
  // - `useReducedMotion()`: the single seam for reading the motion preference
  //   (Task 6). Read it through the composable, never off `$reducedMotion`
  //   directly — one readable path, and it is the only one tests can mock.
  if (!$gsap || useReducedMotion() || !root.value) return

  ctx = $gsap.context(() => {
    // Transform-only. Animating `filter` here would destroy frame rate.
    $gsap.to('.blob--one', {
      xPercent: 12, yPercent: 18, duration: 18,
      repeat: -1, yoyo: true, ease: 'sine.inOut',
    })
    $gsap.to('.blob--two', {
      xPercent: -14, yPercent: -10, duration: 22,
      repeat: -1, yoyo: true, ease: 'sine.inOut',
    })
    // `gsap.context(fn, root.value)` scopes selector text ('.aurora') to
    // descendants of root — but root.value IS the .aurora element, not an
    // ancestor of it, so a scoped '.aurora' selector never matches anything
    // and this tween silently never ran (I1 fix). Target the root element
    // directly instead of re-selecting it by class.
    $gsap.to(root.value, {
      yPercent: -18,
      ease: 'none',
      scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 0.6 },
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <div ref="root" class="aurora" aria-hidden="true">
    <div class="blob blob--one" />
    <div class="blob blob--two" />
  </div>
</template>

<style scoped>
.aurora {
  position: fixed;
  inset: -10%;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
}

.blob {
  position: absolute;
  width: 46vw;
  height: 46vw;
  min-width: 320px;
  min-height: 320px;
  border-radius: 50%;
  filter: blur(90px);
  will-change: transform;
}

.blob--one {
  top: -12%;
  right: -8%;
  background: radial-gradient(circle, var(--accent) 0%, transparent 70%);
  opacity: 0.55;
}

.blob--two {
  bottom: -18%;
  left: -12%;
  background: radial-gradient(circle, var(--accent-alt) 0%, transparent 70%);
  opacity: 0.4;
}

@media (max-width: 720px) {
  /* Large blurred surfaces are the most expensive thing on this page. */
  .blob { filter: blur(60px); }
  .blob--one { opacity: 0.38; }
  .blob--two { opacity: 0.28; }
}
</style>
