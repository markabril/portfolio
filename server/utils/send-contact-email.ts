// Deliberately dependency-free: a single fetch call to Resend's HTTP API needs
// no SDK, keeps the server bundle small, and gives tests one function to stub.
// (This once also avoided Node built-ins missing from Cloudflare Workers; the
// project now runs on a Node server, but the reasons above still stand.)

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
  // I4: strip CR/LF from the name before it reaches the subject line — a
  // visitor-controlled string otherwise lands there verbatim, and a bare
  // newline in a subject is worth closing off defensively even though this
  // goes through Resend's JSON API rather than raw SMTP headers.
  const safeName = payload.name.replace(/[\r\n]/g, '')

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
      subject: `Portfolio enquiry from ${safeName}`,
      text: `From: ${payload.name} <${payload.email}>\n\n${payload.message}`,
    }),
  })

  if (!response.ok) {
    // Status only — the response body and the key never enter the error.
    throw new Error(`Resend rejected the message (status ${response.status})`)
  }
}
