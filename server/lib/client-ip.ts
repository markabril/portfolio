/*
 * Derives the rate-limit key for a request. Pure (no h3, no Nuxt) so every
 * spoofing case can be unit-tested directly.
 *
 * Why this is not just "the client's IP":
 *  - X-Forwarded-For is client-controlled. h3's `xForwardedFor: true` takes its
 *    LEFTMOST token, and even behind nginx's default $proxy_add_x_forwarded_for
 *    (which appends) the client's own prefix survives. Rotating that prefix
 *    would mint unlimited fresh lockout buckets. So by default the header is
 *    ignored and the socket address is used.
 *  - Behind a reverse proxy the socket address is the proxy, so every visitor
 *    would share one bucket. The operator opts in with NUXT_TRUST_PROXY=true;
 *    then the RIGHTMOST token is used, because that is the hop the trusted
 *    proxy itself appended (everything to its left is client-supplied).
 *  - Even with the flag set, the header is honoured only when the socket peer
 *    is loopback or private (see isPrivatePeer). If the port is also reachable
 *    directly, a public peer's header is attacker-controlled and is ignored.
 *  - The result is validated with net.isIP, so arbitrary strings can never
 *    become map keys; anything invalid lands in one shared bucket.
 *  - IPv4-mapped IPv6 (::ffff:1.2.3.4) is normalised to plain IPv4, and IPv6 is
 *    collapsed to its /64, because one subscriber is routinely handed 2^64
 *    addresses and would otherwise get a fresh bucket per guess.
 */
import { isIP } from 'node:net'

export const SHARED_KEY = 'unknown'

export interface ClientKeyInput {
  /** event.node.req.socket.remoteAddress */
  remoteAddress: string | undefined
  /** The raw X-Forwarded-For header value, if any. */
  forwardedFor: string | undefined
  /** Whether a reverse proxy we operate sits in front (NUXT_TRUST_PROXY=true). */
  trustProxy: boolean
}

/** Expands an IPv6 literal to eight 16-bit groups, or null when malformed. */
function expandIPv6(address: string): number[] | null {
  let text = address.toLowerCase()

  // An embedded dotted IPv4 tail (::ffff:1.2.3.4) becomes two hex groups.
  const dotted = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text)
  if (dotted) {
    const octets = dotted.slice(1, 5).map(Number)
    if (octets.some((n) => n > 255)) return null
    const high = ((octets[0]! << 8) | octets[1]!).toString(16)
    const low = ((octets[2]! << 8) | octets[3]!).toString(16)
    text = `${text.slice(0, dotted.index)}${high}:${low}`
  }

  const halves = text.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null

  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  const numbers = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN))
  return numbers.length === 8 && numbers.every((n) => Number.isInteger(n)) ? numbers : null
}

/** Validates and normalises one address; the shared key for anything unusable. */
function normalise(candidate: string | undefined): string {
  if (!candidate) return SHARED_KEY
  // A zone id (fe80::1%eth0) is local scope, not part of the address.
  const address = candidate.split('%')[0]!
  const family = isIP(address)
  if (family === 4) return address
  if (family !== 6) return SHARED_KEY

  const groups = expandIPv6(address)
  if (!groups) return SHARED_KEY

  // ::ffff:a.b.c.d (IPv4-mapped): the same client as plain a.b.c.d.
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff].join('.')
  }

  // The /64: the first four groups, canonical lower-case hex.
  return `v6:${groups.slice(0, 4).map((g) => g.toString(16)).join(':')}/64`
}

/** True for an IPv4 address in loopback, RFC1918 or link-local space. */
function isPrivateIPv4(octets: number[]): boolean {
  const [a, b] = octets as [number, number]
  return (
    a === 127 || // 127.0.0.0/8
    a === 10 || // 10.0.0.0/8
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 168) || // 192.168.0.0/16
    (a === 169 && b === 254) // 169.254.0.0/16
  )
}

/*
 * Whether the socket peer is loopback or private (127/8, ::1, 10/8, 172.16/12,
 * 192.168/16, 169.254/16, fc00::/7, and any of those IPv4 ranges in ::ffff: form).
 * X-Forwarded-For is only believable when it was written by a proxy on our own
 * network. If the app port is also reachable directly, the peer is a public
 * address and the header is whatever the client chose to send.
 */
export function isPrivatePeer(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false
  const address = remoteAddress.split('%')[0]!
  const family = isIP(address)
  if (family === 4) return isPrivateIPv4(address.split('.').map(Number))
  if (family !== 6) return false

  const groups = expandIPv6(address)
  if (!groups) return false
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return isPrivateIPv4([groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff])
  }
  if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true // ::1
  return (groups[0]! & 0xfe00) === 0xfc00 // fc00::/7 (unique local)
}

export function clientKey({ remoteAddress, forwardedFor, trustProxy }: ClientKeyInput): string {
  // Both conditions: the operator opted in AND this connection really came from
  // a proxy on a private or loopback address. Otherwise the header is ignored.
  if (trustProxy && isPrivatePeer(remoteAddress) && forwardedFor && forwardedFor.trim()) {
    // Rightmost hop: the one our own proxy appended. A trailing comma yields an
    // empty token, which normalise() rejects into the shared bucket.
    const hops = forwardedFor.split(',')
    return normalise(hops[hops.length - 1]!.trim())
  }
  return normalise(remoteAddress)
}
