import { defineEventHandler, deleteCookie, getCookie } from 'h3'
import { SESSION_COOKIE, getAdminConfig, revokeSession } from '~~/server/utils/admin-auth'

export default defineEventHandler(async (event) => {
  try {
    const config = getAdminConfig()
    if (config) await revokeSession(getCookie(event, SESSION_COOKIE), config.sessionSecret)
  } catch (error) {
    // A broken data dir must not leave the visitor logged in: the cookie is
    // cleared regardless. The session row (if any) then simply expires on its own.
    console.error('[admin] logout could not revoke the session:', error)
  }
  // Same attributes as the cookie was set with, so every browser matches and removes it.
  deleteCookie(event, SESSION_COOKIE, { path: '/', httpOnly: true, secure: true, sameSite: 'strict' })
  return { ok: true }
})
