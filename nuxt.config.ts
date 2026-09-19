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
