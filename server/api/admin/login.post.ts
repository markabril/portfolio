import { createError, defineEventHandler, getRequestHeader, readBody, setCookie } from 'h3'
import { assertBodyWithin } from '~~/server/lib/body-limit'
import { clientKey } from '~~/server/lib/client-ip'
import { shouldLogLockout } from '~~/server/lib/lockout-log'
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  getAdminConfig,
  issueSession,
  verifyPassword,
} from '~~/server/utils/admin-auth'
import { clearFailures, isLockedOut, recordFailure } from '~~/server/utils/admin-rate-limit'

/* No real password is this long; anything longer is treated as missing so scrypt never sees megabytes. */
const MAX_PASSWORD_BYTES = 1024
/* The password cap plus JSON framing and escaping (a control character costs six bytes); nothing real is near this. */
const MAX_BODY_BYTES = 8 * 1024

function refuseLockedOut(ip: string): never {
  // One log line per key per window: a locked-out client must not be able to fill the log.
  if (shouldLogLockout(ip)) {
    console.warn(`[admin] locked-out login attempt from ${ip} at ${new Date().toISOString()}`)
  }
  throw createError({ statusCode: 429, statusMessage: 'Too many attempts' })
}

export default defineEventHandler(async (event) => {
  const config = getAdminConfig()
  if (!config) {
    // Fail closed, and log which variable is missing: names only, never values.
    const missing = [
      process.env.NUXT_ADMIN_PASSWORD_HASH ? null : 'NUXT_ADMIN_PASSWORD_HASH',
      process.env.NUXT_ADMIN_SESSION_SECRET ? null : 'NUXT_ADMIN_SESSION_SECRET',
    ].filter(Boolean)
    console.error(`[admin] login refused: not configured. Missing: ${missing.join(', ')}`)
    throw createError({ statusCode: 503, statusMessage: 'Admin not configured' })
  }

  // The socket address by default; X-Forwarded-For only on explicit opt-in
  // (see server/lib/client-ip.ts for why the header cannot be trusted).
  const ip = clientKey({
    remoteAddress: event.node.req.socket?.remoteAddress,
    forwardedFor: getRequestHeader(event, 'x-forwarded-for'),
    trustProxy: process.env.NUXT_TRUST_PROXY === 'true',
  })

  // Cheap early gate: a locked-out client is refused before its body is buffered
  // or parsed. This is an optimisation only; the authoritative check-then-record
  // region below still runs after the body read.
  if (isLockedOut(ip)) refuseLockedOut(ip)

  // readBody buffers the whole request, so the size is checked from the headers first.
  assertBodyWithin(event, MAX_BODY_BYTES)

  // The body is read next so the lockout check below can sit directly before
  // the expensive work with no `await` in between. A malformed body is treated
  // as a missing password, so it gets the same generic answer.
  let password = ''
  try {
    const body = await readBody<{ password?: unknown }>(event)
    if (typeof body?.password === 'string') password = body.password
  } catch {
    password = ''
  }
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) password = ''

  // Gate scrypt: a locked-out address never reaches verifyPassword, which holds
  // ~128MiB and ~450ms of a libuv thread per call. A locked-out attempt records
  // nothing, so the limiter's eviction logic is not fed by it.
  if (isLockedOut(ip)) refuseLockedOut(ip)

  // Reserve the failure BEFORE the slow verify, in the same synchronous run as
  // the check above. If it were recorded only after verifyPassword resolved, a
  // burst of concurrent requests could all pass isLockedOut while the first
  // one was still hashing, and every one of them would reach scrypt. Success
  // clears the reservation below.
  recordFailure(ip)

  // One generic failure for both a wrong password and a missing one: the
  // response must not distinguish the two. The attempted password is never logged.
  if (!password || !(await verifyPassword(password, config.passwordHash))) {
    console.warn(`[admin] failed login from ${ip} at ${new Date().toISOString()}`)
    throw createError({ statusCode: 401, statusMessage: 'Invalid credentials' })
  }

  clearFailures(ip)
  let token: string
  try {
    ;({ token } = await issueSession(config.sessionSecret))
  } catch (error) {
    // The password was right but the session store cannot be written (broken or
    // unwritable data directory). The guard answers 503 for the same fault, so
    // this does too, rather than a 500 that looks like a bug.
    console.error('[admin] login refused: session store unavailable:', error)
    throw createError({ statusCode: 503, statusMessage: 'Service Unavailable' })
  }

  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript cannot read it, so XSS cannot steal the session
    secure: true, // HTTPS only
    sameSite: 'strict', // not sent from other sites: the primary CSRF defence
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  })

  return { ok: true }
})
