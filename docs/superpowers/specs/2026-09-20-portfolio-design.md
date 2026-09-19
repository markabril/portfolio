# Personal Portfolio — Design Spec

**Date:** 2026-09-20
**Status:** Approved, ready for implementation planning

## Purpose

A personal portfolio for Anthony Abril, aimed at employers and prospective
clients. Every piece of content is edited in one file, `portfolio.json`. The
site must be skimmable in fifteen seconds and rewarding to read in five
minutes.

## Constraints

- **Stack:** Nuxt 4 (Vue 3, TypeScript), GSAP for animation.
- **Content:** exactly one JSON file drives all content. No CMS, no Markdown
  file tree.
- **Host:** Cloudflare Pages/Workers. Server code must use Web-standard APIs
  only — no Node built-ins.
- **Node:** Nuxt 4 requires `^20.19.0 || >=22.12.0`. The machine currently runs
  20.16.0 and must be upgraded to Node 22 LTS before install. This is a
  prerequisite, not an optional step.
- **Mail:** Resend, called over HTTP.

## Scope

**In scope:** hero, about, projects (grid plus per-project detail pages),
skills, experience and education timeline, contact form, contact links,
résumé download.

**Out of scope:** testimonials, blog, CMS, i18n, analytics, E2E test suite,
section-ordering or visibility toggles.

## Site structure

A single scrolling page with a sticky header and scroll-spy navigation, plus a
route per project for long-form case studies.

| Route              | Contents                                            |
|--------------------|-----------------------------------------------------|
| `/`                | Hero, About, Projects, Skills, Experience, Contact  |
| `/projects/[slug]` | One case study, rendered from that project's entry  |

All routes are prerendered to static HTML at build time. The only runtime
endpoint is `POST /api/contact`.

## Visual direction

**Aurora Glass with a bento grid.** Dark base (`#07070f`), violet and cyan
gradient light blooms behind the content, frosted-glass cards, a
gradient-clipped display headline.

Content sits in a bento grid of mixed-size tiles rather than a uniform card
grid: the strongest project occupies a 2×2 tile while stats and stack fill
single cells. This is what the `size` field on each project controls.

Dark only. No light-mode toggle in this build.

## Content schema

`portfolio.json` lives at the project root. `schema/portfolio.ts` holds a Zod
schema that is the single source of truth — TypeScript types are derived from
it with `z.infer`, so validation and types cannot drift apart.

```jsonc
{
  "meta":    { "title", "description", "url", "ogImage", "locale" },
  "profile": { "name", "initials", "role", "tagline", "location",
               "availability": { "status": "open|limited|closed", "label" },
               "avatar", "resumeUrl",
               "socials": [{ "platform", "label", "url" }] },
  "about":   { "heading", "body": "markdown",
               "highlights": [{ "value", "unit", "label" }] },
  "skills":  { "groups": [{ "name",
                            "items": [{ "name",
                                        "icon": "iconify name, e.g. simple-icons:vuedotjs",
                                        "level": "core|working|familiar" }] }] },
  "projects": [{ "slug", "title", "summary", "year", "role",
                 "featured": true, "size": "wide|tall|standard",
                 "tags": [], "cover": { "src", "alt" },
                 "links": { "live?", "repo?" },
                 "body": "markdown" }],
  "experience": [{ "company", "role", "start", "end|null", "location",
                   "highlights": [], "tech": [] }],
  "education":  [{ "school", "credential", "start", "end" }],
  "contact":    { "heading", "body", "email", "successMessage" },
  "theme":      { "accent", "accentAlt" }
}
```

Schema decisions:

- **`featured` and `size` do different jobs.** `featured: true` means the
  project appears in the bento grid on the home page; `featured: false` means it
  exists only at its own `/projects/[slug]` route, reachable from the "All work"
  tile. `size` then controls how much space a featured project occupies:
  `wide` spans two columns, `tall` spans two rows, `standard` fills one cell.
  `size` is ignored for non-featured projects.
- **`theme.accent` and `theme.accentAlt`** are written into CSS custom
  properties at render, so the gradient palette is tunable from JSON without
  touching stylesheets.
- **`end: null` means "present"** in `experience`. The timeline component reads
  null and renders "Present". No magic strings.
- **Long-form case-study bodies are Markdown strings**, not block arrays.
  Writing a paragraph should feel like writing a paragraph.
- **Project slugs must be unique.** The schema enforces this with a `refine`;
  duplicates would otherwise collide silently on one route.
- **No section-ordering or visibility fields.** Section order lives in the page
  component. Navigation links are derived from which sections have content.

## Component architecture

```
portfolio.json                  ← the only file edited to change content
schema/portfolio.ts             ← zod schema; types via z.infer
app/
  pages/
    index.vue                   ← composes sections in order
    projects/[slug].vue         ← case study detail
  components/
    layout/    TheHeader.vue  TheFooter.vue  AuroraBackdrop.vue
    sections/  HeroSection.vue  AboutBento.vue  ProjectsGrid.vue
               SkillsSection.vue  TimelineSection.vue  ContactSection.vue
    ui/        GlassCard.vue  BentoTile.vue  TagChip.vue
               AvailabilityBadge.vue  MarkdownBody.vue
  composables/ usePortfolio.ts  useReveal.ts  useScrollSpy.ts
  plugins/     gsap.client.ts
  assets/css/  tokens.css  main.css
server/
  api/contact.post.ts
  utils/contact-schema.ts       ← zod, shared with the client form
```

