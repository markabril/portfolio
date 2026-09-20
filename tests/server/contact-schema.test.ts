import { describe, expect, it } from 'vitest'
import { contactSchema } from '~~/server/utils/contact-schema'

const valid = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  message: 'I would like to talk about a contract role at our company.',
  startedAt: Date.now() - 8000,
}

describe('contactSchema', () => {
  it('accepts a well-formed submission', () => {
    expect(contactSchema.safeParse(valid).success).toBe(true)
  })

  it('rejects a malformed email', () => {
    expect(contactSchema.safeParse({ ...valid, email: 'nope' }).success).toBe(false)
  })

  it('rejects a message that is too short', () => {
    expect(contactSchema.safeParse({ ...valid, message: 'hi' }).success).toBe(false)
  })

  it('rejects a message that is too long', () => {
    expect(contactSchema.safeParse({ ...valid, message: 'x'.repeat(2001) }).success).toBe(false)
  })

  it('rejects a name that is too short', () => {
    expect(contactSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false)
  })

  it('rejects a name that is too long', () => {
    expect(contactSchema.safeParse({ ...valid, name: 'A'.repeat(81) }).success).toBe(false)
  })

  it('rejects a filled honeypot', () => {
    const result = contactSchema.safeParse({ ...valid, company: 'Bot Corp' })
    expect(result.success).toBe(false)
    expect(result.error?.issues.some((issue) => issue.path.includes('company'))).toBe(true)
  })

  it('accepts an absent honeypot', () => {
    expect(contactSchema.safeParse(valid).success).toBe(true)
  })

  it('rejects a submission faster than two seconds', () => {
    const result = contactSchema.safeParse({ ...valid, startedAt: Date.now() - 200 })
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('too quickly')
  })
})
