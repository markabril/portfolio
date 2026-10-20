import { adminErrorStatus, asIssues, type ValidationIssue } from '../composables/useAdminContent'
import type { Portfolio } from '~~/schema/portfolio'

/**
 * Exactly the bytes portfolio.json holds: two-space indent and one trailing
 * newline, so the owner can commit an export back as the seed without a
 * formatting diff.
 */
export function serializePortfolio(content: Portfolio): string {
  return `${JSON.stringify(content, null, 2)}\n`
}

export interface ToolsProblem {
  message: string
  issues: ValidationIssue[]
  /** 401: the session is gone, so the shell should send the owner to sign in. */
  expired: boolean
  /** 404: the thing asked for is gone, so the list on screen is stale. */
  stale: boolean
}

const problem = (message: string, extra: Partial<ToolsProblem> = {}): ToolsProblem => ({
  message,
  issues: [],
  expired: false,
  stale: false,
  ...extra,
})

const EXPIRED = 'Your session has expired. Sign in again to continue.'
// With unsaved typing on screen the shell does not leave the page (see the
// editor's onExpired), so say that the work is safe, as a failed save does.
const EXPIRED_DIRTY =
  'Your session has expired. Your edits are still here: sign in again in another tab, then save.'
const expired = (dirty: boolean) => problem(dirty ? EXPIRED_DIRTY : EXPIRED, { expired: true })
const UNAVAILABLE = 'The admin is unavailable right now. Check the server log for the cause.'

/*
 * The three admin calls this panel makes share one contract: 401 is a session
 * that is gone (the shell redirects), 503 is an admin that cannot work (say so,
 * never redirect: signing in cannot help), and everything else is described by
 * what the owner was trying to do. Restore has two further statuses of its own
 * and they mean different things: 404 is "that version is gone", 422 is "that
 * version is there but the content rules have since tightened".
 */
export function describeRestoreFailure(error: unknown, dirty = false): ToolsProblem {
  switch (adminErrorStatus(error)) {
    case 401:
      return expired(dirty)
    case 503:
      return problem(`${UNAVAILABLE} Nothing was restored.`)
    case 404:
      return problem(
        'That saved version no longer exists. Older versions are dropped as newer ones are saved. The list has been refreshed; nothing was changed.',
        { stale: true },
      )
    case 422:
      return problem(
        'That version no longer meets the current content rules, so it cannot be restored. Nothing was changed.',
        { issues: asIssues(error) },
      )
    case 400:
      return problem(
        'The editor sent a request the server could not accept. This is a fault in the editor, not something you did. Nothing was changed.',
      )
  }
  return problem('Could not restore. Nothing was changed. Please try again.')
}

export function describeExportFailure(error: unknown, dirty = false): ToolsProblem {
  switch (adminErrorStatus(error)) {
    case 401:
      return expired(dirty)
    case 503:
      return problem(`${UNAVAILABLE} Nothing was exported.`)
  }
  return problem('Could not export the content. Nothing was exported. Please try again.')
}

export function describeRevisionsFailure(error: unknown, dirty = false): ToolsProblem {
  switch (adminErrorStatus(error)) {
    case 401:
      return expired(dirty)
    case 503:
      return problem(`${UNAVAILABLE} The list of saved versions could not be read.`)
  }
  return problem('Could not load the saved versions. Check your connection and try again.')
}