**Boundary rule:** only `index.vue` and `projects/[slug].vue` call
`usePortfolio()`. Every section component receives typed props —
`<ProjectsGrid :projects="portfolio.projects" />`. `HeroSection` therefore
depends on a `Profile` object, not on the global config shape, so each section
is testable against a fixture and renaming a top-level JSON key does not ripple
through the component tree.

`AuroraBackdrop` owns the gradient blooms as one fixed layer behind all
content — a single element to animate and a single place to disable for reduced
motion.

`MarkdownBody` renders the Markdown strings using `marked` plus sanitization.
It is the only component with a content dependency, used by the about section
and case-study pages.

`useReveal` owns every GSAP ScrollTrigger lifecycle and its cleanup, so
animation code does not scatter across section components.

## Animation

Five reused patterns, not fifteen one-offs:

1. **Hero headline** — SplitText line reveal on mount, staggered rise and fade.
2. **Aurora backdrop** — slow looping drift plus scroll-scrubbed parallax.
3. **Bento tiles** — staggered rise on enter, `once: true`.
4. **Timeline** — connecting line draws itself, scrubbed to scroll position.
5. **Header** — scroll-spy active state; glass background fades in past the hero.

Magnetic hover on buttons and tiles, gated to `pointer: fine`.

GSAP plugin licensing (SplitText in particular) is confirmed at install time;
if anything has changed, the fallback is a hand-rolled line-splitting utility.

**Correctness rules**, enforced in `gsap.client.ts` and `useReveal`:

- **Reduced motion is a first-class path.** One `prefers-reduced-motion` check
  sets a global flag; `useReveal` becomes a no-op and elements render at their
  final state. Backdrop drift stops. The site is complete with zero motion.
- **Nothing is hidden by CSS alone.** The plugin adds `.motion-ready` to
  `<html>` on client init and every from-state rule is scoped under it. If JS
  fails or is slow, the page is fully readable — never invisible text waiting
  on a library.
- **`gsap.context()` per component, reverted on unmount.** Otherwise
  ScrollTriggers leak across client-side navigation to a case study and back.
- **Only `transform` and `opacity` animate.** Blobs are pre-blurred and moved
  with transforms; animating `filter` or `background` would destroy frame rate
  on mid-range phones, which is the standard failure mode of glass-heavy design.

`ScrollTrigger.refresh()` runs after fonts and images settle so trigger
positions are not computed against a stale layout.

Performance target: Lighthouse performance ≥ 95.

## Contact endpoint

`POST /api/contact`, dependency-free and Workers-safe.

- `readValidatedBody(event, contactSchema.parse)` — the same Zod schema backs
  the client form, so validation rules exist in one place.
- **Spam handling without a CAPTCHA:** a hidden honeypot field plus a minimum
  time-to-submit check. No third-party widget, no added friction, no privacy
  cost.
- **Delivery by plain `fetch` to `api.resend.com/emails`.** No SDK, so nothing
  can pull in Node built-ins and break on Workers.
- **The API key comes from `useRuntimeConfig(event)`**, which Nitro's Cloudflare
  preset binds per request from the Worker environment. Stored as a
  `wrangler secret` in production and in `.env` locally. Never referenced
  client-side.
- **Errors never leak.** Provider failures are logged server-side and return a
  generic message; the form then surfaces the `mailto:` address as a fallback,
  so a Resend outage does not cost a contact.
- **Rate limiting is edge configuration, not code.** In-memory counters do not
  work across Workers isolates. A Cloudflare rate-limit rule on `/api/contact`
  covers it; this is documented in the README rather than implemented.

## Testing

Vitest with `@nuxt/test-utils`. Tests are written before implementation.

- **Content schema:** the real `portfolio.json` parses; bad fixtures fail with
  the expected error paths; duplicate project slugs are rejected.
- **Contact schema:** invalid email, oversize message, populated honeypot.
- **Contact route** with mocked `fetch`: correct Resend payload, 400 on invalid
  input, and an assertion that the API key never appears in any response body.
- **Components** from fixtures: empty arrays render without crashing,
  `end: null` renders "Present".

E2E/Playwright is deliberately excluded; the cost is not repaid at this size.

## Build and deploy

- `nitro.preset: 'cloudflare_pages'`.
- Project detail routes are prerendered from the slug list generated out of
  `portfolio.json` at build time.
- `npm run validate:content` runs the Zod schema against `portfolio.json` before
  build, so malformed content fails the build instead of shipping a broken
  section.
- `RESEND_API_KEY` set as a Wrangler secret; `.env.example` committed,
  `.env` ignored.

## Accessibility

- Skip link, semantic landmarks, visible focus rings.
- `aria-live` on contact form status messages; every input labelled.
- Contrast on translucent glass cards is verified against WCAG AA (4.5:1) —
  this is the usual failure point of this visual style.
- The full site is usable with animation disabled and with keyboard only.

## Risks

| Risk | Mitigation |
|------|------------|
| Node 20.16.0 cannot run Nuxt 4 | Upgrade to Node 22 LTS before install; blocks all work |
| Aurora Glass is a common look | Bento layout and real case-study content carry the differentiation |
| Glass + blur cost frame rate on mobile | Transform-only animation; blurs are static, not animated |
| Cloudflare Workers is not full Node | Contact route uses `fetch` only; no SDKs in server code |
| Content grows past what one JSON file holds comfortably | Accepted for this build; a split into per-project files is a later migration |
