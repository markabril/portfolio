/*
 * Samples the "locked-out login attempt" log line: one per key per lockout
 * window, not one per attempt. A locked-out client can send requests as fast as
 * it likes, and a line per request would let it fill the disk or bury real
 * events. Failed logins are NOT sampled; they are bounded by the limiter itself.
 *
 * Memory is bounded: keys only appear here after being locked out (so they are
 * already limiter keys), expired entries are pruned as the map grows, and a
 * hard cap clears it outright.
 */
import { LOCKOUT_MS } from '~~/server/utils/admin-rate-limit'

const MAX_SAMPLED_KEYS = 10_000
const lastLogged = new Map<string, number>()

export function shouldLogLockout(key: string, now = Date.now()): boolean {
  const previous = lastLogged.get(key)
  if (previous !== undefined && now - previous < LOCKOUT_MS) return false

  if (lastLogged.size >= MAX_SAMPLED_KEYS) {
    for (const [k, at] of lastLogged) if (now - at >= LOCKOUT_MS) lastLogged.delete(k)
    if (lastLogged.size >= MAX_SAMPLED_KEYS) lastLogged.clear()
  }
  lastLogged.set(key, now)
  return true
}

export function resetLockoutLogSampling(): void {
  lastLogged.clear()
}
