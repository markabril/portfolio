// schema/portfolio.ts
import { z } from 'zod'

const socialSchema = z.object({
  platform: z.string().min(1),
  label: z.string().min(1),
  url: z.url(),
})

const highlightSchema = z.object({
  value: z.string().min(1),
  unit: z.string().optional(),
  label: z.string().min(1),
})

const profileSchema = z.object({
  name: z.string().min(1),
  initials: z.string().min(1).max(3),
  role: z.string().min(1),
  tagline: z.string().min(1),
  location: z.string().min(1),
  availability: z.object({
    status: z.enum(['open', 'limited', 'closed']),
    label: z.string().min(1),
  }),
  avatar: z.string().min(1),
  resumeUrl: z.string().min(1),
  socials: z.array(socialSchema),
})

const aboutSchema = z.object({
  heading: z.string().min(1),
  body: z.string().min(1),
  highlights: z.array(highlightSchema),
})

const skillGroupSchema = z.object({
  name: z.string().min(1),
  items: z.array(
    z.object({
      name: z.string().min(1),
      icon: z.string().min(1),
      level: z.enum(['core', 'working', 'familiar']),
    }),
  ),
})

const projectSchema = z.object({
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be lowercase kebab-case'),
  title: z.string().min(1),
  summary: z.string().min(1),
  year: z.number().int().min(1990).max(2100),
  role: z.string().min(1),
  featured: z.boolean(),
  size: z.enum(['wide', 'tall', 'standard']),
  tags: z.array(z.string().min(1)),
  cover: z.object({ src: z.string().min(1), alt: z.string().min(1) }),
  links: z.object({ live: z.url().optional(), repo: z.url().optional() }),
  body: z.string().min(1),
})

const experienceSchema = z.object({
  company: z.string().min(1),
  role: z.string().min(1),
  start: z.string().regex(/^\d{4}(-\d{2})?$/, 'expected YYYY or YYYY-MM'),
  end: z
    .string()
    .regex(/^\d{4}(-\d{2})?$/, 'expected YYYY or YYYY-MM')
    .nullable(),
  location: z.string().min(1),
  highlights: z.array(z.string().min(1)),
  tech: z.array(z.string().min(1)),
})

const educationSchema = z.object({
  school: z.string().min(1),
  credential: z.string().min(1),
  start: z.string().min(1),
  end: z.string().min(1),
})

const certificationSchema = z.object({
  name: z.string().min(1),
  issuer: z.string().min(1),
  // Four digits: the timeline prints the year as-is, so a free-form string
  // here would render "last year" straight onto the page.
  year: z.string().regex(/^\d{4}$/, 'year must be YYYY'),
  // Optional: not every credential has a public verification page.
  credentialUrl: z.url().optional(),
  credentialId: z.string().min(1).optional(),
})

// Named `contactConfigSchema`, not `contactSchema` — the form submission schema
// in server/utils/contact-schema.ts (Task 14) owns that name.
const contactConfigSchema = z.object({
  heading: z.string().min(1),
  body: z.string().min(1),
  email: z.email(),
  successMessage: z.string().min(1),
})

export const portfolioSchema = z
  .object({
    meta: z.object({
      title: z.string().min(1),
      description: z.string().min(1),
      url: z.url(),
      ogImage: z.string().min(1),
      locale: z.string().min(2),
    }),
    profile: profileSchema,
    about: aboutSchema,
    skills: z.object({ groups: z.array(skillGroupSchema) }),
    projects: z.array(projectSchema),
    experience: z.array(experienceSchema),
    education: z.array(educationSchema),
    certifications: z.array(certificationSchema).default([]),
    contact: contactConfigSchema,
    theme: z.object({
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      accentAlt: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    }),
  })
  .refine(
    (data) => new Set(data.projects.map((p) => p.slug)).size === data.projects.length,
    { message: 'project slugs must be unique', path: ['projects'] },
  )

export type Portfolio = z.infer<typeof portfolioSchema>
export type Certification = Portfolio['certifications'][number]
export type Profile = Portfolio['profile']
export type AboutConfig = Portfolio['about']
export type SkillGroup = Portfolio['skills']['groups'][number]
export type Project = Portfolio['projects'][number]
export type ExperienceEntry = Portfolio['experience'][number]
export type EducationEntry = Portfolio['education'][number]
export type ContactConfig = Portfolio['contact']
export type Social = Profile['socials'][number]
export type Highlight = AboutConfig['highlights'][number]
