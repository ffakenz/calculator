import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * The suite that talks to the running stack (`make frontend-integration`), kept apart
 * from the default run so that `npm test` needs nothing but node. Tailwind is not
 * involved: these tests read text, not style.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['integration/**/*.test.{ts,tsx}'],
    testTimeout: 30_000,
  },
})
