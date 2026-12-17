import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The dev server's file watcher otherwise has no exclusions beyond Vite's own defaults
    // (node_modules, .git) — dist is the build output, so it should never be watched: anything
    // that ever writes there while `vite dev` is also running (a stray concurrent `build`, an
    // editor) would otherwise trigger needless watcher/HMR work.
    watch: { ignored: ['**/dist/**'] },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
})
