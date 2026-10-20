import { createError, defineEventHandler, readBody } from 'h3'
import { ContentValidationError, editContent } from '~~/server/utils/content-store'

const SECTIONS = new Set([
  'meta',
  'profile',
  'about',
  'skills',
  'projects',
  'experience',
  'education',
  'certifications',
  'contact',
  'theme',
])

export default defineEventHandler(async (event) => {
  const body = await readBody<unknown>(event)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
  }
  const { section, value } = body as { section?: unknown; value?: unknown }

  if (typeof section !== 'string' || !SECTIONS.has(section)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown section' })
  }
  if (value === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'Missing value' })
  }

  try {
    // editContent holds the shared edit lock across read -> merge -> validate
    // -> save, so this cannot interleave with another PUT or a restore. The
    // MERGED document is what gets validated, so a section edit can never leave
    // the content as a whole invalid; unknown keys are dropped by the schema.
    return await editContent((current) => ({ ...current, [section]: value }))
  } catch (error) {
    if (error instanceof ContentValidationError) {
      // Field-level errors are what the editor shows against its inputs. Only
      // the path and the schema's own message are returned: never the
      // submitted value, and never anything from the store.
      throw createError({ statusCode: 422, statusMessage: 'Validation failed', data: { issues: error.issues } })
    }
    throw error
  }
})
