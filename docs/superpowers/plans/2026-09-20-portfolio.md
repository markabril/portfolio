# Personal Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Nuxt 4 personal portfolio whose entire content is driven by one validated `portfolio.json`, styled as dark "Aurora Glass" with a bento grid, animated with GSAP, deployed to Cloudflare Workers with a working contact form.

**Architecture:** One JSON file at the repo root is parsed once through a Zod schema that also generates the TypeScript types. Only the two page components read that config; every section component receives typed props, so sections are testable against fixtures in isolation. All routes prerender to static HTML; the single runtime endpoint is `POST /api/contact`, which calls Resend over plain `fetch` so no Node built-ins reach the Workers runtime.

**Tech Stack:** Nuxt 4, Vue 3, TypeScript, Zod 4, GSAP 3 (ScrollTrigger), `marked`, Vitest + `@nuxt/test-utils`, Cloudflare Pages/Workers via Nitro, Resend HTTP API.

**Note on SplitText:** the spec allowed a hand-rolled line-splitting fallback, and this plan takes it. The hero wraps its own lines in overflow-clipped spans (Task 9), which gives the same wipe reveal with no extra GSAP plugin and no licensing question to resolve at install time.

**Spec:** `docs/superpowers/specs/2026-09-20-portfolio-design.md`

## Global Constraints

Every task's requirements implicitly include this section.

- **Node v20.19.0** (set via nvm), with **`nuxt` pinned to exactly `4.4.5`**. These two go together and neither may be changed independently. Nuxt dropped Node 20 support at 4.4.6; current Nuxt (4.5.2) declares `^22.19.0 || ^24.11.0 || >=26.0.0`, and its `cssnano@8` dependency calls `Set.prototype.difference`, which does not exist on Node 20 — it throws as soon as Nuxt's Vite config resolves. 4.4.5 is the last release that runs on Node 20. The owner chose to stay on Node 20; if a future dependency raises its floor again, the fix is to move to Node 22+ and unpin, not to bump Nuxt alone.
- **npm registry is public npm** (`https://registry.npmjs.org/`, set globally). The previously configured proxy returned HTTP 500 for every request.
- **Components are auto-imported by bare filename**, with no directory prefix. `nuxt.config.ts` sets `components: [{ path: '~/components', pathPrefix: false }]`. Without it Nuxt's default prefixes by folder — `app/components/ui/GlassCard.vue` registers as `<UiGlassCard>` and `app/components/sections/HeroSection.vue` as `<SectionsHeroSection>`. Every template in this plan uses bare names (`<GlassCard>`, `<TagChip>`, `<AuroraBackdrop>`, `<HeroSection>`), so the config matches the plan rather than the plan bending to the default. There are no filename collisions across `ui/`, `layout/` and `sections/`; if one is ever introduced, rename the file rather than re-enabling prefixes.
- **No Node built-ins anywhere under `server/`.** No `fs`, `path`, `crypto`, `buffer`, no SDKs that import them. Cloudflare Workers is not a Node runtime. Use `fetch` and Web APIs only.
- **Zod 4 API** (`z.email()`, `z.url()`), not the Zod 3 `z.string().email()` style.
- **Continuous and scroll-linked animation uses only `transform` and `opacity`.** Never animate `filter`, `background`, `width`, `height`, or `top`/`left` — those force layout or re-rasterise every frame, which is what this rule exists to prevent.
  **Discrete state-change transitions are exempt**: a paint-only property (`color`, `background-color`, `border-color`) transitioning on `:hover`, `:focus`, or a class toggle is permitted, because it runs once on interaction rather than per frame. The earlier blanket wording would have banned ordinary hover styling, which was never the intent.
- **No element is hidden by CSS alone.** Every animation from-state rule is scoped under `html.motion-ready`, a class added by the GSAP plugin on client init only when motion is allowed.
- **`prefers-reduced-motion: reduce` is a complete path**, not a degraded one. Elements render at their final state; nothing is invisible.
- **Project `slug` values must be unique** — enforced in the schema.
- **Dark theme only.** No light-mode toggle in this build.
- **Accent colours come from `theme.accent` / `theme.accentAlt`** in JSON, applied as CSS custom properties. Never hardcode accent hexes in component styles.
- **Commit after every task.** Conventional commit prefixes (`feat:`, `test:`, `chore:`, `docs:`).

---

## File Structure

| File | Responsibility |
|---|---|
| `portfolio.json` | The only file edited to change site content |
| `schema/portfolio.ts` | Zod schema for the content file; source of all content types |
| `scripts/validate-content.mjs` | Pre-build gate — parses `portfolio.json`, exits non-zero on failure |
| `app/composables/usePortfolio.ts` | Parses and caches the config; called only by pages |
| `app/composables/useReveal.ts` | Owns all GSAP ScrollTrigger lifecycles and cleanup |
| `app/composables/useScrollSpy.ts` | Tracks which section is in view for the header |
| `app/plugins/gsap.client.ts` | Registers GSAP plugins, sets the reduced-motion flag and `.motion-ready` |
| `app/utils/markdown.ts` | Markdown → HTML with raw HTML dropped |
| `app/assets/css/tokens.css` | Colour, spacing, type and radius custom properties |
| `app/assets/css/main.css` | Resets, base typography, focus rings, motion-ready from-states |
| `app/components/ui/*` | Presentational primitives with no config knowledge |
| `app/components/layout/*` | Header, footer, aurora backdrop |
| `app/components/sections/*` | One component per page section, props-only |
| `app/pages/index.vue` | Composes sections; one of two files allowed to call `usePortfolio()` |
| `app/pages/projects/[slug].vue` | Case study detail; the other |
| `server/utils/contact-schema.ts` | Zod schema shared by the form and the route |
| `server/utils/send-contact-email.ts` | Pure, injectable Resend call — where the route logic is tested |
| `server/api/contact.post.ts` | Thin h3 adapter over the two files above |

---

### Task 1: Project scaffold and test harness

**Files:**
- Create: `package.json`, `nuxt.config.ts`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `app/app.vue`
- Create: `tests/smoke.test.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nothing.
- Produces: a working `npm test` and `npm run build`; the `~~` alias resolving to the repo root; `runtimeConfig` keys `resendApiKey`, `contactFrom`, `contactTo`.

- [ ] **Step 1: Verify the Node version before anything else**

Run: `node -v`
Expected: `v20.19.0` (already set via `nvm use 20.19.0`), or any version satisfying `^20.19.0 || >=22.12.0`. If it prints v20.16.0 or lower, run `nvm use 20.19.0` before continuing — Nuxt 4 will not install otherwise.

- [ ] **Step 2: Scaffold the Nuxt project into the existing directory**

```bash
npx nuxi@latest init . --force --package-manager npm --no-install --no-gitInit
npm pkg set dependencies.nuxt="4.4.5"
npm install
npm install -D vitest @nuxt/test-utils @vue/test-utils happy-dom tsx
npm install zod gsap marked
```

`--force` is required because `.gitignore` and `docs/` already exist. `--no-gitInit` protects the existing repo and its spec commit.

**Back up `.gitignore` before running `nuxi init`** — `--force` overwrites it with Nuxt's template, and the repo's version carries entries Nuxt's does not (`.superpowers/`, `.wrangler/`, `.env.*`, `!.env.example`). Restore it verbatim afterward and confirm `docs/` is untouched.

**The exact `4.4.5` pin is mandatory**, not a floor — see Global Constraints. `nuxi init` writes `^4.5.2`, which cannot run on Node 20.

- [ ] **Step 3: Write `nuxt.config.ts`**

```ts
export default defineNuxtConfig({
  compatibilityDate: '2026-09-20',
  devtools: { enabled: true },

  // NOTE: no `css:` key here. Task 5 creates tokens.css/main.css and registers
  // them then. Declaring stylesheets before they exist makes `nuxt dev` fail to
  // resolve the import, which would break Task 3's dev-server check.

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', href: '/favicon.ico' }],
    },
  },

  runtimeConfig: {
    resendApiKey: '',
    contactFrom: '',
    contactTo: '',
  },

  nitro: {
    preset: 'cloudflare_pages',
    prerender: {
      crawlLinks: true,
      routes: ['/', '/projects'],
    },
  },

  hooks: {
    /*
     * portfolio.json is read HERE, not imported at the top of this file.
     * @nuxt/test-utils' defineVitestConfig boots Nuxt to derive the Vite config,
     * so a top-level import would make the entire test suite depend on the
     * content file existing. This hook runs only during a real build.
     *
     * node:fs is allowed in this file: nuxt.config runs on the build machine,
     * never in the Workers runtime. The no-Node-built-ins rule covers server/.
     */
    async 'prerender:routes'(ctx) {
      const { readFile } = await import('node:fs/promises')
      const { resolve } = await import('node:path')
      try {
        const raw = await readFile(resolve(process.cwd(), 'portfolio.json'), 'utf8')
        const { projects } = JSON.parse(raw) as { projects: { slug: string }[] }
        for (const project of projects) ctx.routes.add(`/projects/${project.slug}`)
      } catch (error) {
        console.warn('[prerender] could not read portfolio.json; falling back to crawlLinks:', error)
      }
    },
  },
})
```

Nothing in this file requires `portfolio.json` to exist, so `npm test` works from this task onward. The hook adds a prerender route per project at build time; before Task 3 authors the content it warns and falls back to `crawlLinks`.

- [ ] **Step 4: Write `vitest.config.ts`**

```ts
import { defineVitestConfig } from '@nuxt/test-utils/config'

export default defineVitestConfig({
  test: {
    environmentOptions: {
      nuxt: { domEnvironment: 'happy-dom' },
    },
  },
})
```

Component tests opt into the Nuxt environment per-file with a `// @vitest-environment nuxt` comment. Plain logic tests run in Node, which is faster.

- [ ] **Step 5: Add scripts to `package.json`**

```json
{
  "scripts": {
    "dev": "nuxt dev",
    "build": "npm run validate:content && nuxt build",
    "preview": "nuxt preview",
    "postinstall": "nuxt prepare",
    "test": "vitest run",
    "test:watch": "vitest",
    "validate:content": "tsx scripts/validate-content.ts"
  }
}
```

The validator runs through `tsx`, not bare `node`: it imports the Zod schema
from `schema/portfolio.ts` directly, and Node 20 cannot load TypeScript. Using
`tsx` keeps one schema definition rather than a JavaScript copy that could drift.

- [ ] **Step 6: Write the smoke test**

```ts
// tests/smoke.test.ts
import { describe, expect, it } from 'vitest'

describe('test harness', () => {
  it('runs', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 7: Run the test suite**

Run: `npm test`
Expected: PASS, 1 test.

- [ ] **Step 8: Write `.env.example`**

```bash
# Resend API key — create at https://resend.com/api-keys
NUXT_RESEND_API_KEY=re_xxxxxxxxxxxx
# Verified sender, e.g. "Portfolio <hello@yourdomain.com>"
NUXT_CONTACT_FROM=
# Where contact form submissions are delivered
NUXT_CONTACT_TO=
```

Never create a real `.env` in a commit. `.gitignore` already excludes it.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "chore: scaffold nuxt 4 project with vitest harness"
```

---

### Task 2: Content schema

