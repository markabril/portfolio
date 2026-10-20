import { createError, defineEventHandler, readBody } from 'h3'
import {
  ContentValidationError,
  RevisionNotFoundError,
  restoreRevision,
} from '~~/server/utils/content-store'

// NeDB ids are 16 characters; this only keeps absurd input away from the store.
const MAX_ID_LENGTH = 128

export default defineEventHandler(async (event) => {
  const body = await readBody<unknown>(event)
  const id = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as { id?: unknown }).id : undefined
  // Strings only: an object id would reach the datastore as a query
  // (`{ $ne: null }`) rather than as an id.
  if (typeof id !== 'string' || id === '' || id.length > MAX_ID_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Missing revision id' })
  }

  try {
    // restoreRevision already runs through the shared edit lock and validates
    // the stored document before saving, so a failed restore saves nothing.
    return await restoreRevision(id)
  } catch (error) {
    if (error instanceof RevisionNotFoundError) {
      throw createError({ statusCode: 404, statusMessage: 'Revision not found' })
    }
    if (error instanceof ContentValidationError) {
      // The schema has tightened since this revision was saved. Only paths and
      // the schema's own messages are returned, never the stored values.
      throw createError({
        statusCode: 422,
        statusMessage: 'This revision is no longer valid against the current content rules, so it cannot be restored',
        data: { issues: error.issues },
      })
    }
    throw error
  }
})
