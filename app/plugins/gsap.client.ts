import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

export default defineNuxtPlugin(() => {
  gsap.registerPlugin(ScrollTrigger)

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // The inline head script (nuxt.config `app.head.script`) already adds
  // `motion-ready` before first paint so there's no hydration flash (I2).
  // This is kept as a fallback for the same condition in case that script
  // didn't run for some reason, and is a no-op (classList.add is
  // idempotent) when it already did.
  if (!reducedMotion) document.documentElement.classList.add('motion-ready')

  // Marks that this plugin actually initialised, distinct from the
  // head script merely having *added* the class. The head script's own
  // fail-safe setTimeout checks this dataset flag and removes
  // `motion-ready` again if it's still unset after 3s (plugin chunk failed
  // to load, threw, etc.) so content isn't left hidden by a from-state with
  // no animation left to run it.
  document.documentElement.dataset.motion = 'on'

  // Trigger positions computed before fonts and images settle are wrong.
  window.addEventListener('load', () => ScrollTrigger.refresh())
  if ('fonts' in document) {
    document.fonts.ready.then(() => ScrollTrigger.refresh())
  }

  return { provide: { gsap, reducedMotion } }
})
