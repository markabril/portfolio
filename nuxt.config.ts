export default defineNuxtConfig({
  compatibilityDate: '2026-09-20',
  devtools: { enabled: true },

  // Dev server port lives here so it is versioned with the project rather than
  // in a local editor config. Override per machine with PORT in .env (or
  // `npm run dev -- --port 4000`) without editing this file.
  devServer: {
    port: Number(process.env.PORT) || 3000,
    host: process.env.HOST || 'localhost',
  },

  css: ['~/assets/css/tokens.css', '~/assets/css/main.css'],

  // Register components by their own filename only, with no directory-name
  // prefix. Without this, a nested-folder component such as
  // `components/ui/AvailabilityBadge.vue` auto-registers as
  // `UiAvailabilityBadge`, but the plan (Tasks 10, 11, 12, 13, 16, 17, 18 —
  // 42 references total) references these primitives by their bare name in
  // templates (e.g. `<AvailabilityBadge>`, `<MarkdownBody>`,
  // `<ProjectsGrid>`). Matching the framework to the plan here is simpler
  // than renaming every call site to an awkward prefixed tag.
  components: [{ path: '~/components', pathPrefix: false }],

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', href: '/favicon.ico' }],
      // Sets `motion-ready` BEFORE first paint (I2 fix). Without this, the
      // class only lands once app/plugins/gsap.client.ts runs after
      // hydration, so any hero element with a CSS from-state under
      // `html.motion-ready` renders visible on the SSR paint, then snaps to
      // its from-state a beat later, then animates back in — a visible
      // flash. Reading `matchMedia` here (not waiting on the plugin) keeps
      // reduced-motion visitors exactly the same: the class, and therefore
      // every from-state rule gated on it, is simply never added for them.
      // The 3s fail-safe removes the class again if the gsap plugin never
      // finishes initialising (chunk failed to load, JS error, etc.) so
      // content isn't left permanently hidden by a from-state with no
      // animation left to run.
      script: [
        {
          innerHTML: `(function(){try{if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){document.documentElement.classList.add('motion-ready')}}catch(e){}}());setTimeout(function(){if(!document.documentElement.dataset.motion){document.documentElement.classList.remove('motion-ready')}},3000);`,
          tagPosition: 'head',
        },
      ],
    },
  },

  runtimeConfig: {
    resendApiKey: '',
    contactFrom: '',
    contactTo: '',
  },

  nitro: {
    // Node server, not Cloudflare: the admin needs a writable filesystem for
    // the NeDB data file, which Workers cannot provide. Prerendering is gone
    // with it — content now comes from the datastore at request time, so
    // freezing pages at build time would defeat the point of the admin.
    preset: 'github-pages',
  },
})
