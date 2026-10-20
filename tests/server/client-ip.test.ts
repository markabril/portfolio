import { describe, expect, it } from 'vitest'
import { SHARED_KEY, clientKey } from '~~/server/lib/client-ip'

const direct = (remoteAddress: string | undefined, forwardedFor?: string) =>
  clientKey({ remoteAddress, forwardedFor, trustProxy: false })
const proxied = (remoteAddress: string | undefined, forwardedFor?: string) =>
  clientKey({ remoteAddress, forwardedFor, trustProxy: true })

describe('clientKey: default (proxy not trusted)', () => {
  it('uses the socket address', () => {
    expect(direct('203.0.113.7')).toBe('203.0.113.7')
  })

  it('ignores X-Forwarded-For entirely, however it is shaped', () => {
    expect(direct('203.0.113.7', '9.9.9.9')).toBe('203.0.113.7')
    expect(direct('203.0.113.7', '9.9.9.9, 8.8.8.8')).toBe('203.0.113.7')
    expect(direct('203.0.113.7', 'not-an-ip')).toBe('203.0.113.7')
  })

  it('rotating the header yields the SAME key (the spoofing case)', () => {
    const keys = new Set(Array.from({ length: 50 }, (_, i) => direct('203.0.113.7', `10.0.0.${i}`)))
    expect(keys.size).toBe(1)
  })

  it('puts a missing socket address in the shared bucket', () => {
    expect(direct(undefined)).toBe(SHARED_KEY)
    expect(direct('')).toBe(SHARED_KEY)
  })

  it('puts anything that is not an IP in the shared bucket', () => {
    expect(direct('not-an-ip')).toBe(SHARED_KEY)
    expect(direct('1.2.3.4; DROP TABLE')).toBe(SHARED_KEY)
    expect(direct('1.2.3')).toBe(SHARED_KEY)
    expect(direct('999.1.1.1')).toBe(SHARED_KEY)
    expect(direct('x'.repeat(10_000))).toBe(SHARED_KEY)
  })
})

describe('clientKey: IPv4-mapped IPv6', () => {
  it('normalises ::ffff:a.b.c.d to the plain IPv4 address', () => {
    expect(direct('::ffff:1.2.3.4')).toBe('1.2.3.4')
    expect(direct('::FFFF:1.2.3.4')).toBe('1.2.3.4')
  })

  it('normalises the hex form of a mapped address too', () => {
    expect(direct('::ffff:102:304')).toBe('1.2.3.4')
    expect(direct('0:0:0:0:0:ffff:0102:0304')).toBe('1.2.3.4')
  })

  it('gives the mapped and plain forms of one client one bucket', () => {
    expect(direct('::ffff:1.2.3.4')).toBe(direct('1.2.3.4'))
  })
})

describe('clientKey: IPv6 collapses to its /64', () => {
  it('gives every address in one /64 the same key', () => {
    const a = direct('2001:db8:aaaa:bbbb::1')
    expect(direct('2001:db8:aaaa:bbbb:ffff:ffff:ffff:ffff')).toBe(a)
    expect(direct('2001:DB8:AAAA:BBBB:1:2:3:4')).toBe(a)
    expect(direct('2001:db8:aaaa:bbbb:0:0:0:1')).toBe(a)
  })

  it('gives different /64s different keys', () => {
    expect(direct('2001:db8:aaaa:bbbb::1')).not.toBe(direct('2001:db8:aaaa:bbbc::1'))
    expect(direct('2001:db8:aaaa:bbbb::1')).not.toBe(direct('2001:db8:aaab:bbbb::1'))
  })

  it('does not collide with an IPv4 address', () => {
    expect(direct('2001:db8:aaaa:bbbb::1')).not.toBe(direct('1.2.3.4'))
  })

  it('handles compressed, leading and trailing :: forms and zone ids', () => {
    expect(direct('::1')).toBe(direct('0:0:0:0:0:0:0:2'))
    expect(direct('fe80::1%eth0')).toBe(direct('fe80::2'))
    expect(direct('2001:db8::')).toBe(direct('2001:db8:0:0:1:1:1:1'))
  })

  it('does not treat other ::ffff-looking addresses as mapped IPv4', () => {
    // Fifth group non-zero: not an IPv4-mapped address, so it is a plain /64.
    expect(direct('1::ffff:1.2.3.4')).not.toBe('1.2.3.4')
  })
})

