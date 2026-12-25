import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // The security policy allows files from this site only, so nothing may be inlined as a data: address.
  build: { assetsInlineLimit: 0 },
  // `npm run dev` starts the real Worker, with a local D1 database, next to Vite.
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:8787' } },
  test: { include: ['tests/**/*.test.ts'] },
})
