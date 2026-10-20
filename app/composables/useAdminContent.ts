import { ref } from 'vue'
import type { Portfolio } from '~~/schema/portfolio'

export interface ValidationIssue {
  path: string
  message: string
}

/** The HTTP status carried by a `$fetch` error, or undefined for anything else. */
export function adminErrorStatus(error: unknown): number | undefined {
  const e = error as { statusCode?: unknown; status?: unknown } | null | undefined
  const code = e?.statusCode ?? e?.status
  return typeof code === 'number' ? code : undefined
}

export function asIssues(error: unknown): ValidationIssue[] {
  const raw = (error as { data?: { data?: { issues?: unknown } } } | null)?.data?.data?.issues
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (i): i is ValidationIssue =>
        typeof i === 'object' &&
        i !== null &&
        typeof (i as ValidationIssue).path === 'string' &&
        typeof (i as ValidationIssue).message === 'string',
    )
    .map((i) => ({ path: i.path, message: i.message }))
}

/*
 * What the owner is told when a save is refused. 422 carries per-field issues
 * and is the only status that is about their input; every other status is
 * about the session, the server or the editor itself, and says so.
 */
function describeSaveFailure(error: unknown): ValidationIssue[] {
  switch (adminErrorStatus(error)) {
    case 422: {
      const issues = asIssues(error)
      if (issues.length) return issues
      break
    }
    case 401:
      return [
        {
          path: '',
          message:
            'Your session has expired. Your edits are still here: sign in again in another tab, then save.',
        },
      ]
    case 503:
      return [
        {
          path: '',
          message: 'The admin is unavailable right now, so nothing was saved. Check the server log for the cause.',
        },
      ]
    case 400:
      return [
        {
          path: '',
          message: 'The editor sent a request the server could not accept. This is a fault in the editor, not in what you typed.',
        },
      ]
  }
  return [{ path: '', message: 'Could not save. Please try again.' }]
}

/*
 * One shared editing state for the whole admin page. The server is always the
 * authority: `save` sends a section, the server merges and validates the whole
 * document, and whatever it returns replaces local state — so the editor can
 * never drift from what is actually stored.
 *
 * Deliberately NOT built on usePortfolio(): that one throws a fatal 503 when
 * content is unavailable, which would take the admin down with the site. Here a
 * failed load is just a rejected promise the page can show and retry.
 */
export function useAdminContent() {
  // During SSR a bare $fetch would not carry the visitor's session cookie.
  const request = useRequestFetch()

  const content = ref<Portfolio | null>(null)
  const saving = ref(false)
  const dirty = ref(false)
  const issues = ref<ValidationIssue[]>([])
  // Bumped on every edit. A save only clears `dirty` if no edit happened while
  // its request was in flight; otherwise the newer edits would be treated as
  // saved and the unsaved-changes guards would stop protecting them.
  let changes = 0

  async function load() {
    content.value = await request<Portfolio>('/api/admin/content')
    dirty.value = false
  }

  async function save(section: string, value: unknown) {
    saving.value = true
    issues.value = []
    const changesAtStart = changes
    try {
      content.value = await request<Portfolio>('/api/admin/content', {
        method: 'PUT',
        body: { section, value },
      })
      if (changes === changesAtStart) dirty.value = false
    } catch (error) {
      issues.value = describeSaveFailure(error)
      throw error
    } finally {
      saving.value = false
    }
  }

  /*
   * Adopt a document the server has just made live by some other route (a
   * restored revision). Everything held about the old copy goes with it: the
   * unsaved-changes flag, since the typing that set it is being replaced, and
   * any issues, which described a save of that old copy.
   */
  function replace(next: Portfolio) {
    changes++
    content.value = next
    dirty.value = false
    issues.value = []
  }

  const markDirty = () => {
    changes++
    dirty.value = true
  }

  return { content, saving, dirty, issues, load, save, replace, markDirty }
}
