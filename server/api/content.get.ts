import { defineEventHandler } from 'h3'
import { getContent } from '~~/server/utils/content-store'

// Public, read-only. The store keeps the parsed content in memory, so a normal
// page view does not hit the datastore at all.
export default defineEventHandler(async () => await getContent())