**Files:**
- Create: `schema/portfolio.ts`
- Test: `tests/schema/portfolio.test.ts`
- Create: `tests/fixtures/portfolio.fixture.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `portfolioSchema` (a `z.ZodType`), and the exported types `Portfolio`, `Profile`, `Project`, `SkillGroup`, `ExperienceEntry`, `EducationEntry`, `ContactConfig`, `AboutConfig`, `Social`, `Highlight`. Every later task imports its prop types from here.

- [ ] **Step 1: Write the fixture used by this and every component test**

```ts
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
  contact: {
    heading: 'Get in touch',
    body: 'Open to roles and freelance work.',
    email: 'hello@example.com',
    successMessage: 'Thanks — I will reply within a couple of days.',
  },
  theme: { accent: '#7c3aed', accentAlt: '#06b6d4' },
}
```

- [ ] **Step 2: Write the failing tests**

```ts
// tests/schema/portfolio.test.ts
import { describe, expect, it } from 'vitest'
import { portfolioSchema } from '~~/schema/portfolio'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('portfolioSchema', () => {
  it('accepts a valid config', () => {
    expect(() => portfolioSchema.parse(validPortfolio)).not.toThrow()
  })

  it('rejects a project missing a slug', () => {
    const bad = structuredClone(validPortfolio)
    delete (bad.projects[0] as Record<string, unknown>).slug
    const result = portfolioSchema.safeParse(bad)
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('slug')
  })

  it('rejects duplicate project slugs', () => {
    const bad = structuredClone(validPortfolio)
    bad.projects.push({ ...bad.projects[0]! })
    const result = portfolioSchema.safeParse(bad)
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('unique')
  })

  it('rejects a malformed social url', () => {
    const bad = structuredClone(validPortfolio)
    bad.profile.socials[0]!.url = 'not-a-url'
    expect(portfolioSchema.safeParse(bad).success).toBe(false)
  })

  it('accepts a null end date on experience', () => {
    const ongoing = structuredClone(validPortfolio)
    ongoing.experience[0]!.end = null
    expect(portfolioSchema.safeParse(ongoing).success).toBe(true)
  })

  it('rejects an unknown project size', () => {
    const bad = structuredClone(validPortfolio)
    ;(bad.projects[0] as Record<string, unknown>).size = 'enormous'
    expect(portfolioSchema.safeParse(bad).success).toBe(false)
  })
})
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run tests/schema/portfolio.test.ts`
Expected: FAIL — cannot resolve `~~/schema/portfolio`.

- [ ] **Step 4: Write the schema**

```ts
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
export type Profile = Portfolio['profile']
export type AboutConfig = Portfolio['about']
export type SkillGroup = Portfolio['skills']['groups'][number]
export type Project = Portfolio['projects'][number]
export type ExperienceEntry = Portfolio['experience'][number]
export type EducationEntry = Portfolio['education'][number]
export type ContactConfig = Portfolio['contact']
export type Social = Profile['socials'][number]
export type Highlight = AboutConfig['highlights'][number]
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/schema/portfolio.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
git add schema tests
git commit -m "feat: add zod content schema with unique slug enforcement"
```

---

### Task 3: Seed content and the build-time validation gate

**Files:**
- Create: `portfolio.json`, `scripts/validate-content.ts`
- Test: `tests/schema/real-content.test.ts`

**Interfaces:**
- Consumes: `portfolioSchema` from Task 2.
- Produces: a real `portfolio.json` that every later task renders against, and `npm run validate:content` exiting non-zero on malformed content.

- [ ] **Step 1: Write the failing test**

```ts
// tests/schema/real-content.test.ts
import { describe, expect, it } from 'vitest'
import { portfolioSchema } from '~~/schema/portfolio'
import content from '~~/portfolio.json'

