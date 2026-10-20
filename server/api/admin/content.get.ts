import { defineEventHandler } from 'h3'
import { getContent } from '~~/server/utils/content-store'

// The guard (server/middleware/admin-guard.ts) has already run by the time
// this executes, and has already set Cache-Control: no-store.
export default defineEventHandler(async () => await getContent())
