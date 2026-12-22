/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/vitest-setup.ts'],
    // e2e/ holds Playwright specs (run with `npm run test:e2e`), not Vitest's.
    exclude: ['**/node_modules/**', 'e2e/**'],
  },
})