describe('portfolio.json', () => {
  it('satisfies the schema', () => {
    const result = portfolioSchema.safeParse(content)
    if (!result.success) console.error(result.error.issues)
    expect(result.success).toBe(true)
  })

  it('has at least one featured project', () => {
    const parsed = portfolioSchema.parse(content)
    expect(parsed.projects.some((p) => p.featured)).toBe(true)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/schema/real-content.test.ts`
Expected: FAIL — cannot resolve `~~/portfolio.json`.

- [ ] **Step 3: Write `portfolio.json`**

Use the shape from `tests/fixtures/portfolio.fixture.ts` as the literal starting point, converted to JSON. Placeholder copy is acceptable here — the owner replaces it — but every field must be present and valid, with at least three projects (one `featured: true, size: "wide"`, two `featured: true, size: "standard"`), two experience entries (one with `"end": null`), and three skill groups. Image paths point at files in `public/`; add placeholder images so nothing 404s.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/schema/real-content.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 5: Write the validation script**

```ts
// scripts/validate-content.ts — run with tsx, never bare node
import { readFile } from 'node:fs/promises'
import { portfolioSchema } from '../schema/portfolio'

const raw = await readFile(new URL('../portfolio.json', import.meta.url), 'utf8')

let parsed: unknown
try {
  parsed = JSON.parse(raw)
} catch (error) {
  console.error('portfolio.json is not valid JSON:', (error as Error).message)
  process.exit(1)
}

const result = portfolioSchema.safeParse(parsed)

if (!result.success) {
  console.error('\nportfolio.json failed validation:\n')
  for (const issue of result.error.issues) {
    console.error(`  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
  }
  console.error('')
  process.exit(1)
}

console.log(`portfolio.json is valid — ${result.data.projects.length} projects.`)
```

This script is the one place `node:fs` is allowed: it runs at build time on the build machine, never in the Workers runtime.

- [ ] **Step 6: Verify the gate works in both directions**

Run: `npm run validate:content`
Expected: prints `portfolio.json is valid — N projects.`, exit code 0.

Then temporarily break it and confirm it fails:

```bash
cp portfolio.json portfolio.json.bak
node -e "const f='portfolio.json';const j=JSON.parse(require('fs').readFileSync(f));j.projects[1].slug=j.projects[0].slug;require('fs').writeFileSync(f,JSON.stringify(j,null,2))"
npm run validate:content; echo "exit=$?"
mv portfolio.json.bak portfolio.json
npm run validate:content
```

Expected: the first run prints `projects: project slugs must be unique` and `exit=1`; after the restore, the second run prints the valid message again.

The backup is a file copy, **not** `git checkout` — at this point in the task `portfolio.json` has never been committed, so git has no version to restore and `git checkout portfolio.json` would fail with `pathspec did not match any file(s) known to git`. Verify the restore succeeded before moving on; a half-corrupted content file would poison every later task.

- [ ] **Step 7: Confirm the dev server now boots**

Run: `npm run dev`
Expected: starts cleanly. Stop it with Ctrl-C.

- [ ] **Step 8: Commit**

```bash
git add portfolio.json scripts tests public
git commit -m "feat: add seed content and build-time validation gate"
```

---

### Task 4: usePortfolio composable

**Files:**
- Create: `app/composables/usePortfolio.ts`
- Test: `tests/composables/usePortfolio.test.ts`

**Interfaces:**
- Consumes: `portfolioSchema`, `Portfolio` (Task 2); `portfolio.json` (Task 3).
- Produces: `usePortfolio(): Portfolio` — returns the parsed, cached config. **Only `app/pages/index.vue` and `app/pages/projects/[slug].vue` may call it.**

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment nuxt
// tests/composables/usePortfolio.test.ts
import { describe, expect, it } from 'vitest'
import { usePortfolio } from '~/composables/usePortfolio'

describe('usePortfolio', () => {
  it('returns parsed content', () => {
    const portfolio = usePortfolio()
    expect(portfolio.profile.name).toBeTruthy()
    expect(portfolio.projects.length).toBeGreaterThan(0)
  })

  it('returns the same object on repeated calls', () => {
    expect(usePortfolio()).toBe(usePortfolio())
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/composables/usePortfolio.test.ts`
Expected: FAIL — cannot resolve the composable.

- [ ] **Step 3: Write the composable**

```ts
// app/composables/usePortfolio.ts
import raw from '~~/portfolio.json'
import { portfolioSchema, type Portfolio } from '~~/schema/portfolio'

let cached: Portfolio | null = null

export function usePortfolio(): Portfolio {
  if (!cached) cached = portfolioSchema.parse(raw)
  return cached
}
```

The cache is module-level, so the schema runs once per server process and once per browser session rather than on every render.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/composables/usePortfolio.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add app tests
git commit -m "feat: add usePortfolio composable"
```

---

### Task 5: Design tokens and UI primitives

**Files:**
- Create: `app/assets/css/tokens.css`, `app/assets/css/main.css`
- Create: `app/components/ui/GlassCard.vue`, `app/components/ui/BentoTile.vue`, `app/components/ui/TagChip.vue`, `app/components/ui/AvailabilityBadge.vue`
- Modify: `nuxt.config.ts` (register the two stylesheets)
- Test: `tests/components/ui.test.ts`

**Interfaces:**
- Consumes: `Profile` (Task 2) for the availability type.
- Produces:
  - `<GlassCard as="div">` — frosted panel, default slot.
  - `<BentoTile size="wide|tall|standard">` — grid-span wrapper, default slot.
  - `<TagChip label="nuxt">`.
  - `<AvailabilityBadge :availability="profile.availability">` — renders label, dot colour keyed to status.

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/components/ui.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BentoTile from '~/components/ui/BentoTile.vue'
import TagChip from '~/components/ui/TagChip.vue'
import AvailabilityBadge from '~/components/ui/AvailabilityBadge.vue'

describe('BentoTile', () => {
  it('applies the wide span class', async () => {
    const c = await mountSuspended(BentoTile, { props: { size: 'wide' } })
    expect(c.find('.tile--wide').exists()).toBe(true)
  })

  it('defaults to standard', async () => {
    const c = await mountSuspended(BentoTile, {})
    expect(c.find('.tile--standard').exists()).toBe(true)
  })
})

describe('TagChip', () => {
  it('renders its label', async () => {
    const c = await mountSuspended(TagChip, { props: { label: 'nuxt' } })
    expect(c.text()).toContain('nuxt')
  })
})

describe('AvailabilityBadge', () => {
  it('renders the label and status attribute', async () => {
    const c = await mountSuspended(AvailabilityBadge, {
      props: { availability: { status: 'open', label: 'Available for work' } },
    })
    expect(c.text()).toContain('Available for work')
    expect(c.find('[data-status="open"]').exists()).toBe(true)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/components/ui.test.ts`
Expected: FAIL — components do not exist.

- [ ] **Step 3: Write `app/assets/css/tokens.css`**

```css
:root {
  --bg: #07070f;
  --surface: rgba(255, 255, 255, 0.06);
  --surface-border: rgba(255, 255, 255, 0.12);
  --text: #f1f5f9;
  --text-muted: #94a3b8;
  --text-faint: #64748b;

  /* Overwritten at runtime from portfolio.json theme values. */
  --accent: #7c3aed;
  --accent-alt: #06b6d4;

  --radius-sm: 8px;
  --radius: 12px;
  --radius-lg: 20px;

  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --space-12: 3rem;
  --space-20: 5rem;

  --font-sans: 'Inter', system-ui, -apple-system, sans-serif;
  --font-mono: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;

  --maxw: 1120px;
}
```

- [ ] **Step 4: Write `app/assets/css/main.css`**

```css
*, *::before, *::after { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}

h1, h2, h3 { line-height: 1.1; letter-spacing: -0.02em; margin: 0; }

a { color: inherit; }

:focus-visible {
  outline: 2px solid var(--accent-alt);
  outline-offset: 3px;
  border-radius: 4px;
}

/*
 * The skip link moves with `transform`, not `top`. Animating `top` triggers
 * layout on every frame and breaks the project-wide transform/opacity rule.
 */
.skip-link {
  position: absolute;
  left: var(--space-4);
  top: var(--space-4);
  z-index: 100;
  padding: var(--space-2) var(--space-4);
  background: var(--accent);
  color: #fff;
  border-radius: var(--radius-sm);
  transform: translateY(calc(-100% - var(--space-8)));
  transition: transform 0.15s ease;
}
.skip-link:focus { transform: translateY(0); }

.container { max-width: var(--maxw); margin: 0 auto; padding: 0 var(--space-6); }

.section { padding: var(--space-20) 0; }

.section-label {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-faint);
  margin-bottom: var(--space-6);
}

/*
 * Animation from-states live ONLY under .motion-ready, which the GSAP plugin
 * adds on client init when motion is allowed. Without JS, or with reduced
 * motion, content renders visible. Never hide content outside this block.
 */
html.motion-ready [data-reveal] { opacity: 0; transform: translateY(24px); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

- [ ] **Step 5: Write `app/components/ui/GlassCard.vue`**

```vue
<script setup lang="ts">
withDefaults(defineProps<{ as?: string }>(), { as: 'div' })
</script>

<template>
  <component :is="as" class="glass">
    <slot />
  </component>
</template>

<style scoped>
.glass {
  background: var(--surface);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius-lg);
  backdrop-filter: blur(12px);
  padding: var(--space-6);
}
</style>
```

- [ ] **Step 6: Write `app/components/ui/BentoTile.vue`**

```vue
<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'

withDefaults(defineProps<{ size?: Project['size'] }>(), { size: 'standard' })
</script>

<template>
  <div class="tile" :class="`tile--${size}`">
    <slot />
  </div>
</template>

<style scoped>
.tile {
  background: var(--surface);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius-lg);
  backdrop-filter: blur(12px);
  padding: var(--space-6);
  min-height: 180px;
}
.tile--wide { grid-column: span 2; }
.tile--tall { grid-row: span 2; }
.tile--standard { grid-column: span 1; }

@media (max-width: 720px) {
  .tile--wide, .tile--tall { grid-column: span 1; grid-row: span 1; }
}
</style>
```

- [ ] **Step 7: Write `app/components/ui/TagChip.vue`**

```vue
<script setup lang="ts">
defineProps<{ label: string }>()
</script>

<template>
  <span class="chip">{{ label }}</span>
</template>

<style scoped>
.chip {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--text-muted);
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  padding: 0.15rem 0.6rem;
}
</style>
```

- [ ] **Step 8: Write `app/components/ui/AvailabilityBadge.vue`**

```vue
<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'

defineProps<{ availability: Profile['availability'] }>()
</script>

<template>
  <span class="badge" :data-status="availability.status">
    <span class="dot" aria-hidden="true" />
    {{ availability.label }}
  </span>
</template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 0.75rem;
  border-radius: 999px;
  padding: 0.25rem 0.7rem;
  border: 1px solid;
}
.dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

.badge[data-status='open'] {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.12);
  border-color: rgba(16, 185, 129, 0.3);
}
.badge[data-status='limited'] {
  color: #fcd34d;
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.3);
}
.badge[data-status='closed'] {
  color: var(--text-muted);
  background: var(--surface);
  border-color: var(--surface-border);
}
</style>
```

- [ ] **Step 9: Register the stylesheets in `nuxt.config.ts`**

Add this key to the config object, directly after `devtools` (replacing the
placeholder comment Task 1 left there):

```ts
  css: ['~/assets/css/tokens.css', '~/assets/css/main.css'],
```

This is deliberately done here rather than in Task 1: Nuxt resolves these
imports at dev/build time, so registering them before the files exist breaks
`nuxt dev`.

- [ ] **Step 10: Verify the dev server starts with the styles applied**

Run: `npm run dev`
Expected: starts with no unresolved-import error. Stop it with Ctrl-C.

- [ ] **Step 11: Run the tests to verify they pass**

Run: `npx vitest run tests/components/ui.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 12: Commit**

```bash
git add app tests
git commit -m "feat: add design tokens and ui primitives"
```

---

### Task 6: GSAP plugin and useReveal

**Files:**
- Create: `app/plugins/gsap.client.ts`, `app/composables/useReveal.ts`
- Test: `tests/composables/useReveal.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  - `useNuxtApp().$gsap` — the GSAP instance with `ScrollTrigger` registered.
  - `useNuxtApp().$reducedMotion: boolean`.
  - `useReveal(scope: Ref<HTMLElement | null>, options?: { selector?: string; stagger?: number; y?: number })` — call inside `onMounted`-capable setup; creates a `gsap.context()` scoped to `scope`, animates every `[data-reveal]` inside it, and reverts on unmount. Returns `void`. **No-ops entirely when `$reducedMotion` is true.**
  - `useMagnetic(scope: Ref<HTMLElement | null>, selector?: string)` — attaches magnetic pointer-follow to matching elements. Returns `void`. **No-ops when `$reducedMotion` is true or the device is not `pointer: fine`.**

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/composables/useReveal.test.ts
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useReveal } from '~/composables/useReveal'

const revert = vi.fn()
const from = vi.fn()

vi.mock('gsap', () => ({
  gsap: {
    registerPlugin: vi.fn(),
    context: (fn: () => void) => { fn(); return { revert } },
    from,
  },
}))

function mockNuxtApp(reducedMotion: boolean) {
  vi.stubGlobal('useNuxtApp', () => ({ $reducedMotion: reducedMotion }))
}

describe('useReveal', () => {
  beforeEach(() => { from.mockClear(); revert.mockClear() })

  it('does nothing when reduced motion is preferred', () => {
    mockNuxtApp(true)
    const el = document.createElement('div')
    useReveal(ref(el))
    expect(from).not.toHaveBeenCalled()
  })

  it('animates reveal targets when motion is allowed', () => {
    mockNuxtApp(false)
    const el = document.createElement('div')
    el.innerHTML = '<p data-reveal></p>'
    useReveal(ref(el))
    expect(from).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/composables/useReveal.test.ts`
Expected: FAIL — cannot resolve the composable.

- [ ] **Step 3: Write the GSAP plugin**

```ts
// app/plugins/gsap.client.ts
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

export default defineNuxtPlugin(() => {
  gsap.registerPlugin(ScrollTrigger)

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // Only now do the from-state CSS rules apply. If this plugin never runs,
  // content stays visible.
  if (!reducedMotion) document.documentElement.classList.add('motion-ready')

  // Trigger positions computed before fonts and images settle are wrong.
  if (import.meta.client) {
    window.addEventListener('load', () => ScrollTrigger.refresh())
    if ('fonts' in document) {
      document.fonts.ready.then(() => ScrollTrigger.refresh())
    }
  }

  return { provide: { gsap, reducedMotion } }
})
```

- [ ] **Step 4: Write `useReveal`**

```ts
// app/composables/useReveal.ts
import { gsap } from 'gsap'
import { onMounted, onUnmounted, type Ref } from 'vue'

interface RevealOptions {
  selector?: string
  stagger?: number
  y?: number
}

export function useReveal(scope: Ref<HTMLElement | null>, options: RevealOptions = {}) {
  const { selector = '[data-reveal]', stagger = 0.08, y = 24 } = options
  const { $reducedMotion } = useNuxtApp() as unknown as { $reducedMotion: boolean }

  if ($reducedMotion) return

  let ctx: { revert: () => void } | undefined

  const start = () => {
    const root = scope.value
    if (!root) return
    ctx = gsap.context(() => {
      const targets = root.querySelectorAll(selector)
      if (!targets.length) return
      gsap.from(targets, {
        opacity: 0,
        y,
        duration: 0.7,
        ease: 'power3.out',
        stagger,
        scrollTrigger: { trigger: root, start: 'top 80%', once: true },
      })
    }, root)
  }

  if (typeof onMounted === 'function') onMounted(start)
  else start()

  onUnmounted(() => ctx?.revert())
}
```

`gsap.context(...).revert()` on unmount is what stops ScrollTriggers leaking across client-side navigation between the home page and a case study.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/composables/useReveal.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 6: Write the failing magnetic-hover tests**

```ts
// @vitest-environment nuxt
// tests/composables/useMagnetic.test.ts
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useMagnetic } from '~/composables/useMagnetic'

function setup(reducedMotion: boolean, finePointer: boolean) {
  vi.stubGlobal('useNuxtApp', () => ({ $reducedMotion: reducedMotion }))
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: fine') ? finePointer : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const root = document.createElement('div')
  root.innerHTML = '<button data-magnetic>Go</button>'
  return root
}

describe('useMagnetic', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('binds a pointer listener on a fine-pointer device', () => {
    const root = setup(false, true)
    const spy = vi.spyOn(root.querySelector('button')!, 'addEventListener')
    useMagnetic(ref(root))
    expect(spy).toHaveBeenCalledWith('pointermove', expect.any(Function))
  })

  it('binds nothing when reduced motion is preferred', () => {
    const root = setup(true, true)
    const spy = vi.spyOn(root.querySelector('button')!, 'addEventListener')
    useMagnetic(ref(root))
    expect(spy).not.toHaveBeenCalled()
  })

  it('binds nothing on a coarse-pointer device', () => {
    const root = setup(false, false)
    const spy = vi.spyOn(root.querySelector('button')!, 'addEventListener')
    useMagnetic(ref(root))
    expect(spy).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 7: Run them to verify they fail**

Run: `npx vitest run tests/composables/useMagnetic.test.ts`
Expected: FAIL — cannot resolve `~/composables/useMagnetic`.

- [ ] **Step 8: Write `useMagnetic`**

```ts
// app/composables/useMagnetic.ts
import { gsap } from 'gsap'
import { onMounted, onUnmounted, type Ref } from 'vue'

const STRENGTH = 0.35
const MAX_OFFSET = 14

export function useMagnetic(scope: Ref<HTMLElement | null>, selector = '[data-magnetic]') {
  const { $reducedMotion } = useNuxtApp() as unknown as { $reducedMotion: boolean }

  // Touch devices have no hover state, so the effect only misfires there.
  const finePointer =
    typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches

  if ($reducedMotion || !finePointer) return

  const cleanups: (() => void)[] = []

  const start = () => {
    const root = scope.value
    if (!root) return

    for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
      const onMove = (event: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        const dx = event.clientX - (rect.left + rect.width / 2)
        const dy = event.clientY - (rect.top + rect.height / 2)
        gsap.to(el, {
          x: gsap.utils.clamp(-MAX_OFFSET, MAX_OFFSET, dx * STRENGTH),
          y: gsap.utils.clamp(-MAX_OFFSET, MAX_OFFSET, dy * STRENGTH),
          duration: 0.4,
          ease: 'power3.out',
        })
      }

      const onLeave = () => {
        gsap.to(el, { x: 0, y: 0, duration: 0.5, ease: 'elastic.out(1, 0.4)' })
      }

      el.addEventListener('pointermove', onMove)
      el.addEventListener('pointerleave', onLeave)
      cleanups.push(() => {
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerleave', onLeave)
        gsap.set(el, { x: 0, y: 0 })
      })
    }
  }

  if (typeof onMounted === 'function') onMounted(start)
  else start()

  onUnmounted(() => {
    for (const cleanup of cleanups) cleanup()
  })
}
```

- [ ] **Step 9: Run them to verify they pass**

Run: `npx vitest run tests/composables/useMagnetic.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 10: Commit**

```bash
git add app tests
git commit -m "feat: add gsap plugin, useReveal and useMagnetic with reduced-motion paths"
```

---

### Task 7: Aurora backdrop

**Files:**
- Create: `app/components/layout/AuroraBackdrop.vue`
- Test: `tests/components/aurora.test.ts`

**Interfaces:**
- Consumes: `$gsap`, `$reducedMotion` (Task 6); `Portfolio['theme']` (Task 2).
- Produces: `<AuroraBackdrop :theme="portfolio.theme" />` — a fixed, `aria-hidden` layer behind all content that also writes `--accent` and `--accent-alt` onto the document root.

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment nuxt
// tests/components/aurora.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AuroraBackdrop from '~/components/layout/AuroraBackdrop.vue'

const theme = { accent: '#7c3aed', accentAlt: '#06b6d4' }

describe('AuroraBackdrop', () => {
  it('is hidden from assistive technology', async () => {
    const c = await mountSuspended(AuroraBackdrop, { props: { theme } })
    expect(c.find('[aria-hidden="true"]').exists()).toBe(true)
  })

  it('renders two blobs', async () => {
    const c = await mountSuspended(AuroraBackdrop, { props: { theme } })
    expect(c.findAll('.blob')).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/components/aurora.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```vue
<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'
import { onMounted, onUnmounted, ref } from 'vue'

const props = defineProps<{ theme: Portfolio['theme'] }>()

const root = ref<HTMLElement | null>(null)
let ctx: { revert: () => void } | undefined

onMounted(() => {
  const el = document.documentElement
  el.style.setProperty('--accent', props.theme.accent)
  el.style.setProperty('--accent-alt', props.theme.accentAlt)

  const { $gsap } = useNuxtApp() as unknown as { $gsap: typeof import('gsap').gsap }
  // Two different guards, two different jobs:
  // - `!$gsap`: the .client plugin does not run in the test environment, so
  //   without this the call throws on mount. It also fails safe in production.
  // - `useReducedMotion()`: the single seam for reading the motion preference
  //   (Task 6). Read it through the composable, never off `$reducedMotion`
  //   directly — one readable path, and it is the only one tests can mock.
  if (!$gsap || useReducedMotion() || !root.value) return

  ctx = $gsap.context(() => {
    // Transform-only. Animating `filter` here would destroy frame rate.
    $gsap.to('.blob--one', {
      xPercent: 12, yPercent: 18, duration: 18,
      repeat: -1, yoyo: true, ease: 'sine.inOut',
    })
    $gsap.to('.blob--two', {
      xPercent: -14, yPercent: -10, duration: 22,
      repeat: -1, yoyo: true, ease: 'sine.inOut',
    })
    $gsap.to('.aurora', {
      yPercent: -18,
      ease: 'none',
      scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 0.6 },
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <div ref="root" class="aurora" aria-hidden="true">
    <div class="blob blob--one" />
    <div class="blob blob--two" />
  </div>
</template>

<style scoped>
.aurora {
  position: fixed;
  inset: -10% -10% -10% -10%;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
}

.blob {
  position: absolute;
  width: 46vw;
  height: 46vw;
  min-width: 320px;
  min-height: 320px;
  border-radius: 50%;
  filter: blur(90px);
  will-change: transform;
}

.blob--one {
  top: -12%;
  right: -8%;
  background: radial-gradient(circle, var(--accent) 0%, transparent 70%);
  opacity: 0.55;
}

.blob--two {
  bottom: -18%;
  left: -12%;
  background: radial-gradient(circle, var(--accent-alt) 0%, transparent 70%);
  opacity: 0.4;
}

@media (max-width: 720px) {
  /* Large blurred surfaces are the most expensive thing on this page. */
  .blob { filter: blur(60px); opacity: 0.35; }
}
</style>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/components/aurora.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add app tests
git commit -m "feat: add aurora backdrop with transform-only drift"
```

---

### Task 8: Header, scroll spy, and skip link

**Files:**
- Create: `app/components/layout/TheHeader.vue`, `app/composables/useScrollSpy.ts`
- Test: `tests/components/header.test.ts`

**Interfaces:**
- Consumes: `Profile` (Task 2).
- Produces:
  - `useScrollSpy(ids: string[]): Ref<string>` — the id of the section currently in view.
  - `<TheHeader :profile="profile" :sections="[{ id: 'work', label: 'Work' }]" />`.

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/components/header.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import TheHeader from '~/components/layout/TheHeader.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const sections = [
  { id: 'work', label: 'Work' },
  { id: 'contact', label: 'Contact' },
]

describe('TheHeader', () => {
  it('renders a link per section', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    expect(c.findAll('nav a')).toHaveLength(2)
    expect(c.find('nav a').attributes('href')).toBe('#work')
  })

  it('renders the initials as the home link', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    expect(c.text()).toContain('AA')
  })

  it('exposes a skip link as the first focusable element', async () => {
    const c = await mountSuspended(TheHeader, {
      props: { profile: validPortfolio.profile, sections },
    })
    expect(c.find('.skip-link').attributes('href')).toBe('#main')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/components/header.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write `useScrollSpy`**

```ts
// app/composables/useScrollSpy.ts
import { onMounted, onUnmounted, ref } from 'vue'

export function useScrollSpy(ids: string[]) {
  const active = ref(ids[0] ?? '')
  let observer: IntersectionObserver | undefined

  onMounted(() => {
    if (typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) active.value = entry.target.id
        }
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 },
    )
    for (const id of ids) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }
  })

  onUnmounted(() => observer?.disconnect())

  return active
}
```

- [ ] **Step 4: Write the header**

```vue
<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = defineProps<{
  profile: Profile
  sections: { id: string; label: string }[]
}>()

const active = useScrollSpy(props.sections.map((s) => s.id))
const scrolled = ref(false)

const onScroll = () => { scrolled.value = window.scrollY > 120 }
onMounted(() => { onScroll(); window.addEventListener('scroll', onScroll, { passive: true }) })
onUnmounted(() => window.removeEventListener('scroll', onScroll))

const initials = computed(() => props.profile.initials)
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="header" :class="{ 'header--solid': scrolled }">
    <div class="bar">
      <a href="#top" class="mark">{{ initials }}</a>
      <nav aria-label="Sections">
        <a
          v-for="section in sections"
          :key="section.id"
          :href="`#${section.id}`"
          :class="{ 'is-active': active === section.id }"
          :aria-current="active === section.id ? 'true' : undefined"
        >{{ section.label }}</a>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 50;
  padding: var(--space-4) var(--space-6);
}

.bar {
  max-width: var(--maxw);
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border-radius: 999px;
  border: 1px solid transparent;
  transition: background-color 0.3s ease, border-color 0.3s ease;
}

.header--solid .bar {
  background: var(--surface);
  border-color: var(--surface-border);
  backdrop-filter: blur(12px);
}

.mark { font-weight: 700; text-decoration: none; letter-spacing: -0.02em; }

nav { display: flex; gap: var(--space-4); }

nav a {
  font-size: 0.85rem;
  color: var(--text-muted);
  text-decoration: none;
  transition: color 0.2s ease;
}
nav a:hover, nav a.is-active { color: var(--text); }

@media (max-width: 560px) {
  nav { gap: var(--space-3); }
  nav a { font-size: 0.75rem; }
}
</style>
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/components/header.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 6: Commit**

```bash
git add app tests
git commit -m "feat: add sticky header with scroll spy and skip link"
```

---

### Task 9: Hero section

**Files:**
- Create: `app/components/sections/HeroSection.vue`
- Test: `tests/components/hero.test.ts`

**Interfaces:**
- Consumes: `Profile` (Task 2), `AvailabilityBadge` (Task 5), `$gsap` / `$reducedMotion` / `useMagnetic` (Task 6).
- Produces: `<HeroSection :profile="profile" />`.

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/components/hero.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import HeroSection from '~/components/sections/HeroSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('HeroSection', () => {
  it('renders the role as the h1 and the name alongside it', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    // The role is split across two <span class="line"> elements, so the raw
    // textContent carries the template's newline and indentation between the
    // words. Collapse whitespace before asserting — otherwise this compares
    // against "Full-stack\n          developer" and fails for a formatting
    // reason that has nothing to do with the behaviour under test.
    const heading = c.find('h1').text().replace(/\s+/g, ' ')
    expect(heading).toContain('Full-stack developer')
    expect(c.text()).toContain('Anthony Abril')
  })

  it('links to the resume', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    const resume = c.findAll('a').find((a) => a.attributes('href') === '/resume.pdf')
    expect(resume).toBeTruthy()
  })

  it('renders one link per social', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    expect(c.findAll('.socials a')).toHaveLength(1)
  })

  /*
   * This is the project's only regression guard on cross-directory component
   * auto-import. A Vue component that fails to resolve renders NOTHING rather
   * than throwing, so without this assertion a regression to nuxt.config's
   * `components: [{ pathPrefix: false }]` would silently drop the badge while
   * every other test stayed green — and that config backs 42 bare-name
   * references across seven tasks. Asserting on markup owned by
   * AvailabilityBadge (not by the hero) is what makes it a resolution check.
   */
  it('renders the availability badge from the ui directory', async () => {
    const c = await mountSuspended(HeroSection, { props: { profile: validPortfolio.profile } })
    expect(c.find('[data-status="open"]').exists()).toBe(true)
    expect(c.text()).toContain('Available for work')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/components/hero.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```vue
<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'
import { onMounted, onUnmounted, ref } from 'vue'

defineProps<{ profile: Profile }>()

const root = ref<HTMLElement | null>(null)
let ctx: { revert: () => void } | undefined

// Magnetic pull on the hero buttons; no-ops on touch and under reduced motion.
useMagnetic(root)

onMounted(() => {
  const { $gsap } = useNuxtApp() as unknown as { $gsap: typeof import('gsap').gsap }
  // Two different guards, two different jobs:
  // - `!$gsap`: the .client plugin does not run in the test environment, so
  //   without this the call throws on mount. It also fails safe in production.
  // - `useReducedMotion()`: the single seam for reading the motion preference
  //   (Task 6). Read it through the composable, never off `$reducedMotion`
  //   directly — one readable path, and it is the only one tests can mock.
  if (!$gsap || useReducedMotion() || !root.value) return

  ctx = $gsap.context(() => {
    $gsap.from('[data-hero-line]', {
      opacity: 0, yPercent: 110, duration: 0.9, ease: 'power4.out', stagger: 0.09,
    })
    $gsap.from('[data-hero-fade]', {
      opacity: 0, y: 18, duration: 0.7, ease: 'power3.out', stagger: 0.08, delay: 0.35,
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <section id="top" ref="root" class="hero">
    <div class="container">
      <AvailabilityBadge data-hero-fade :availability="profile.availability" />

      <h1 class="display">
        <span class="line"><span data-hero-line>{{ profile.role.split(' ')[0] }}</span></span>
        <span class="line">
          <span data-hero-line>{{ profile.role.split(' ').slice(1).join(' ') }}</span>
        </span>
      </h1>

      <p data-hero-fade class="who">{{ profile.name }} — {{ profile.location }}</p>
      <p data-hero-fade class="tagline">{{ profile.tagline }}</p>

      <div data-hero-fade class="actions">
        <a href="#work" class="btn btn--primary" data-magnetic>View work</a>
        <a :href="profile.resumeUrl" class="btn" data-magnetic download>Résumé</a>
      </div>

      <div data-hero-fade class="socials">
        <a
          v-for="social in profile.socials"
          :key="social.url"
          :href="social.url"
          target="_blank"
          rel="noopener noreferrer"
        >{{ social.label }}</a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero { padding: var(--space-20) 0 var(--space-12); }

.display {
  font-size: clamp(2.75rem, 11vw, 6.5rem);
  font-weight: 800;
  letter-spacing: -0.045em;
  line-height: 0.95;
  margin: var(--space-4) 0 var(--space-6);
  background: linear-gradient(100deg, #fff 10%, var(--accent) 55%, var(--accent-alt));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

/* Clips the line as it rises, so the reveal reads as a wipe. */
.line { display: block; overflow: hidden; }
.line > span { display: block; }

.who { font-family: var(--font-mono); font-size: 0.85rem; color: var(--text-muted); margin: 0; }
.tagline { font-size: clamp(1rem, 2.4vw, 1.25rem); color: var(--text-muted); max-width: 42ch; }

.actions { display: flex; gap: var(--space-3); flex-wrap: wrap; margin-top: var(--space-8); }

.btn {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 0.7rem 1.4rem;
  font-size: 0.9rem;
  text-decoration: none;
  border: 1px solid var(--surface-border);
  transition: background-color 0.2s ease, border-color 0.2s ease;
}
/*
 * No hover `transform` here: useMagnetic writes an inline transform on these
 * elements, and a CSS rule fighting it produces visible jitter.
 */
.btn:hover { background: var(--surface); }
.btn--primary { background: var(--accent); border-color: transparent; color: #fff; }
.btn--primary:hover { background: var(--accent); }

.socials { display: flex; gap: var(--space-4); margin-top: var(--space-8); }
.socials a { font-size: 0.85rem; color: var(--text-muted); }
.socials a:hover { color: var(--text); }
</style>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/components/hero.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add app tests
git commit -m "feat: add hero section with line reveal"
```

---

### Task 10: Markdown rendering and the about section

**Files:**
- Create: `app/utils/markdown.ts`, `app/components/ui/MarkdownBody.vue`, `app/components/sections/AboutBento.vue`
- Test: `tests/utils/markdown.test.ts`, `tests/components/about.test.ts`

**Interfaces:**
- Consumes: `AboutConfig` (Task 2), `BentoTile`/`GlassCard` (Task 5), `useReveal` (Task 6).
- Produces:
  - `renderMarkdown(source: string): string` — Markdown to HTML with **all raw HTML dropped**.
  - `<MarkdownBody :source="markdownString" />`.
  - `<AboutBento :about="portfolio.about" />`.

**Why raw HTML is dropped rather than sanitized:** every HTML sanitizer (`dompurify`, `isomorphic-dompurify`) depends on jsdom, a Node library that breaks the Cloudflare Workers build. The Markdown here is author-controlled content from the owner's own JSON, so the threat model does not require a full sanitizer.

**What this mechanism actually guarantees — state it accurately, do not overclaim.** Dropping HTML tokens is *not* equivalent to a sanitizer. It removes raw tags, but a `javascript:` or `data:` URL written in ordinary Markdown link syntax (`[x](javascript:alert(1))`) is not raw HTML and passes straight through; `marked` removed its own URL-scheme sanitization in v5. So the renderer must **also** filter URL schemes on links and images:

- Permit `http:`, `https:`, `mailto:`, fragment (`#…`), and relative paths (`/…`, `./…`, `../…`).
- Reject everything else — render a rejected link's label as plain text and drop a rejected image entirely.
- Normalise before testing: trim, and strip control characters, so `java\nscript:` cannot smuggle a scheme past the check.

**The renderer API must be verified against the installed `marked` version before writing this.** Do not copy a renderer signature from this plan — an earlier version of this task specified a `tokenizer.inlineText` override that turned out to be dead code against `marked@18`. The behaviour and the tests below are the contract; the API shape is for the implementer to confirm.

- [ ] **Step 1: Write the failing markdown tests**

```ts
// tests/utils/markdown.test.ts
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '~/utils/markdown'

describe('renderMarkdown', () => {
  it('renders headings and paragraphs', () => {
    const html = renderMarkdown('## Problem\n\nIt was slow.')
    expect(html).toContain('<h2>Problem</h2>')
    expect(html).toContain('<p>It was slow.</p>')
  })

  it('renders lists', () => {
    expect(renderMarkdown('- one\n- two')).toContain('<li>one</li>')
  })

  it('drops raw html blocks entirely rather than escaping them', () => {
    const html = renderMarkdown('<script>alert(1)</script>')
    expect(html).not.toContain('<script>')
    // An escaping-only renderer would leave "&lt;script&gt;" behind, which is
    // safe but not what this mechanism claims to do. Assert it is gone.
    expect(html).not.toContain('script')
  })

  it('rejects javascript: urls in markdown link syntax', () => {
    const html = renderMarkdown('[click me](javascript:alert(1))')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('click me')
  })

  it('rejects javascript: urls in markdown image syntax', () => {
    expect(renderMarkdown('![alt](javascript:alert(1))')).not.toContain('javascript:')
  })

  it('rejects data: urls', () => {
    expect(renderMarkdown('[x](data:text/html,<script>alert(1)</script>)')).not.toContain('data:')
  })

  it('keeps ordinary links working', () => {
    const html = renderMarkdown('[site](https://example.com) and [anchor](#work)')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('href="#work"')
  })

  it('escapes inline html', () => {
    expect(renderMarkdown('text <img src=x onerror=alert(1)>')).not.toContain('onerror=')
  })

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('')).toBe('')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/utils/markdown.test.ts`
Expected: FAIL — cannot resolve `~/utils/markdown`.

- [ ] **Step 3: Write the markdown utility**

```ts
// app/utils/markdown.ts
import { Marked } from 'marked'

const marked = new Marked({ gfm: true, breaks: false })

// Raw HTML is discarded, not sanitized — see the plan note for Task 10.
marked.use({
  renderer: {
    html: () => '',
  },
  tokenizer: {
    inlineText(src: string) {
      // Strip any inline HTML tag before it is tokenized.
      const cleaned = src.replace(/<\/?[a-zA-Z][^>]*>/g, '')
      if (cleaned !== src) {
        return { type: 'text', raw: src, text: cleaned }
      }
      return false as unknown as undefined
    },
  },
})

export function renderMarkdown(source: string): string {
  if (!source) return ''
  return marked.parse(source, { async: false }) as string
}
```

- [ ] **Step 4: Run the markdown tests to verify they pass**

Run: `npx vitest run tests/utils/markdown.test.ts`
Expected: PASS, 5 tests. If the inline-HTML case still leaks a tag, adjust the `inlineText` tokenizer regex until it passes — do not weaken the test.

- [ ] **Step 5: Write `MarkdownBody.vue`**

```vue
<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from '~/utils/markdown'

const props = defineProps<{ source: string }>()
const html = computed(() => renderMarkdown(props.source))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- input is author-controlled and HTML is stripped -->
  <div class="prose" v-html="html" />
</template>

<style scoped>
.prose { color: var(--text-muted); }
.prose :deep(h2) { color: var(--text); font-size: 1.35rem; margin: var(--space-8) 0 var(--space-3); }
.prose :deep(h3) { color: var(--text); font-size: 1.1rem; margin: var(--space-6) 0 var(--space-2); }
.prose :deep(p) { margin: 0 0 var(--space-4); }
.prose :deep(ul) { padding-left: 1.2rem; margin: 0 0 var(--space-4); }
.prose :deep(li) { margin-bottom: var(--space-2); }
.prose :deep(a) { color: var(--accent-alt); }
.prose :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.85em;
  background: var(--surface);
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
}

/*
 * GFM is enabled, so case-study prose can legitimately produce ordered lists,
 * blockquotes, fenced code, tables, images and rules. Styling only the inline
 * element set leaves fenced code inheriting the inline-code pill (broken for
 * multi-line), tables overflowing the card, and images unconstrained.
 */
.prose :deep(ol) { padding-left: 1.2rem; margin: 0 0 var(--space-4); }

.prose :deep(blockquote) {
  margin: 0 0 var(--space-4);
  padding-left: var(--space-4);
  border-left: 2px solid var(--accent);
  color: var(--text-muted);
}

.prose :deep(pre) {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius);
  padding: var(--space-4);
  overflow-x: auto;
  margin: 0 0 var(--space-4);
}
/* Undo the inline pill for fenced blocks. */
.prose :deep(pre code) {
  background: none;
  padding: 0;
  border-radius: 0;
  font-size: 0.85rem;
  line-height: 1.6;
}

.prose :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0 0 var(--space-4);
  font-size: 0.9rem;
  display: block;
  overflow-x: auto;
}
.prose :deep(th),
.prose :deep(td) {
  border: 1px solid var(--surface-border);
  padding: var(--space-2) var(--space-3);
  text-align: left;
}
.prose :deep(th) { color: var(--text); font-weight: 600; }

.prose :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius);
  margin: 0 0 var(--space-4);
}

.prose :deep(hr) {
  border: 0;
  border-top: 1px solid var(--surface-border);
  margin: var(--space-8) 0;
}

.prose :deep(strong) { color: var(--text); }
</style>
```

- [ ] **Step 6: Write the failing about test**

```ts
// @vitest-environment nuxt
// tests/components/about.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AboutBento from '~/components/sections/AboutBento.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

describe('AboutBento', () => {
  it('renders the heading and body', async () => {
    const c = await mountSuspended(AboutBento, { props: { about: validPortfolio.about } })
    expect(c.text()).toContain('About')
    expect(c.text()).toContain('I build web products.')
  })

  it('renders a tile per highlight', async () => {
    const c = await mountSuspended(AboutBento, { props: { about: validPortfolio.about } })
    expect(c.findAll('.highlight')).toHaveLength(1)
    expect(c.text()).toContain('6')
    expect(c.text()).toContain('shipping')
  })

  it('survives an empty highlights array', async () => {
    const about = { ...validPortfolio.about, highlights: [] }
    const c = await mountSuspended(AboutBento, { props: { about } })
    expect(c.findAll('.highlight')).toHaveLength(0)
  })
})
```

- [ ] **Step 7: Run it to verify it fails**

Run: `npx vitest run tests/components/about.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 8: Write `AboutBento.vue`**

```vue
<script setup lang="ts">
import type { AboutConfig } from '~~/schema/portfolio'
import { ref } from 'vue'

defineProps<{ about: AboutConfig }>()

const root = ref<HTMLElement | null>(null)
useReveal(root)
</script>

<template>
  <section id="about" ref="root" class="section">
    <div class="container">
      <p class="section-label">{{ about.heading }}</p>
      <div class="grid">
        <GlassCard data-reveal class="bio">
          <MarkdownBody :source="about.body" />
        </GlassCard>
        <div class="stats">
          <GlassCard
            v-for="highlight in about.highlights"
            :key="highlight.label"
            data-reveal
            class="highlight"
          >
            <span class="value">
              {{ highlight.value }}<span v-if="highlight.unit" class="unit">{{ highlight.unit }}</span>
            </span>
            <span class="label">{{ highlight.label }}</span>
          </GlassCard>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.grid { display: grid; grid-template-columns: 1.7fr 1fr; gap: var(--space-4); align-items: start; }
.stats { display: grid; gap: var(--space-4); }

.highlight { display: flex; flex-direction: column; gap: var(--space-1); }
.value { font-size: 2rem; font-weight: 800; letter-spacing: -0.03em; }
.unit { font-size: 0.9rem; margin-left: 0.15rem; color: var(--text-muted); }
.label { font-size: 0.8rem; color: var(--text-muted); }

@media (max-width: 720px) {
  .grid { grid-template-columns: 1fr; }
}
</style>
```

- [ ] **Step 9: Run the about tests to verify they pass**

Run: `npx vitest run tests/components/about.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 10: Commit**

```bash
git add app tests
git commit -m "feat: add markdown rendering and about section"
```

---

### Task 11: Projects bento grid

**Files:**
- Create: `app/components/sections/ProjectsGrid.vue`, `app/components/ui/ProjectTile.vue`
- Test: `tests/components/projects.test.ts`

**Interfaces:**
- Consumes: `Project` (Task 2), `BentoTile`/`TagChip` (Task 5), `useReveal` (Task 6).
- Produces:
  - `<ProjectTile :project="project" />` — cover, title, summary, tags, links.
  - `<ProjectsGrid :projects="portfolio.projects" />` — renders **only** `featured` projects as bento tiles sized by `size`, plus an "All work" tile when non-featured projects exist.

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/components/projects.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ProjectsGrid from '~/components/sections/ProjectsGrid.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const featured = validPortfolio.projects[0]!
const hidden = { ...featured, slug: 'hidden-one', title: 'Hidden One', featured: false }

describe('ProjectsGrid', () => {
  it('renders only featured projects as tiles', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured, hidden] } })
    expect(c.findAll('.tile a.project')).toHaveLength(1)
    expect(c.text()).not.toContain('Hidden One')
  })

  it('applies the size class from the project', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured] } })
    expect(c.find('.tile--wide').exists()).toBe(true)
  })

  /*
   * The test above passes against a hardcoded `size="wide"`, because the
   * fixture's only project happens to be wide. This one proves the size is
   * genuinely per-project — which is the whole point of the bento layout.
   * Without it, a regression collapsing every tile to one size would recreate
   * the uniform grid the design deliberately rejected, with the suite green.
   */
  it('applies each project its own size rather than a fixed one', async () => {
    const projects = [
      { ...featured, slug: 'a-wide', size: 'wide' as const },
      { ...featured, slug: 'b-standard', size: 'standard' as const },
      { ...featured, slug: 'c-tall', size: 'tall' as const },
    ]
    const c = await mountSuspended(ProjectsGrid, { props: { projects } })
    expect(c.findAll('.tile--wide')).toHaveLength(1)
    expect(c.findAll('.tile--standard')).toHaveLength(1)
    expect(c.findAll('.tile--tall')).toHaveLength(1)
  })

  it('ignores size on non-featured projects and shows an all-work tile', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured, hidden] } })
    expect(c.find('.all-work').exists()).toBe(true)
  })

  it('omits the all-work tile when every project is featured', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured] } })
    expect(c.find('.all-work').exists()).toBe(false)
  })

  it('links each tile to its case study', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [featured] } })
    expect(c.find('a.project').attributes('href')).toBe('/projects/ledger-api')
  })

  it('renders without crashing on an empty list', async () => {
    const c = await mountSuspended(ProjectsGrid, { props: { projects: [] } })
    expect(c.findAll('a.project')).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/components/projects.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write `ProjectTile.vue`**

```vue
<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'

defineProps<{ project: Project }>()
</script>

<template>
  <NuxtLink class="project" :href="`/projects/${project.slug}`">
    <img class="cover" :src="project.cover.src" :alt="project.cover.alt" loading="lazy" />
    <div class="meta">
      <h3 class="title">{{ project.title }}</h3>
      <p class="summary">{{ project.summary }}</p>
      <div class="tags">
        <TagChip v-for="tag in project.tags" :key="tag" :label="tag" />
      </div>
    </div>
  </NuxtLink>
</template>

<style scoped>
.project {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  text-decoration: none;
  transition: transform 0.25s ease;
}
.project:hover { transform: translateY(-4px); }

.cover {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: var(--radius);
  background: linear-gradient(120deg, var(--accent), var(--accent-alt));
}

.title { font-size: 1.05rem; font-weight: 600; }
.summary { font-size: 0.85rem; color: var(--text-muted); margin: 0; }
.tags { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; }
</style>
```

- [ ] **Step 4: Write `ProjectsGrid.vue`**

```vue
<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'
import { computed, ref } from 'vue'

const props = defineProps<{ projects: Project[] }>()

const featured = computed(() => props.projects.filter((p) => p.featured))
const hasMore = computed(() => props.projects.some((p) => !p.featured))

const root = ref<HTMLElement | null>(null)
useReveal(root)
</script>

<template>
  <section id="work" ref="root" class="section">
    <div class="container">
      <p class="section-label">Selected work</p>
      <div class="bento">
        <BentoTile
          v-for="project in featured"
          :key="project.slug"
          :size="project.size"
          data-reveal
        >
          <ProjectTile :project="project" />
        </BentoTile>

        <BentoTile v-if="hasMore" size="standard" data-reveal>
          <NuxtLink class="all-work" to="/projects">All work →</NuxtLink>
        </BentoTile>
      </div>
    </div>
  </section>
</template>

<style scoped>
.bento {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: minmax(180px, auto);
  gap: var(--space-4);
}

.all-work {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  text-decoration: none;
  color: var(--text-muted);
  font-size: 0.9rem;
}
.all-work:hover { color: var(--text); }

@media (max-width: 1000px) { .bento { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 720px) { .bento { grid-template-columns: 1fr; } }
</style>
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/components/projects.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
git add app tests
git commit -m "feat: add projects bento grid"
```

---

### Task 12: Skills section

**Files:**
- Create: `app/components/sections/SkillsSection.vue`
- Test: `tests/components/skills.test.ts`

**Interfaces:**
- Consumes: `SkillGroup` (Task 2), `GlassCard`/`TagChip` (Task 5), `useReveal` (Task 6).
- Produces: `<SkillsSection :groups="portfolio.skills.groups" />`.

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/components/skills.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SkillsSection from '~/components/sections/SkillsSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const groups = validPortfolio.skills.groups

describe('SkillsSection', () => {
  it('renders a card per group', async () => {
    const c = await mountSuspended(SkillsSection, { props: { groups } })
    expect(c.findAll('.group')).toHaveLength(1)
    expect(c.text()).toContain('Frontend')
  })

  it('renders each skill with its level as a data attribute', async () => {
    const c = await mountSuspended(SkillsSection, { props: { groups } })
    expect(c.text()).toContain('Vue')
    expect(c.find('[data-level="core"]').exists()).toBe(true)
  })

  it('renders without crashing on an empty group list', async () => {
    const c = await mountSuspended(SkillsSection, { props: { groups: [] } })
    expect(c.findAll('.group')).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/components/skills.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```vue
<script setup lang="ts">
import type { SkillGroup } from '~~/schema/portfolio'
import { ref } from 'vue'

defineProps<{ groups: SkillGroup[] }>()

const root = ref<HTMLElement | null>(null)
useReveal(root)
</script>

<template>
  <section id="stack" ref="root" class="section">
    <div class="container">
      <p class="section-label">Stack</p>
      <div class="groups">
        <GlassCard v-for="group in groups" :key="group.name" data-reveal class="group">
          <h3 class="name">{{ group.name }}</h3>
          <ul class="items">
            <li v-for="item in group.items" :key="item.name" :data-level="item.level">
              <span class="dot" aria-hidden="true" />
              <span>{{ item.name }}</span>
            </li>
          </ul>
        </GlassCard>
      </div>
    </div>
  </section>
</template>

<style scoped>
.groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--space-4); }
.name { font-size: 0.95rem; margin-bottom: var(--space-4); }
.items { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.items li { display: flex; align-items: center; gap: var(--space-2); font-size: 0.85rem; color: var(--text-muted); }

.dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
[data-level='core'] .dot { background: var(--accent); }
[data-level='working'] .dot { background: var(--accent-alt); opacity: 0.8; }
[data-level='familiar'] .dot { background: var(--text-faint); }
</style>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/components/skills.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add app tests
git commit -m "feat: add skills section"
```

---

### Task 13: Experience and education timeline

**Files:**
- Create: `app/components/sections/TimelineSection.vue`, `app/utils/format-period.ts`
- Test: `tests/utils/format-period.test.ts`, `tests/components/timeline.test.ts`

**Interfaces:**
- Consumes: `ExperienceEntry`, `EducationEntry` (Task 2), `useReveal` (Task 6).
- Produces:
  - `formatPeriod(start: string, end: string | null): string` — e.g. `"2022 — Present"`.
  - `<TimelineSection :experience="portfolio.experience" :education="portfolio.education" />`.

- [ ] **Step 1: Write the failing period tests**

```ts
// tests/utils/format-period.test.ts
import { describe, expect, it } from 'vitest'
import { formatPeriod } from '~/utils/format-period'

describe('formatPeriod', () => {
  it('renders Present for a null end', () => {
    expect(formatPeriod('2022-01', null)).toBe('2022 — Present')
  })

  it('renders a closed range', () => {
    expect(formatPeriod('2019-06', '2021-12')).toBe('2019 — 2021')
  })

  it('collapses a same-year range to one year', () => {
    expect(formatPeriod('2020-01', '2020-09')).toBe('2020')
  })

  it('accepts bare years', () => {
    expect(formatPeriod('2014', '2018')).toBe('2014 — 2018')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/utils/format-period.test.ts`
Expected: FAIL — cannot resolve `~/utils/format-period`.

- [ ] **Step 3: Write the utility**

```ts
// app/utils/format-period.ts
const year = (value: string) => value.slice(0, 4)

export function formatPeriod(start: string, end: string | null): string {
  const from = year(start)
  if (end === null) return `${from} — Present`
  const to = year(end)
  return from === to ? from : `${from} — ${to}`
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: `npx vitest run tests/utils/format-period.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Write the failing timeline tests**

```ts
// @vitest-environment nuxt
// tests/components/timeline.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import TimelineSection from '~/components/sections/TimelineSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const props = {
  experience: validPortfolio.experience,
  education: validPortfolio.education,
}

describe('TimelineSection', () => {
  it('renders Present for an ongoing role', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('2022 — Present')
  })

  it('renders company, role and highlights', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('Acme')
    expect(c.text()).toContain('Senior developer')
    expect(c.text()).toContain('Shipped the thing')
  })

  it('renders education entries', async () => {
    const c = await mountSuspended(TimelineSection, { props })
    expect(c.text()).toContain('BSc Computer Science')
  })

  it('renders without crashing when both lists are empty', async () => {
    const c = await mountSuspended(TimelineSection, { props: { experience: [], education: [] } })
    expect(c.findAll('.entry')).toHaveLength(0)
  })
})
```

- [ ] **Step 6: Run them to verify they fail**

Run: `npx vitest run tests/components/timeline.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 7: Write the component**

```vue
<script setup lang="ts">
import type { EducationEntry, ExperienceEntry } from '~~/schema/portfolio'
import { onMounted, onUnmounted, ref } from 'vue'
import { formatPeriod } from '~/utils/format-period'

defineProps<{ experience: ExperienceEntry[]; education: EducationEntry[] }>()

const root = ref<HTMLElement | null>(null)
useReveal(root)

let ctx: { revert: () => void } | undefined

onMounted(() => {
  const { $gsap } = useNuxtApp() as unknown as { $gsap: typeof import('gsap').gsap }
  // Two different guards, two different jobs:
  // - `!$gsap`: the .client plugin does not run in the test environment, so
  //   without this the call throws on mount. It also fails safe in production.
  // - `useReducedMotion()`: the single seam for reading the motion preference
  //   (Task 6). Read it through the composable, never off `$reducedMotion`
  //   directly — one readable path, and it is the only one tests can mock.
  if (!$gsap || useReducedMotion() || !root.value) return

  ctx = $gsap.context(() => {
    // scaleY is a transform, so the line draw stays on the compositor.
    $gsap.from('.rail-fill', {
      scaleY: 0,
      transformOrigin: 'top center',
      ease: 'none',
      scrollTrigger: { trigger: root.value!, start: 'top 70%', end: 'bottom 80%', scrub: 0.5 },
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <section id="experience" ref="root" class="section">
    <div class="container">
      <p class="section-label">Experience</p>

      <div class="rail-wrap">
        <div class="rail" aria-hidden="true"><div class="rail-fill" /></div>

        <ol class="entries">
          <li v-for="role in experience" :key="`${role.company}-${role.start}`" data-reveal class="entry">
            <p class="period">{{ formatPeriod(role.start, role.end) }}</p>
            <h3 class="role">{{ role.role }}</h3>
            <p class="company">{{ role.company }} · {{ role.location }}</p>
            <ul class="highlights">
              <li v-for="highlight in role.highlights" :key="highlight">{{ highlight }}</li>
            </ul>
            <div class="tags">
              <TagChip v-for="tech in role.tech" :key="tech" :label="tech" />
            </div>
          </li>
        </ol>
      </div>

      <template v-if="education.length">
        <p class="section-label education-label">Education</p>
        <ol class="entries">
          <li v-for="entry in education" :key="entry.school" data-reveal class="entry entry--plain">
            <p class="period">{{ formatPeriod(entry.start, entry.end) }}</p>
            <h3 class="role">{{ entry.credential }}</h3>
            <p class="company">{{ entry.school }}</p>
          </li>
        </ol>
      </template>
    </div>
  </section>
</template>

<style scoped>
.rail-wrap { position: relative; }

.rail {
  position: absolute;
  left: 0;
  top: 0.4rem;
  bottom: 0.4rem;
  width: 1px;
  background: var(--surface-border);
}
.rail-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom, var(--accent), var(--accent-alt));
  will-change: transform;
}

.entries { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-8); }

.entry { padding-left: var(--space-6); position: relative; }
.entry::before {
  content: '';
  position: absolute;
  left: -3px;
  top: 0.55rem;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
.entry--plain { padding-left: var(--space-6); }
.entry--plain::before { background: var(--text-faint); }

.period { font-family: var(--font-mono); font-size: 0.75rem; color: var(--text-faint); margin: 0 0 var(--space-1); }
.role { font-size: 1.05rem; }
.company { font-size: 0.85rem; color: var(--text-muted); margin: var(--space-1) 0 var(--space-3); }

.highlights { margin: 0 0 var(--space-3); padding-left: 1.1rem; color: var(--text-muted); font-size: 0.875rem; }
.highlights li { margin-bottom: var(--space-1); }

.tags { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.education-label { margin-top: var(--space-12); }
</style>
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npx vitest run tests/components/timeline.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 9: Commit**

```bash
git add app tests
git commit -m "feat: add experience and education timeline"
```

---

### Task 14: Contact schema and the Resend sender

**Files:**
- Create: `server/utils/contact-schema.ts`, `server/utils/send-contact-email.ts`
- Test: `tests/server/contact-schema.test.ts`, `tests/server/send-contact-email.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  - `contactSchema` and `type ContactInput = { name: string; email: string; message: string; company?: string; startedAt: number }`.
  - `sendContactEmail(payload: ContactPayload, config: MailConfig, fetchImpl?: typeof fetch): Promise<void>` where `ContactPayload = { name; email; message }` and `MailConfig = { apiKey; from; to }`. Throws on non-2xx. **The thrown error must never contain the API key.**

- [ ] **Step 1: Write the failing schema tests**

```ts
// tests/server/contact-schema.test.ts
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

  it('rejects a filled honeypot, attributed to that field', () => {
    const result = contactSchema.safeParse({ ...valid, company: 'Bot Corp' })
    expect(result.success).toBe(false)
    // Without the path assertion this passes when the submission is rejected
    // for an unrelated reason — a changed `message` bound, say — and the
    // honeypot could silently stop working.
    expect(JSON.stringify(result.error?.issues)).toContain('company')
  })

  it('rejects a name that is too short', () => {
    expect(contactSchema.safeParse({ ...valid, name: 'J' }).success).toBe(false)
  })

  it('rejects a name that is too long', () => {
    expect(contactSchema.safeParse({ ...valid, name: 'x'.repeat(81) }).success).toBe(false)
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
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/server/contact-schema.test.ts`
Expected: FAIL — cannot resolve the module.

- [ ] **Step 3: Write the contact schema**

```ts
// server/utils/contact-schema.ts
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
```

- [ ] **Step 4: Run them to verify they pass**

Run: `npx vitest run tests/server/contact-schema.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Write the failing sender tests**

```ts
// tests/server/send-contact-email.test.ts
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
    /*
     * The mocked body deliberately CONTAINS the key. Providers really do echo
     * request headers back in error payloads, and the regression this guards is
     * an implementation that interpolates `await response.text()` into the
     * error message. A body that does not contain the key cannot catch that —
     * such a test passes while proving only that the key is not hardcoded.
     */
    const body = JSON.stringify({
      error: 'invalid',
      seen: { Authorization: `Bearer ${config.apiKey}` },
    })
    const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status: 422 }))

    // Capture rather than assert inside catch: a `throw` in the try block would
    // be caught by the same catch, and its message would pass the assertion.
    let caught: Error | undefined
    try {
      await sendContactEmail(payload, config, fetchMock as unknown as typeof fetch)
    } catch (error) {
      caught = error as Error
    }

    expect(caught, 'expected sendContactEmail to throw on a non-2xx').toBeDefined()
    const serialized = `${caught!.message}${caught!.stack ?? ''}`
    expect(serialized).not.toContain(config.apiKey)
    expect(serialized).not.toContain('Authorization')
  })
})
```

- [ ] **Step 6: Run them to verify they fail**

Run: `npx vitest run tests/server/send-contact-email.test.ts`
Expected: FAIL — cannot resolve the module.

- [ ] **Step 7: Write the sender**

```ts
// server/utils/send-contact-email.ts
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
```

- [ ] **Step 8: Run them to verify they pass**

Run: `npx vitest run tests/server/send-contact-email.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 9: Commit**

```bash
git add server tests
git commit -m "feat: add contact schema and dependency-free resend sender"
```

---

### Task 15: Contact API route

**Files:**
- Create: `server/api/contact.post.ts`
- Test: `tests/server/contact-route.test.ts`

**Interfaces:**
- Consumes: `contactSchema` (Task 14), `sendContactEmail` (Task 14), `runtimeConfig` keys (Task 1).
- Produces: `POST /api/contact` returning `{ ok: true }` on success; 400 on validation failure; 502 on provider failure; 503 when unconfigured.

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment nuxt
// tests/server/contact-route.test.ts
import { describe, expect, it, vi, beforeEach } from 'vitest'

const sendContactEmail = vi.fn()
vi.mock('~~/server/utils/send-contact-email', () => ({ sendContactEmail }))

const runtimeConfig = {
  resendApiKey: 're_test',
  contactFrom: 'Site <hi@site.com>',
  contactTo: 'me@site.com',
}
vi.stubGlobal('useRuntimeConfig', () => runtimeConfig)

const { default: handler } = await import('~~/server/api/contact.post')

function eventWith(body: unknown) {
  return { _body: body } as unknown as Parameters<typeof handler>[0]
}

vi.stubGlobal('readValidatedBody', async (event: { _body: unknown }, parse: (v: unknown) => unknown) => {
  try {
    return parse(event._body)
  } catch {
    throw Object.assign(new Error('Bad Request'), { statusCode: 400 })
  }
})

const valid = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  message: 'I would like to talk about a contract role at our company.',
  startedAt: Date.now() - 8000,
}

describe('POST /api/contact', () => {
  beforeEach(() => { sendContactEmail.mockReset(); sendContactEmail.mockResolvedValue(undefined) })

  it('sends the mail and returns ok for a valid body', async () => {
    const result = await handler(eventWith(valid))
    expect(sendContactEmail).toHaveBeenCalledOnce()
    expect(result).toEqual({ ok: true })
  })

  it('rejects an invalid body with a 400', async () => {
    await expect(handler(eventWith({ ...valid, email: 'nope' }))).rejects.toMatchObject({
      statusCode: 400,
    })
    expect(sendContactEmail).not.toHaveBeenCalled()
  })

  it('returns a 502 and no provider detail when sending fails', async () => {
    sendContactEmail.mockRejectedValue(new Error('Resend rejected the message (status 422)'))
    await expect(handler(eventWith(valid))).rejects.toMatchObject({ statusCode: 502 })
  })

  it('never puts the api key in the error response', async () => {
    sendContactEmail.mockRejectedValue(new Error('boom re_test'))
    try {
      await handler(eventWith(valid))
    } catch (error) {
      expect(JSON.stringify(error)).not.toContain('re_test')
    }
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/server/contact-route.test.ts`
Expected: FAIL — cannot resolve the route module.

- [ ] **Step 3: Write the route**

```ts
// server/api/contact.post.ts
import { contactSchema } from '~~/server/utils/contact-schema'
import { sendContactEmail } from '~~/server/utils/send-contact-email'

export default defineEventHandler(async (event) => {
  // Throws a 400 automatically when the schema rejects the body.
  const body = await readValidatedBody(event, contactSchema.parse)

  const config = useRuntimeConfig(event)

  if (!config.resendApiKey || !config.contactFrom || !config.contactTo) {
    console.error('[contact] mail is not configured; check NUXT_RESEND_API_KEY, NUXT_CONTACT_FROM, NUXT_CONTACT_TO')
    throw createError({ statusCode: 503, statusMessage: 'Contact form is unavailable' })
  }

  try {
    await sendContactEmail(
      { name: body.name, email: body.email, message: body.message },
      { apiKey: config.resendApiKey, from: config.contactFrom, to: config.contactTo },
    )
  } catch (error) {
    // Logged server-side only. The client gets a generic status.
    console.error('[contact] send failed:', error)
    throw createError({ statusCode: 502, statusMessage: 'Could not send message' })
  }

  return { ok: true }
})
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/server/contact-route.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add server tests
git commit -m "feat: add contact api route with masked errors"
```

---

### Task 16: Contact section form

**Files:**
- Create: `app/components/sections/ContactSection.vue`
- Test: `tests/components/contact.test.ts`

**Interfaces:**
- Consumes: `ContactConfig`, `Social` (Task 2), `GlassCard` (Task 5), `POST /api/contact` (Task 15).
- Produces: `<ContactSection :contact="portfolio.contact" :socials="profile.socials" />`.

- [ ] **Step 1: Write the failing tests**

```ts
// @vitest-environment nuxt
// tests/components/contact.test.ts
import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ContactSection from '~/components/sections/ContactSection.vue'
import { validPortfolio } from '../fixtures/portfolio.fixture'

const props = { contact: validPortfolio.contact, socials: validPortfolio.profile.socials }

describe('ContactSection', () => {
  it('labels every input', async () => {
    const c = await mountSuspended(ContactSection, { props })
    for (const id of ['contact-name', 'contact-email', 'contact-message']) {
      expect(c.find(`label[for="${id}"]`).exists()).toBe(true)
      expect(c.find(`#${id}`).exists()).toBe(true)
    }
  })

  it('hides the honeypot from users and assistive technology', async () => {
    const c = await mountSuspended(ContactSection, { props })
    const honeypot = c.find('input[name="company"]')
    expect(honeypot.exists()).toBe(true)
    expect(honeypot.attributes('tabindex')).toBe('-1')
    expect(honeypot.attributes('aria-hidden')).toBe('true')
  })

  it('exposes status messages to assistive technology', async () => {
    const c = await mountSuspended(ContactSection, { props })
    expect(c.find('[aria-live="polite"]').exists()).toBe(true)
  })

  it('shows the email address as a direct fallback link', async () => {
    const c = await mountSuspended(ContactSection, { props })
    const mailto = c.findAll('a').find((a) => a.attributes('href') === 'mailto:hello@example.com')
    expect(mailto).toBeTruthy()
  })

  it('shows the success message after a successful submit', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ ok: true }))
    const c = await mountSuspended(ContactSection, { props })
    await c.find('#contact-name').setValue('Jane Doe')
    await c.find('#contact-email').setValue('jane@example.com')
    await c.find('#contact-message').setValue('I would like to talk about a contract role.')
    await c.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 0))
    expect(c.text()).toContain(validPortfolio.contact.successMessage)
  })

  it('shows an error and keeps the draft when the request fails', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(new Error('network')))
    const c = await mountSuspended(ContactSection, { props })
    await c.find('#contact-name').setValue('Jane Doe')
    await c.find('#contact-email').setValue('jane@example.com')
    await c.find('#contact-message').setValue('I would like to talk about a contract role.')
    await c.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 0))
    expect(c.text()).toContain('could not be sent')
    expect((c.find('#contact-name').element as HTMLInputElement).value).toBe('Jane Doe')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/components/contact.test.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```vue
<script setup lang="ts">
import type { ContactConfig, Social } from '~~/schema/portfolio'
import { onMounted, ref } from 'vue'

const props = defineProps<{ contact: ContactConfig; socials: Social[] }>()

const form = ref({ name: '', email: '', message: '', company: '' })
const status = ref<'idle' | 'sending' | 'sent' | 'error'>('idle')
const startedAt = ref(0)

const root = ref<HTMLElement | null>(null)
useReveal(root)

onMounted(() => { startedAt.value = Date.now() })

async function submit() {
  if (status.value === 'sending') return
  status.value = 'sending'
  try {
    await $fetch('/api/contact', {
      method: 'POST',
      body: { ...form.value, startedAt: startedAt.value },
    })
    status.value = 'sent'
    form.value = { name: '', email: '', message: '', company: '' }
  } catch {
    // The draft is deliberately preserved so nothing typed is lost.
    status.value = 'error'
  }
}
</script>

<template>
  <section id="contact" ref="root" class="section">
    <div class="container">
      <p class="section-label">{{ contact.heading }}</p>

      <div class="layout">
        <div data-reveal class="intro">
          <p class="body">{{ contact.body }}</p>
          <a class="email" :href="`mailto:${contact.email}`">{{ contact.email }}</a>
          <div class="socials">
            <a
              v-for="social in socials"
              :key="social.url"
              :href="social.url"
              target="_blank"
              rel="noopener noreferrer"
            >{{ social.label }}</a>
          </div>
        </div>

        <GlassCard data-reveal>
          <form novalidate @submit.prevent="submit">
            <div class="field">
              <label for="contact-name">Name</label>
              <input id="contact-name" v-model="form.name" name="name" type="text" required />
            </div>

            <div class="field">
              <label for="contact-email">Email</label>
              <input id="contact-email" v-model="form.email" name="email" type="email" required />
            </div>

            <div class="field">
              <label for="contact-message">Message</label>
              <textarea id="contact-message" v-model="form.message" name="message" rows="5" required />
            </div>

            <!-- Honeypot: offscreen, unfocusable, invisible to screen readers. -->
            <div class="honeypot" aria-hidden="true">
              <label for="contact-company">Company</label>
              <input
                id="contact-company"
                v-model="form.company"
                name="company"
                type="text"
                tabindex="-1"
                autocomplete="off"
                aria-hidden="true"
              />
            </div>

            <button type="submit" :disabled="status === 'sending'">
              {{ status === 'sending' ? 'Sending…' : 'Send message' }}
            </button>

            <p class="status" aria-live="polite">
              <span v-if="status === 'sent'" class="ok">{{ contact.successMessage }}</span>
              <span v-else-if="status === 'error'" class="bad">
                Your message could not be sent. Email me directly at
                <a :href="`mailto:${contact.email}`">{{ contact.email }}</a>.
              </span>
            </p>
          </form>
        </GlassCard>
      </div>
    </div>
  </section>
</template>

<style scoped>
.layout { display: grid; grid-template-columns: 1fr 1.2fr; gap: var(--space-8); align-items: start; }

.body { color: var(--text-muted); max-width: 38ch; }
.email { font-size: 1.1rem; display: inline-block; margin: var(--space-4) 0; }
.socials { display: flex; gap: var(--space-4); }
.socials a { font-size: 0.85rem; color: var(--text-muted); }

.field { display: grid; gap: var(--space-2); margin-bottom: var(--space-4); }
label { font-size: 0.8rem; color: var(--text-muted); }

input, textarea {
  font: inherit;
  font-size: 0.9rem;
  color: var(--text);
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius);
  padding: var(--space-3);
  width: 100%;
  resize: vertical;
}

button {
  font: inherit;
  font-size: 0.9rem;
  background: var(--accent);
  color: #fff;
  border: none;
  border-radius: 999px;
  padding: 0.7rem 1.5rem;
  cursor: pointer;
  transition: transform 0.2s ease, opacity 0.2s ease;
}
button:hover:not(:disabled) { transform: translateY(-2px); }
button:disabled { opacity: 0.6; cursor: default; }

.status { font-size: 0.85rem; margin: var(--space-4) 0 0; min-height: 1.2rem; }
.ok { color: #6ee7b7; }
.bad { color: #fca5a5; }

/* Offscreen rather than display:none — some bots skip hidden fields. */
.honeypot {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

@media (max-width: 860px) {
  .layout { grid-template-columns: 1fr; }
}
</style>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/components/contact.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add app tests
git commit -m "feat: add contact section with honeypot and mailto fallback"
```

---

### Task 17: Home page assembly and footer

**Files:**
- Create: `app/components/layout/TheFooter.vue`
- Modify: `app/app.vue`
- Create: `app/pages/index.vue`
- Test: `tests/pages/index.test.ts`

**Interfaces:**
- Consumes: every section component (Tasks 7–16), `usePortfolio` (Task 4).
- Produces: the rendered home page; nav sections **derived** from which content arrays are non-empty.

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment nuxt
// tests/pages/index.test.ts
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import IndexPage from '~/pages/index.vue'

describe('index page', () => {
  it('renders every section landmark', async () => {
    const c = await mountSuspended(IndexPage)
    for (const id of ['top', 'about', 'work', 'stack', 'experience', 'contact']) {
      expect(c.find(`#${id}`).exists()).toBe(true)
    }
  })

  it('renders a main landmark with the skip target', async () => {
    const c = await mountSuspended(IndexPage)
    expect(c.find('main#main').exists()).toBe(true)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/pages/index.test.ts`
Expected: FAIL — page does not exist.

- [ ] **Step 3: Write `app/app.vue`**

```vue
<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtPage />
  </div>
</template>
```

- [ ] **Step 4: Write `TheFooter.vue`**

```vue
<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'

defineProps<{ profile: Profile }>()

const year = new Date().getFullYear()
</script>

<template>
  <footer class="footer">
    <div class="container inner">
      <p>© {{ year }} {{ profile.name }}</p>
      <div class="links">
        <a
          v-for="social in profile.socials"
          :key="social.url"
          :href="social.url"
          target="_blank"
          rel="noopener noreferrer"
        >{{ social.label }}</a>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer { border-top: 1px solid var(--surface-border); padding: var(--space-8) 0; margin-top: var(--space-12); }
.inner { display: flex; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.footer p { margin: 0; font-size: 0.8rem; color: var(--text-faint); }
.links { display: flex; gap: var(--space-4); }
.links a { font-size: 0.8rem; color: var(--text-muted); }
</style>
```

- [ ] **Step 5: Write `app/pages/index.vue`**

```vue
<script setup lang="ts">
import { computed } from 'vue'

const portfolio = usePortfolio()

// Nav is derived from content, never hand-maintained in JSON.
const sections = computed(() =>
  [
    { id: 'about', label: 'About', show: Boolean(portfolio.about.body) },
    { id: 'work', label: 'Work', show: portfolio.projects.some((p) => p.featured) },
    { id: 'stack', label: 'Stack', show: portfolio.skills.groups.length > 0 },
    { id: 'experience', label: 'Experience', show: portfolio.experience.length > 0 },
    { id: 'contact', label: 'Contact', show: true },
  ].filter((section) => section.show).map(({ id, label }) => ({ id, label })),
)

useSeoMeta({
  title: portfolio.meta.title,
  description: portfolio.meta.description,
  ogTitle: portfolio.meta.title,
  ogDescription: portfolio.meta.description,
  ogImage: portfolio.meta.ogImage,
  ogUrl: portfolio.meta.url,
  ogType: 'website',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <div>
    <AuroraBackdrop :theme="portfolio.theme" />
    <TheHeader :profile="portfolio.profile" :sections="sections" />

    <main id="main">
      <HeroSection :profile="portfolio.profile" />
      <AboutBento :about="portfolio.about" />
      <ProjectsGrid :projects="portfolio.projects" />
      <SkillsSection :groups="portfolio.skills.groups" />
      <TimelineSection :experience="portfolio.experience" :education="portfolio.education" />
      <ContactSection :contact="portfolio.contact" :socials="portfolio.profile.socials" />
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run tests/pages/index.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 7: Check the page in a browser**

Run: `npm run dev`
Open `http://localhost:3000`. Confirm: the aurora blobs drift, sections reveal on scroll, the header goes solid past the hero and highlights the active section, and the bento grid shows the wide tile first. Stop the server.

- [ ] **Step 8: Commit**

```bash
git add app tests
git commit -m "feat: assemble home page with derived navigation"
```

---

### Task 18: Project case-study pages

**Files:**
- Create: `app/pages/projects/[slug].vue`, `app/pages/projects/index.vue`
- Test: `tests/pages/project-detail.test.ts`

**Interfaces:**
- Consumes: `usePortfolio` (Task 4), `MarkdownBody` (Task 10), `TagChip` (Task 5), prerender routes (Task 1).
- Produces: `/projects/[slug]` for every project, and `/projects` listing all of them.

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment nuxt
// tests/pages/project-detail.test.ts
import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ProjectPage from '~/pages/projects/[slug].vue'

describe('project detail page', () => {
  it('renders the matching project', async () => {
    vi.stubGlobal('useRoute', () => ({ params: { slug: 'ledger-api' } }))
    const c = await mountSuspended(ProjectPage)
    expect(c.find('h1').text()).toContain('Ledger API')
    expect(c.text()).toContain('Problem')
  })

  it('throws a 404 for an unknown slug', async () => {
    vi.stubGlobal('useRoute', () => ({ params: { slug: 'does-not-exist' } }))
    await expect(mountSuspended(ProjectPage)).rejects.toMatchObject({ statusCode: 404 })
  })
})
```

This test assumes `portfolio.json` contains a project with slug `ledger-api`. If the seed content from Task 3 used different slugs, use one of those instead — do not change the assertion to something weaker.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/pages/project-detail.test.ts`
Expected: FAIL — page does not exist.

- [ ] **Step 3: Write `app/pages/projects/[slug].vue`**

```vue
<script setup lang="ts">
const route = useRoute()
const portfolio = usePortfolio()

const project = portfolio.projects.find((p) => p.slug === route.params.slug)

if (!project) {
  throw createError({ statusCode: 404, statusMessage: 'Project not found', fatal: true })
}

useSeoMeta({
  title: `${project.title} — ${portfolio.profile.name}`,
  description: project.summary,
  ogTitle: project.title,
  ogDescription: project.summary,
  ogImage: project.cover.src,
  ogType: 'article',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <div v-if="project">
    <AuroraBackdrop :theme="portfolio.theme" />

    <header class="topbar">
      <div class="container">
        <NuxtLink to="/#work" class="back">← Back to work</NuxtLink>
      </div>
    </header>

    <main id="main" class="container">
      <p class="meta">{{ project.year }} · {{ project.role }}</p>
      <h1 class="title">{{ project.title }}</h1>
      <p class="summary">{{ project.summary }}</p>

      <div class="tags">
        <TagChip v-for="tag in project.tags" :key="tag" :label="tag" />
      </div>

      <div class="links">
        <a v-if="project.links.live" :href="project.links.live" target="_blank" rel="noopener noreferrer">
          Live site ↗
        </a>
        <a v-if="project.links.repo" :href="project.links.repo" target="_blank" rel="noopener noreferrer">
          Repository ↗
        </a>
      </div>

      <img class="cover" :src="project.cover.src" :alt="project.cover.alt" />

      <article class="body">
        <MarkdownBody :source="project.body" />
      </article>
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>

<style scoped>
.topbar { padding: var(--space-6) 0; }
.back { font-size: 0.85rem; color: var(--text-muted); text-decoration: none; }
.back:hover { color: var(--text); }

.meta { font-family: var(--font-mono); font-size: 0.8rem; color: var(--text-faint); margin: 0; }
.title { font-size: clamp(2rem, 6vw, 3.5rem); font-weight: 800; margin: var(--space-3) 0; }
.summary { font-size: 1.1rem; color: var(--text-muted); max-width: 55ch; }

.tags { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-6) 0; }
.links { display: flex; gap: var(--space-4); margin-bottom: var(--space-8); }
.links a { font-size: 0.9rem; color: var(--accent-alt); }

.cover {
  width: 100%;
  border-radius: var(--radius-lg);
  border: 1px solid var(--surface-border);
  margin-bottom: var(--space-8);
}

.body { max-width: 68ch; padding-bottom: var(--space-12); }
</style>
```

- [ ] **Step 4: Write `app/pages/projects/index.vue`**

```vue
<script setup lang="ts">
const portfolio = usePortfolio()

useSeoMeta({
  title: `All work — ${portfolio.profile.name}`,
  description: `Every project by ${portfolio.profile.name}.`,
})
</script>

<template>
  <div>
    <AuroraBackdrop :theme="portfolio.theme" />

    <header class="topbar">
      <div class="container">
        <NuxtLink to="/" class="back">← Home</NuxtLink>
      </div>
    </header>

    <main id="main" class="container">
      <h1 class="title">All work</h1>
      <div class="grid">
        <GlassCard v-for="project in portfolio.projects" :key="project.slug">
          <ProjectTile :project="project" />
        </GlassCard>
      </div>
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>

<style scoped>
.topbar { padding: var(--space-6) 0; }
.back { font-size: 0.85rem; color: var(--text-muted); text-decoration: none; }
.title { font-size: clamp(2rem, 6vw, 3rem); font-weight: 800; margin: var(--space-4) 0 var(--space-8); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: var(--space-4); padding-bottom: var(--space-12); }
</style>
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/pages/project-detail.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 6: Verify prerendering produces a file per project**

```bash
npm run build
ls .output/public/projects
```

Expected: one directory per project slug, plus `index.html` for `/projects`.

- [ ] **Step 7: Commit**

```bash
git add app tests
git commit -m "feat: add project case study and listing pages"
```

---

### Task 19: Accessibility and performance verification

**Files:**
- Modify: whichever component files the audit shows need fixing
- Create: `docs/accessibility-checklist.md`

**Interfaces:**
- Consumes: the whole assembled site.
- Produces: a recorded audit and any fixes it turns up. No new exports.

- [ ] **Step 1: Run the full test suite**

Run: `npm test`
Expected: every test from Tasks 1–18 passes. Fix anything red before continuing.

- [ ] **Step 2: Verify the no-JS path**

Run `npm run build && npm run preview`, open the site, and disable JavaScript in DevTools (Command Palette → "Disable JavaScript"), then reload.

Expected: **all text is visible.** Nothing is stuck at `opacity: 0`. If anything is invisible, a from-state rule has escaped the `html.motion-ready` scope — fix it in `main.css`.

- [ ] **Step 3: Verify the reduced-motion path**

In DevTools → Rendering → "Emulate CSS prefers-reduced-motion: reduce", reload.

Expected: no aurora drift, no scroll reveals, no line draw, no magnetic pull on the hero buttons, everything visible and readable, page fully scrollable.

- [ ] **Step 4: Verify keyboard navigation**

Tab through the page from the address bar.

Expected: the skip link appears first and jumps to `#main`; every nav link, project tile, form field, and button shows a visible focus ring; the honeypot field is never reachable.

- [ ] **Step 5: Check contrast on the glass surfaces**

In DevTools, inspect `.summary`, `.section-label`, `.period`, and `.chip` where they sit on a `.tile` over an aurora blob. Use the colour picker's contrast readout.

Expected: ≥ 4.5:1 for body text, ≥ 3:1 for large text. `--text-muted` on glass is the likely failure. If it falls short, darken the glass by raising `--surface` opacity toward `rgba(255,255,255,0.09)` and lighten `--text-muted` toward `#a8b4c6` until it passes. Re-check after every change.

- [ ] **Step 6: Run Lighthouse**

Against the preview build, run Lighthouse (Performance + Accessibility, mobile preset).

Expected: Performance ≥ 95, Accessibility 100. If Performance falls short, the usual causes in this design are the blur radius on `.blob` and unsized images — reduce blur and add explicit `width`/`height` to `<img>` tags.

- [ ] **Step 7: Record the results**

Write `docs/accessibility-checklist.md` listing each check above with its result and the date, plus any fix applied. This is the record that the audit actually happened.

- [ ] **Step 8: Commit**

```bash
git add app docs
git commit -m "fix: address accessibility and performance audit findings"
```

---

### Task 20: Cloudflare deployment and documentation

**Files:**
- Create: `wrangler.toml`, `README.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: the Nitro `cloudflare_pages` preset (Task 1), `runtimeConfig` keys (Task 1).
- Produces: a deployable build and the operator documentation for it.

- [ ] **Step 1: Write `wrangler.toml`**

```toml
name = "portfolio"
compatibility_date = "2026-09-20"
pages_build_output_dir = ".output/public"
```

- [ ] **Step 2: Add the deploy script to `package.json`**

```json
{
  "scripts": {
    "deploy": "npm run build && wrangler pages deploy"
  }
}
```

Install the CLI as a dev dependency: `npm install -D wrangler`.

- [ ] **Step 3: Verify the build produces a Workers-compatible bundle**

Run: `npm run build`
Expected: completes with no warning about unresolved Node built-ins (`fs`, `path`, `crypto`). Any such warning means a Node dependency reached `server/` — find and remove it before deploying.

- [ ] **Step 4: Write `README.md`**

````markdown
# Portfolio

Personal portfolio. All content lives in one file: `portfolio.json`.

## Requirements

Node `>=22.12.0`.

## Editing content

Everything shown on the site comes from `portfolio.json`. After editing:

```bash
npm run validate:content
```

This prints the exact path of any problem, e.g. `projects.1.slug: slug must be
lowercase kebab-case`. The build runs this automatically and fails on invalid
content, so a typo can never ship a broken section.

Notes on specific fields:

- `projects[].featured` decides whether a project appears on the home page
  bento grid. Non-featured projects still get their own page at
  `/projects/<slug>`, reachable from the "All work" tile.
- `projects[].size` controls tile size on the home grid: `wide` spans two
  columns, `tall` spans two rows, `standard` fills one cell. It is ignored for
  non-featured projects.
- `experience[].end` set to `null` renders as "Present".
- `projects[].body` and `about.body` are Markdown. Raw HTML in them is
  discarded, by design.
- `theme.accent` and `theme.accentAlt` drive the whole gradient palette.

## Development

```bash
npm install
npm run dev
npm test
```

## Contact form

`POST /api/contact` sends mail through Resend. Three environment variables are
required — see `.env.example`:

- `NUXT_RESEND_API_KEY`
- `NUXT_CONTACT_FROM` (a verified Resend sender)
- `NUXT_CONTACT_TO`

Locally, put them in `.env`. In production, set them as secrets:

```bash
wrangler pages secret put NUXT_RESEND_API_KEY
wrangler pages secret put NUXT_CONTACT_FROM
wrangler pages secret put NUXT_CONTACT_TO
```

If they are missing the endpoint returns 503 and the form shows the direct
email address instead, so the site still works.

## Rate limiting

The contact endpoint is **not** rate limited in code — in-memory counters do
not work across Workers isolates. Configure it in the Cloudflare dashboard:

> Security → WAF → Rate limiting rules → Create rule
> Expression: `http.request.uri.path eq "/api/contact"`
> Rate: 5 requests per 10 minutes per IP
> Action: Block

Do this before sharing the site publicly.

## Deploying

```bash
npm run deploy
```
````

- [ ] **Step 5: Deploy and verify end to end**

```bash
npm run deploy
```

Then on the deployed URL: load the home page, open a case study, and submit the
contact form with a real message. Confirm the mail arrives and that the reply-to
address is the sender's, not your own.

- [ ] **Step 6: Configure the rate-limiting rule**

Follow the README steps in the Cloudflare dashboard. This is manual
configuration, not code, and it is the last thing to do before sharing the URL.

- [ ] **Step 7: Commit**

```bash
git add README.md wrangler.toml package.json package-lock.json
git commit -m "chore: add cloudflare deployment config and documentation"
```

---

## Notes for the executor

- **Do not weaken a test to make it pass.** If a test fails, the implementation
  is wrong, not the test. The two places this is most tempting are the
  inline-HTML stripping in Task 10 and the API-key-leak assertions in Task 14.
- **`portfolio.json` is the only file that should ever be edited to change
  content.** If you find yourself hardcoding a string in a component, it belongs
  in the schema instead.
- **Section components never call `usePortfolio()`.** If a component needs data,
  it takes a prop. Only `pages/index.vue`, `pages/projects/index.vue`, and
  `pages/projects/[slug].vue` read the config.
- **Any new animation follows the same three rules:** transforms and opacity
  only, from-states scoped under `html.motion-ready`, and a `gsap.context()`
  reverted on unmount.
