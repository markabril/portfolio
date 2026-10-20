// tests/fixtures/portfolio.fixture.ts
import type { Portfolio } from '~~/schema/portfolio'

export const validPortfolio: Portfolio = {
  meta: {
    title: 'Anthony Abril — Full-stack developer',
    description: 'Full-stack developer building fast, accessible web products.',
    url: 'https://example.com',
    ogImage: '/og.png',
    locale: 'en',
  },
  profile: {
    name: 'Anthony Abril',
    initials: 'AA',
    role: 'Full-stack developer',
    tagline: 'Building fast, accessible web products.',
    location: 'Manila, PH',
    availability: { status: 'open', label: 'Available for work' },
    avatar: '/avatar.jpg',
    resumeUrl: '/resume.pdf',
    socials: [
      { platform: 'github', label: 'GitHub', url: 'https://github.com/example' },
    ],
  },
  about: {
    heading: 'About',
    body: 'I build web products.',
    highlights: [{ value: '6', unit: 'yrs', label: 'shipping' }],
  },
  skills: {
    groups: [
      {
        name: 'Frontend',
        items: [{ name: 'Vue', icon: 'simple-icons:vuedotjs', level: 'core' }],
      },
    ],
  },
  projects: [
    {
      slug: 'ledger-api',
      title: 'Ledger API',
      summary: 'A double-entry ledger.',
      year: 2026,
      role: 'Lead developer',
      featured: true,
      size: 'wide',
      tags: ['nuxt', 'postgres'],
      cover: { src: '/projects/ledger.png', alt: 'Ledger API dashboard' },
      links: { live: 'https://example.com', repo: 'https://github.com/example/l' },
      body: '## Problem\n\nIt was slow.',
    },
  ],
  experience: [
    {
      company: 'Acme',
      role: 'Senior developer',
      start: '2022-01',
      end: null,
      location: 'Remote',
      highlights: ['Shipped the thing'],
      tech: ['nuxt'],
    },
  ],
  education: [
    { school: 'University', credential: 'BSc Computer Science', start: '2014', end: '2018' },
  ],
  certifications: [
    {
      name: 'Certified Widget Engineer',
      issuer: 'Widget Institute',
      year: '2023',
      credentialUrl: 'https://example.com/credential/123',
    },
    { name: 'Uncredentialed Course', issuer: 'Some Academy', year: '2021' },
  ],
  contact: {
    heading: 'Get in touch',
    body: 'Open to roles and freelance work.',
    email: 'hello@example.com',
    successMessage: 'Thanks — I will reply within a couple of days.',
  },
  theme: { accent: '#7c3aed', accentAlt: '#06b6d4' },
}
