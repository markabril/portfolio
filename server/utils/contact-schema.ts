import { z } from 'zod'

const MIN_FILL_MS = 2000

export const contactSchema = z
  .object({
    name: z.string().min(2).max(80),
    email: z.email(),
    message: z.string().min(20).max(2000),
    // Honeypot: real people never see this field, so it must stay empty.
    company: z.string().optional(),
    startedAt: z.number().int().positive(),
  })
  .refine((data) => !data.company, { message: 'rejected', path: ['company'] })
  .refine((data) => Date.now() - data.startedAt >= MIN_FILL_MS, {
    message: 'submitted too quickly',
    path: ['startedAt'],
  })

export type ContactInput = z.infer<typeof contactSchema>
