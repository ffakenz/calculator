import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // The default run needs nothing but node. Everything under integration/ wants the
    // stack up, and has its own config: vitest.integration.config.ts.
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // The generated client, and the composition root that only reads the
      // environment and wires the parts together — neither holds behaviour a test
      // could prove without restating it.
      exclude: ['src/api/schema.d.ts', 'src/main.tsx', 'src/App.tsx', 'src/config.ts'],
    },
  },
})
