import { beforeEach, describe, expect, it } from 'vitest'
import {
  CONTACT_MAX_SENDS,
  CONTACT_WINDOW_MS,
  LOCKOUT_MS,
  MAX_FAILURES,
  MAX_TRACKED_KEYS,
  clearFailures,
  contactLimiter,
  createRateLimiter,
  isLockedOut,
  recordFailure,
  resetContactRateLimit,
  resetRateLimit,
  trackedKeyCount,
} from '~~/server/utils/admin-rate-limit'

beforeEach(() => resetRateLimit())

describe('admin rate limit', () => {
  it('allows an address with no failures', () => {
    expect(isLockedOut('1.2.3.4')).toBe(false)
  })

  it(`locks out after ${MAX_FAILURES} failures`, () => {
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('1.2.3.4')
    expect(isLockedOut('1.2.3.4')).toBe(true)
  })

  it(`does not lock out at ${MAX_FAILURES - 1} failures`, () => {
    expect(MAX_FAILURES).toBe(10)
    for (let i = 0; i < MAX_FAILURES - 1; i++) recordFailure('1.2.3.4')
    expect(isLockedOut('1.2.3.4')).toBe(false)
  })

  it('stays locked just inside the window', () => {
    expect(LOCKOUT_MS).toBe(15 * 60 * 1000)
    const start = Date.now()
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('1.2.3.4', start)
    expect(isLockedOut('1.2.3.4', start + LOCKOUT_MS - 1)).toBe(true)
  })

  it('does not lock out one address because another failed', () => {
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('1.2.3.4')
    expect(isLockedOut('5.6.7.8')).toBe(false)
  })

  it('expires the lockout', () => {
    const start = Date.now()
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('1.2.3.4', start)
    expect(isLockedOut('1.2.3.4', start + LOCKOUT_MS + 1)).toBe(false)
  })

  it('clears failures on a successful login', () => {
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('1.2.3.4')
    clearFailures('1.2.3.4')
    expect(isLockedOut('1.2.3.4')).toBe(false)
  })

  it('keeps the number of tracked keys at the cap', () => {
    const now = Date.now()
    for (let i = 0; i < MAX_TRACKED_KEYS + 500; i++) recordFailure(`10.0.${i >> 8}.${i & 255}`, now)
    expect(trackedKeyCount()).toBe(MAX_TRACKED_KEYS)
  })

  it('drops expired keys before evicting live ones', () => {
    const start = Date.now()
    for (let i = 0; i < MAX_TRACKED_KEYS; i++) recordFailure(`old-${i}`, start)
    expect(trackedKeyCount()).toBe(MAX_TRACKED_KEYS)
    recordFailure('new', start + LOCKOUT_MS)
    expect(trackedKeyCount()).toBe(1)
  })

  it('evicts the least recently failed key, not the earliest created', () => {
    const now = Date.now()
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('hot', now)
    for (let i = 0; i < MAX_TRACKED_KEYS - 1; i++) recordFailure(`other-${i}`, now)
    recordFailure('hot', now)
    recordFailure('trigger', now)
    expect(isLockedOut('hot', now)).toBe(true)
    expect(trackedKeyCount()).toBe(MAX_TRACKED_KEYS)
  })
})

describe('createRateLimiter', () => {
  it('limits at its own max, over its own window', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000 })
    const start = Date.now()
    limiter.record('a', start)
    expect(limiter.isLimited('a', start)).toBe(false)
    limiter.record('a', start)
    expect(limiter.isLimited('a', start + 999)).toBe(true)
    expect(limiter.isLimited('a', start + 1000)).toBe(false)
  })

  it('keeps separate instances fully independent', () => {
    const one = createRateLimiter({ max: 1, windowMs: 1000 })
    const two = createRateLimiter({ max: 1, windowMs: 1000 })
    one.record('a')
    expect(one.isLimited('a')).toBe(true)
    expect(two.isLimited('a')).toBe(false)
    two.reset()
    expect(one.isLimited('a')).toBe(true)
  })

  it('does not share state with the admin login limiter or the contact limiter', () => {
    for (let i = 0; i < MAX_FAILURES; i++) recordFailure('9.9.9.9')
    expect(isLockedOut('9.9.9.9')).toBe(true)
    expect(contactLimiter.isLimited('9.9.9.9')).toBe(false)

    resetRateLimit()
    for (let i = 0; i < CONTACT_MAX_SENDS; i++) contactLimiter.record('9.9.9.9')
    expect(contactLimiter.isLimited('9.9.9.9')).toBe(true)
    expect(isLockedOut('9.9.9.9')).toBe(false)
    resetContactRateLimit()
  })

  it('bounds the keys it holds', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1000, maxKeys: 3 })
    for (let i = 0; i < 10; i++) limiter.record(`k${i}`)
    expect(limiter.trackedKeyCount()).toBeLessThanOrEqual(3)
  })

  it('limits the contact form to 5 sends per 15 minutes', () => {
    expect(CONTACT_MAX_SENDS).toBe(5)
    expect(CONTACT_WINDOW_MS).toBe(15 * 60 * 1000)
  })
})
