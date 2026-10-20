import { defineConfig } from 'vitest/config'

/*
 * End-to-end tests build the app and talk to the real server over HTTP. They
 * must NOT run under defineVitestConfig (that wires Nuxt's own Vite plugin into
 * the test run and breaks the production build the test starts), so they have
 * their own config: `npm run test:e2e`, and `npm test` runs both.
 */
export default defineConfig({
  test: {
    include: ['tests/e2e/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 600_000,
  },
})
