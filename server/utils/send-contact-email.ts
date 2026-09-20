// Deliberately dependency-free: the Resend Node SDK pulls in Node built-ins
// that do not exist in the Cloudflare Workers runtime.

export interface ContactPayload {
  name: string
  email: string
  message: string
}

export interface MailConfig {
  apiKey: string
  from: string
  to: string
}

export async function sendContactEmail(
  payload: ContactPayload,
  config: MailConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.from,
      to: [config.to],
      reply_to: payload.email,
      subject: `Portfolio enquiry from ${payload.name}`,
      text: `From: ${payload.name} <${payload.email}>\n\n${payload.message}`,
    }),
  })

  if (!response.ok) {
    // Status only — the response body and the key never enter the error.
    throw new Error(`Resend rejected the message (status ${response.status})`)
  }
}
