import { ref, watch, type Ref } from 'vue'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/*
 * The local copy a section editor types into.
 *
 * Why a copy: mutating the `model` prop would change the page's state before the
 * server has accepted it, so a rejected save would leave a lie on screen.
 *
 * Why JSON and not structuredClone: the prop is a reactive proxy whenever it
 * comes from the editor page, and structuredClone throws on proxies. The schema
 * is plain JSON, so a JSON round-trip is exact.
 *
 * When `source` changes (the server returned the saved document) the draft is
 * re-seeded ONLY if the owner has typed nothing since the last save was sent.
 * Edits made while a save was in flight are not covered by that save, so
 * overwriting them would silently throw away the owner's work.
 */
export function useSectionDraft<T>(source: () => T) {
  const draft = ref(clone(source())) as Ref<T>
  // What the draft looked like the last time it matched the server (seed) or
  // was handed over to be saved (snapshot).
  let baseline = JSON.stringify(draft.value)

  watch(source, (next) => {
    if (JSON.stringify(draft.value) !== baseline) return
    draft.value = clone(next)
    baseline = JSON.stringify(draft.value)
  })

  /*
   * An independent copy of the draft to hand to `save`; later edits do not touch it.
   *
   * CONTRACT: call this only for a submit the shell will actually take. It moves
   * the baseline, so if the shell then dropped the save, the next model refresh
   * would see "no edits since the save" and overwrite whatever was typed after
   * it. The shell drops a save only while one is already in flight, and tells
   * every section so through the `saving` prop; each section must return
   * BEFORE calling snapshot() when `saving` is true (Enter submits the form
   * even when the Save button is disabled).
   */
  function snapshot(): T {
    baseline = JSON.stringify(draft.value)
    return clone(draft.value)
  }

  return { draft, snapshot }
}
