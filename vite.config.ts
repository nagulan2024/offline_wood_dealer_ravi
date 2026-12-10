import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// The Node.js server (server/index.js) serves the built app from dist/ and the API at /api.
// During development, Vite runs on :5173 and forwards /api to the server on :3000.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
  build: { chunkSizeWarningLimit: 1500 },
})
