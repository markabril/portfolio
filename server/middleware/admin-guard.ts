import { createError, defineEventHandler, getCookie, setHeader } from 'h3'
import { SESSION_COOKIE, getAdminConfig, readSession } from '~~/server/utils/admin-auth'

/*
 * THE control for /api/admin/*. A client-side redirect is decoration: anyone
 * can call the API directly, so every admin request is refused here unless it
 * carries a valid, unexpired, unrevoked session. Nitro runs this for every
 * request, before the route handler.
 *
 * The refusal says nothing about WHY (no cookie, forged, expired and revoked
 * are all the same 401) and carries no content.
 */

const ADMIN_PREFIX = '/api/admin'

// Reachable without a session, or the owner could never log in. Compared
// exactly, case-sensitively, against the normalised path: a look-alike such as
// /api/admin/login-x or /api/admin/login/extra is NOT exempt.
const PUBLIC_ADMIN_ROUTES = new Set(['/api/admin/login', '/api/admin/logout'])

/**
 * Reduces a raw request target to the path a router would match, percent-decoded
 * `decodes` times, so a disguised spelling cannot dodge the prefix check.
 *
 * h3 has already decoded `event.path` once before middleware runs, and nothing
 * downstream decodes again, so extra decodes here exist ONLY to guard more:
 * see `decision`.
 */
function normalisePath(raw: string, decodes: number): string {
  let target = raw
  // Absolute-form request target ("GET http://host/api/admin/content").
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
    try {
      target = new URL(target).pathname
    } catch {
      // keep the raw string; it will not start with /api/admin, but see below
    }
  }
  let path = target.split(/[?#]/, 1)[0] ?? ''
  for (let i = 0; i < decodes; i++) {
    try {
      path = decodeURIComponent(path)
    } catch {
      break // undecodable: keep it as-is; a bad escape inside an admin path still starts with the prefix
    }
  }
  const segments: string[] = []
  for (const segment of path.replaceAll('\\', '/').split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') segments.pop()
    else segments.push(segment)
  }
  return '/' + segments.join('/')
}

/**
 * Guard if ANY spelling (as given, decoded once, decoded twice) lands under
 * /api/admin. Exempt only if EVERY spelling is the same public route, i.e.
 * decoding changes nothing: the exemption must never rest on a decode the
 * router does not itself perform (raw /api/admin/%256cogin must not pass as
 * login because a second decode turns it into one).
 */
function decision(raw: string): 'open' | 'public' | 'guard' {
  const spellings = [0, 1, 2].map((n) => normalisePath(raw, n))
  if (!spellings.some((p) => p.toLowerCase().startsWith(ADMIN_PREFIX))) return 'open'
  const [first] = spellings as [string]
  if (PUBLIC_ADMIN_ROUTES.has(first) && spellings.every((p) => p === first)) return 'public'
  return 'guard'
}

function unavailable() {
  // Deliberately generic and identical for "not configured" and "store broken":
  // the cause goes to the server log, never to the caller.
  return createError({ statusCode: 503, statusMessage: 'Service Unavailable' })
}

export default defineEventHandler(async (event) => {
  const verdict = decision(event.path ?? event.node.req.url ?? '')
  if (verdict === 'open') return

  // Admin responses are never cached anywhere, including the login response
  // (it carries a session cookie) and the refusals below.
  setHeader(event, 'Cache-Control', 'no-store')

  if (verdict === 'public') return

  const config = getAdminConfig()
  if (!config) {
    console.error('[admin] request refused: admin is not configured (NUXT_ADMIN_PASSWORD_HASH / NUXT_ADMIN_SESSION_SECRET)')
    throw unavailable()
  }

  let session: Awaited<ReturnType<typeof readSession>>
  try {
    session = await readSession(getCookie(event, SESSION_COOKIE), config.sessionSecret)
  } catch (error) {
    // readSession throws (rather than returning null) when the datastore is
    // unreadable, which only happens for a correctly signed token. That is a
    // server fault, not a bad credential: answer a deliberate 503 so it is
    // neither a 500 that looks like a bug nor a 401 that bounces the owner to
    // a login page that cannot work either. Fails closed: nobody is admitted.
    console.error('[admin] request refused: session store unavailable:', error)
    throw unavailable()
  }

  // Generic refusal: no detail about why, and never any content.
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
})