describe('clientKey: explicit proxy trust', () => {
  it('uses the rightmost X-Forwarded-For hop, not the leftmost', () => {
    expect(proxied('10.0.0.1', '6.6.6.6, 203.0.113.7')).toBe('203.0.113.7')
  })

  it('cannot be steered by client-prepended entries', () => {
    const keys = new Set(
      Array.from({ length: 50 }, (_, i) => proxied('10.0.0.1', `10.9.9.${i}, 198.51.100.4, 203.0.113.7`)),
    )
    expect(keys).toEqual(new Set(['203.0.113.7']))
  })

  it('tolerates whitespace and a single-entry header', () => {
    expect(proxied('10.0.0.1', '  203.0.113.7  ')).toBe('203.0.113.7')
    expect(proxied('10.0.0.1', '6.6.6.6 ,   203.0.113.7')).toBe('203.0.113.7')
  })

  it('falls back to the socket address when the header is absent', () => {
    expect(proxied('203.0.113.7')).toBe('203.0.113.7')
    expect(proxied('203.0.113.7', '')).toBe('203.0.113.7')
  })

  it('puts an invalid rightmost hop in the shared bucket rather than a map key', () => {
    expect(proxied('10.0.0.1', '1.2.3.4, <script>')).toBe(SHARED_KEY)
    expect(proxied('10.0.0.1', '1.2.3.4,')).toBe(SHARED_KEY)
    expect(proxied('10.0.0.1', 'unknown')).toBe(SHARED_KEY)
  })

  it('applies the same IPv4-mapped and /64 normalisation to the forwarded hop', () => {
    expect(proxied('10.0.0.1', '::ffff:1.2.3.4')).toBe('1.2.3.4')
    expect(proxied('10.0.0.1', '2001:db8:aaaa:bbbb::1')).toBe(direct('2001:db8:aaaa:bbbb:9::9'))
  })
})

describe('clientKey: proxy trust is tied to the socket peer', () => {
  const SPOOF = '198.51.100.99'

  it('ignores X-Forwarded-For when the flag is set but the peer is public', () => {
    // The port is reachable directly: the header is attacker-controlled.
    expect(proxied('203.0.113.7', SPOOF)).toBe('203.0.113.7')
    expect(proxied('2001:db8:aaaa:bbbb::1', SPOOF)).toBe(direct('2001:db8:aaaa:bbbb::1'))
  })

  it('cannot be steered by rotating the header from a public peer', () => {
    const keys = new Set(Array.from({ length: 50 }, (_, i) => proxied('203.0.113.7', `198.51.100.${i}`)))
    expect(keys).toEqual(new Set(['203.0.113.7']))
  })

  it('uses the rightmost hop when the peer is loopback', () => {
    expect(proxied('127.0.0.1', `6.6.6.6, ${SPOOF}`)).toBe(SPOOF)
    expect(proxied('::1', `6.6.6.6, ${SPOOF}`)).toBe(SPOOF)
    expect(proxied('::ffff:127.0.0.1', `6.6.6.6, ${SPOOF}`)).toBe(SPOOF)
    expect(proxied('127.255.255.254', SPOOF)).toBe(SPOOF)
  })

  it.each([
    ['10.0.0.1'],
    ['10.255.255.255'],
    ['172.16.0.1'],
    ['172.31.255.255'],
    ['192.168.1.1'],
    ['169.254.10.10'],
    ['fc00::1'],
    ['fd12:3456:789a::1'],
    ['::ffff:10.0.0.1'],
    ['::ffff:192.168.0.5'],
  ])('trusts the header from private peer %s', (peer) => {
    expect(proxied(peer, SPOOF)).toBe(SPOOF)
  })

  it.each([
    ['9.255.255.255'],
    ['11.0.0.0'],
    ['172.15.255.255'],
    ['172.32.0.0'],
    ['192.167.255.255'],
    ['192.169.0.0'],
    ['169.253.0.1'],
    ['169.255.0.1'],
    ['126.255.255.255'],
    ['128.0.0.1'],
    ['fbff::1'],
    ['fe00::1'],
    ['2001:db8::1'],
    ['::ffff:8.8.8.8'],
    ['::2'],
  ])('does not trust the header from non-private peer %s', (peer) => {
    expect(proxied(peer, SPOOF)).toBe(direct(peer))
  })

  it('does not trust the header when the peer is missing or invalid', () => {
    expect(proxied(undefined, SPOOF)).toBe(SHARED_KEY)
    expect(proxied('not-an-ip', SPOOF)).toBe(SHARED_KEY)
  })

  it('never trusts the header when the flag is off, even from a loopback peer', () => {
    expect(direct('127.0.0.1', SPOOF)).toBe('127.0.0.1')
  })
})
