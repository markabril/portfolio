/*
 * Password hashing lives in server/lib/password.ts (no store imports, so the hash script can
 * run under tsx). Session tokens here are an HMAC-signed random id; the id is
 * the key of a row in the sessions datastore, so a session can be revoked and
 * expires server-side.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { getStores, storesReady } from '~~/server/utils/content-store'

export { hashPassword, verifyPassword } from '~~/server/lib/password'

export const SESSION_COOKIE = 'portfolio_admin'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

const SIGNATURE = /^[0-9a-f]{64}$/ // HMAC-SHA256, hex encoded

export function getAdminConfig(): { passwordHash: string; sessionSecret: string } | null {
  const passwordHash = process.env.NUXT_ADMIN_PASSWORD_HASH ?? ''
  const sessionSecret = process.env.NUXT_ADMIN_SESSION_SECRET ?? ''
  // Fail closed: with either value missing the admin is unreachable rather
  // than open. Callers log which name is missing — names only, never values.
  if (!passwordHash || !sessionSecret) return null
  return { passwordHash, sessionSecret }
}

function sign(id: string, secret: string): string {
  return createHmac('sha256', secret).update(id).digest('hex')
}

export async function issueSession(secret: string): Promise<{ token: string; expiresAt: number }> {
  // An empty key would still produce a valid-looking HMAC anyone could forge.
  if (!secret) throw new Error('A session secret is required to issue a session')
  await storesReady()
  const id = randomUUID()
  const expiresAt = Date.now() + SESSION_TTL_MS
  await getStores().sessions.insertAsync({ _id: id, expiresAt, createdAt: Date.now() })
  return { token: `${id}.${sign(id, secret)}`, expiresAt }
}

export async function readSession(
  token: string | undefined,
  secret: string,
): Promise<{ id: string; expiresAt: number } | null> {
  if (!token || !secret) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [id, signature] = parts as [string, string]
  if (!id || !SIGNATURE.test(signature)) return null

  const given = Buffer.from(signature, 'hex')
  const want = Buffer.from(sign(id, secret), 'hex')
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null

  await storesReady()
  const sessions = getStores().sessions
  const row = await sessions.findOneAsync({ _id: id })
  if (!row) return null
  if (row.expiresAt <= Date.now()) {
    await sessions.removeAsync({ _id: id }, {})
    return null
  }
  return { id, expiresAt: row.expiresAt }
}

export async function revokeSession(token: string | undefined, secret: string): Promise<void> {
  await storesReady()
  const session = await readSession(token, secret)
  if (session) await getStores().sessions.removeAsync({ _id: session.id }, {})
}
