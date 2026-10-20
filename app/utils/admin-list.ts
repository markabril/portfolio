/*
 * Small helpers shared by the list editors in the admin. They are pure, so the
 * conversion rules between "what the owner types" and "what the schema stores"
 * live in one place.
 */

/** Moves the item at `index` by `by` places, in place. Out of range does nothing. */
export function moveItem<T>(list: T[], index: number, by: number): boolean {
  const target = index + by
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return false
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item as T)
  return true
}

/** "a, b ,, c" -> ["a","b","c"]. Empty input is an empty list, never [""]. */
export function splitCommas(text: string): string[] {
  return text.split(',').map((part) => part.trim()).filter(Boolean)
}

/** One entry per non-blank line. Used where an entry may itself contain commas. */
export function splitLines(text: string): string[] {
  return text.split('\n').map((line) => line.trim()).filter(Boolean)
}

/**
 * An optional schema string: blank means the key must be ABSENT, because
 * `z.url().optional()` and `z.string().min(1).optional()` both reject "".
 */
export function optionalText(text: string): string | undefined {
  const trimmed = text.trim()
  return trimmed === '' ? undefined : trimmed
}

let nextKey = 0
const keys = new WeakMap<object, number>()
/**
 * A stable identity for a row object, so Vue moves a row's DOM (and keyboard
 * focus) with it when it is reordered, instead of re-using the DOM by position.
 */
export function rowKey(row: object): number {
  let key = keys.get(row)
  if (key === undefined) {
    key = nextKey++
    keys.set(row, key)
  }
  return key
}
