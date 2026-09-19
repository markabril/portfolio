import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

export default defineNuxtPlugin(() => {
  gsap.registerPlugin(ScrollTrigger)

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // Only now do the from-state CSS rules apply. If this plugin never runs,
  // content stays visible.
  if (!reducedMotion) document.documentElement.classList.add('motion-ready')

  // Trigger positions computed before fonts and images settle are wrong.
  if (import.meta.client) {
    window.addEventListener('load', () => ScrollTrigger.refresh())
    if ('fonts' in document) {
      document.fonts.ready.then(() => ScrollTrigger.refresh())
    }
  }

  return { provide: { gsap, reducedMotion } }
})
