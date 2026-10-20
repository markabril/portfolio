import { defineVitestConfig } from '@nuxt/test-utils/config'
import { configDefaults } from 'vitest/config'

export default defineVitestConfig({
  test: {
    // Built-server tests have their own config (vitest.e2e.config.ts).
    exclude: [...configDefaults.exclude, 'tests/e2e/**'],
    environmentOptions: {
      nuxt: { domEnvironment: 'happy-dom' },
    },
  },
})
