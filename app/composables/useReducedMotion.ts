/**
 * Reads `$reducedMotion` off the Nuxt app instance, as provided by
 * `app/plugins/gsap.client.ts`.
 *
 * This is split out of `useReveal`/`useMagnetic` as a dedicated, plainly
 * importable module (rather than each composable calling the auto-imported
 * `useNuxtApp()` inline) so tests can replace it with `vi.mock(...)`.
 * Nuxt's auto-import rewrites a bare `useNuxtApp()` call into a static
 * import from an internal virtual module at build time, which is not a
 * stable target for `vi.mock` and does not respond to
 * `vi.stubGlobal('useNuxtApp', ...)`. A named module under our own alias
 * has none of that ambiguity: it is mocked the same reliable way any other
 * `~/composables/*` module is.
 */
export function useReducedMotion(): boolean {
  const { $reducedMotion } = useNuxtApp() as unknown as { $reducedMotion: boolean }
  return Boolean($reducedMotion)
}
