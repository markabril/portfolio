import { createError, getRequestHeader, type H3Event } from 'h3'

/*
 * Refuses an oversized request BEFORE its body is buffered. `readBody` pulls the
 * entire body into memory first, so any size check made after it has already
 * paid for the megabytes it was meant to prevent.
 *
 * Node's HTTP parser enforces that a request carries exactly Content-Length
 * bytes, so trusting that header is sound. A body with no declared length
 * (Transfer-Encoding: chunked) cannot be bounded without reading it, and
 * nothing that talks to these endpoints (a browser `fetch` of a JSON string,
 * nginx with request buffering on) sends one, so it is refused too.
 */
export function assertBodyWithin(event: H3Event, maxBytes: number): void {
  const declared = getRequestHeader(event, 'content-length')
  if (declared !== undefined) {
    const length = Number(declared)
    if (!Number.isFinite(length) || length < 0 || length > maxBytes) throw tooLarge()
    return
  }
  if (getRequestHeader(event, 'transfer-encoding') !== undefined) throw tooLarge()
}

function tooLarge() {
  return createError({ statusCode: 413, statusMessage: 'Payload Too Large' })
}
