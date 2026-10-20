import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { createEvent } from 'h3'
import { assertBodyWithin } from '~~/server/lib/body-limit'

function eventWith(headers: Record<string, string>) {
  const req = new IncomingMessage(new Socket())
  Object.assign(req.headers, headers)
  return createEvent(req, new ServerResponse(req))
}

describe('assertBodyWithin', () => {
  it('passes a declared length at or under the limit', () => {
    expect(() => assertBodyWithin(eventWith({ 'content-length': '100' }), 100)).not.toThrow()
    expect(() => assertBodyWithin(eventWith({ 'content-length': '0' }), 100)).not.toThrow()
  })

  it('passes a request that declares no body at all', () => {
    expect(() => assertBodyWithin(eventWith({}), 100)).not.toThrow()
  })

  it('refuses a declared length over the limit with a generic 413', () => {
    expect.assertions(2)
    try {
      assertBodyWithin(eventWith({ 'content-length': '101' }), 100)
    } catch (error) {
      expect(error).toMatchObject({ statusCode: 413, statusMessage: 'Payload Too Large' })
      expect(JSON.stringify(error)).not.toContain('101')
    }
  })

  it.each(['abc', '-1', 'Infinity', '1e999'])('refuses an unusable Content-Length (%s)', (value) => {
    expect(() => assertBodyWithin(eventWith({ 'content-length': value }), 100)).toThrow()
  })

  it('refuses a body with no declared length (chunked)', () => {
    expect(() => assertBodyWithin(eventWith({ 'transfer-encoding': 'chunked' }), 100)).toThrow()
  })

  it('trusts Content-Length when both headers are present, as Node enforces it', () => {
    expect(() =>
      assertBodyWithin(eventWith({ 'content-length': '10', 'transfer-encoding': 'chunked' }), 100),
    ).not.toThrow()
  })
})
