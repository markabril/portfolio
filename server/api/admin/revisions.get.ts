import { defineEventHandler } from 'h3'
import { listRevisions } from '~~/server/utils/content-store'

// Summaries only (id and savedAt), newest first. The guard has already run and
// has already set Cache-Control: no-store, so a stale list is never cached.
export default defineEventHandler(async () => await listRevisions())
