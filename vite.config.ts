import preact from '@preact/preset-vite'
import { defineConfig } from 'vitest/config'

// Served from GitHub Pages under /stemloom/.
export default defineConfig({
  base: '/stemloom/',
  plugins: [preact()],
  build: {
    target: 'es2024',
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
