import type { Portfolio } from '~~/schema/portfolio'

/*
 * Content now lives in the datastore, not in the bundle, so this is async.
 * `useFetch` dedupes across components and transfers the SSR result in the
 * payload, so the client does not fetch it a second time on hydration.
 *
 * Only the page components call this (the boundary rule): every section
 * component still takes typed props and has no idea where content came from.
 */
export async function usePortfolio() {
  const { data, error } = await useFetch<Portfolio>('/api/content', { key: 'site-content' })

  if (error.value || !data.value) {
    // Keep the underlying failure as `cause` so it reaches server logs and the dev overlay.
    throw createError({
      statusCode: 503,
      statusMessage: 'Content unavailable',
      fatal: true,
      cause: error.value,
    })
  }

  return data as Ref<Portfolio>
}
