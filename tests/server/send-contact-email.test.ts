import { describe, expect, it, vi } from 'vitest'
import { sendContactEmail } from '~~/server/utils/send-contact-email'

const payload = { name: 'Jane Doe', email: 'jane@example.com', message: 'Hello there, a real message.' }
const config = { apiKey: 're_secret_key_value', from: 'Site <hi@site.com>', to: 'me@site.com' }

const okResponse = () => new Response(JSON.stringify({ id: 'x' }), { status: 200 })

describe('sendContactEmail', () => {
  it('posts to the resend endpoint with the bearer token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse())
    await sendContactEmail(payload, config, fetchMock as unknown as typeof fetch)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer re_secret_key_value')
  })

  it('sends the visitor address as reply_to, not as the sender', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse())
    await sendContactEmail(payload, config, fetchMock as unknown as typeof fetch)

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body)
    expect(body.from).toBe(config.from)
    expect(body.to).toEqual([config.to])
    expect(body.reply_to).toBe('jane@example.com')
    expect(body.text).toContain('Hello there, a real message.')
  })

  it('throws when resend returns a non-2xx response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('nope', { status: 422 }))
    await expect(
      sendContactEmail(payload, config, fetchMock as unknown as typeof fetch),
    ).rejects.toThrow()
  })

  it('never leaks the api key in the thrown error', async () => {
    // The mocked body itself contains the key, so an implementation that
    // interpolates response.text() into the thrown error would leak it here.
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(`rejected: ${config.apiKey}`, { status: 422 }),
    )

    let thrown: Error | undefined
    try {
      await sendContactEmail(payload, config, fetchMock as unknown as typeof fetch)
    } catch (error) {
      thrown = error as Error
    }

    expect(thrown).toBeInstanceOf(Error)
    const serialized = `${thrown?.message}${thrown?.stack ?? ''}`
    expect(serialized).not.toContain(config.apiKey)
  })
})
