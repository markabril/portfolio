/*
 * scrypt from node:crypto, not bcrypt or argon2: it is a deliberately slow,
 * memory-hard password hash that ships with Node, so a stolen hash is
 * expensive to crack and the project gains no native dependency.
 *
 * Lives in server/lib, not server/utils: Nitro auto-imports every export of
 * server/utils, and admin-auth.ts re-exports these two, which would register
 * each name twice. It also imports no store or alias, so scripts/hash-password.ts
 * can run it under tsx, outside Nuxt, where the `~~/` alias does not resolve.
 *
 * Async on purpose: scrypt at these costs takes hundreds of milliseconds. The
 * callback form runs on libuv's threadpool, so a burst of login attempts cannot
 * stall the event loop (and with it the public site). scryptSync would.
 *
 * Stored format: scrypt$N=<n>,r=<r>,p=<p>$<saltHex>$<hashHex>. The cost is
 * written into the string so it can be raised later without invalidating
 * existing hashes. The older scrypt$<saltHex>$<hashHex> form (no parameters)
 * is still accepted and means Node's defaults at the time: N=16384, r=8, p=1.
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

const KEY_LENGTH = 64
const HEX = /^(?:[0-9a-fA-F]{2})+$/
const PARAMS = /^N=(\d{1,9}),r=(\d{1,3}),p=(\d{1,3})$/

// OWASP's current floor for scrypt is N=2^17, r=8, p=1.
const COST = { N: 131072, r: 8, p: 1 } as const
const LEGACY_COST = { N: 16384, r: 8, p: 1 } as const
// scrypt needs 128 * N * r bytes (128 MiB at the cost above); Node's 32 MiB
// default would throw "memory limit exceeded", so the ceiling is raised.
const MAXMEM = 192 * 1024 * 1024

interface Cost {
  N: number
  r: number
  p: number
}

function derive(password: string, salt: string, cost: Cost): Promise<Buffer> {
  const options: ScryptOptions = { ...cost, maxmem: MAXMEM }
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, options, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const hash = (await derive(password, salt, COST)).toString('hex')
  return `scrypt$N=${COST.N},r=${COST.r},p=${COST.p}$${salt}$${hash}`
}

/** Parses the cost segment of a stored hash; null when it is not acceptable. */
function parseCost(segment: string): Cost | null {
  const match = PARAMS.exec(segment)
  if (!match) return null
  const [N, r, p] = [Number(match[1]), Number(match[2]), Number(match[3])]
  // scrypt requires N to be a power of two greater than one.
  if (N < 2 || (N & (N - 1)) !== 0 || r < 1 || p < 1) return null
  // Refuse anything the memory ceiling would reject anyway, before spending time on it.
  if (128 * N * r > MAXMEM) return null
  return { N, r, p }
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = typeof stored === 'string' ? stored.split('$') : []
  if (parts[0] !== 'scrypt' || (parts.length !== 3 && parts.length !== 4)) return false

  const legacy = parts.length === 3
  const cost = legacy ? LEGACY_COST : parseCost(parts[1]!)
  const salt = parts[legacy ? 1 : 2]!
  const hash = parts[legacy ? 2 : 3]!
  if (!cost || !HEX.test(salt) || !HEX.test(hash)) return false

  const expected = Buffer.from(hash, 'hex')
  if (expected.length !== KEY_LENGTH) return false

  try {
    // The salt is the lowercase hex string we generated, used verbatim, so an
    // uppercased copy of a hash (some tools do that) still verifies.
    const candidate = await derive(password, salt.toLowerCase(), cost)
    // Constant time: a byte-by-byte early return would leak how much of the
    // hash matched through response timing. Lengths are equal by the check above.
    return timingSafeEqual(candidate, expected)
  } catch {
    return false
  }
}
