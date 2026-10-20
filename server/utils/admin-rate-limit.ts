/*
 * In-memory, per-process. That is sufficient here precisely because the deploy
 * target is a single Node server — the original spec pushed rate limiting out
 * to edge configuration only because Workers run many isolates with no shared
 * memory. One process, one counter.
 *
 * `createRateLimiter` builds an independent counter. The admin login uses one
 * and the public contact form uses another, so a flood against one can never
 * lock the owner out of (or exhaust the budget of) the other.
 */
export const MAX_FAILURES = 10

/*
 * ROLLING WINDOW LENGTH, not a fresh lockout duration. A failure counts for
 * LOCKOUT_MS after it happened. The lock lasts from the oldest in-window
 * failure, not from the tenth, so an address that keeps guessing settles at
 * roughly MAX_FAILURES guesses per LOCKOUT_MS rather than being frozen for
 * LOCKOUT_MS after the tenth failure.
 */
export const LOCKOUT_MS = 15 * 60 * 1000

/* Upper bound on distinct keys held in memory. */
export const MAX_TRACKED_KEYS = 10000

export interface RateLimiter {
  record(key: string, now?: number): void
  isLimited(key: string, now?: number): boolean
  clear(key: string): void
  reset(): void
  trackedKeyCount(): number
}

export function createRateLimiter(options: {
  max: number
  windowMs: number
  maxKeys?: number
}): RateLimiter {
  const { max, windowMs } = options
  const maxKeys = options.maxKeys ?? MAX_TRACKED_KEYS
  const hits = new Map<string, number[]>()

  function sweep(now: number): void {
    for (const [key, times] of hits) {
      if (!times.some((at) => now - at < windowMs)) hits.delete(key)
    }
    // Still over the cap: drop the least recently seen keys. Map iterates in insertion order.
    for (const key of hits.keys()) {
      if (hits.size <= maxKeys) break
      hits.delete(key)
    }
  }

  return {
    record(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs)
      recent.push(now)
      // Only the newest `max` entries can affect isLimited.
      if (recent.length > max) recent.splice(0, recent.length - max)
      // Delete before set so this key moves to the end of insertion order. Eviction
      // then drops the least recently seen key, not the earliest created one.
      hits.delete(key)
      hits.set(key, recent)
      if (hits.size > maxKeys) sweep(now)
    },
    isLimited(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs)
      if (recent.length) hits.set(key, recent)
      else hits.delete(key)
      return recent.length >= max
    },
    clear(key) {
      hits.delete(key)
    },
    reset() {
      hits.clear()
    },
    trackedKeyCount() {
      return hits.size
    },
  }
}

const adminLogin = createRateLimiter({ max: MAX_FAILURES, windowMs: LOCKOUT_MS })

export const recordFailure = (ip: string, now?: number): void => adminLogin.record(ip, now)
export const isLockedOut = (ip: string, now?: number): boolean => adminLogin.isLimited(ip, now)
export const clearFailures = (ip: string): void => adminLogin.clear(ip)
export const resetRateLimit = (): void => adminLogin.reset()

/* Test support: number of keys currently held. */
export const trackedKeyCount = (): number => adminLogin.trackedKeyCount()

/*
 * The public contact form. Every accepted submission sends mail through Resend,
 * so an unlimited endpoint is a quota-burning, inbox-flooding, sender-reputation
 * hazard. 5 sends per 15 minutes per client is far above what a person writing
 * to a portfolio owner needs, and far below what a script needs to hurt. Its own
 * counter: it shares nothing with the admin login's.
 */
export const CONTACT_MAX_SENDS = 5
export const CONTACT_WINDOW_MS = 15 * 60 * 1000
export const contactLimiter = createRateLimiter({ max: CONTACT_MAX_SENDS, windowMs: CONTACT_WINDOW_MS })
export const resetContactRateLimit = (): void => contactLimiter.reset()
