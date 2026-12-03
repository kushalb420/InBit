import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { offline } from './offline.ts'
import { createApi } from './server/api.mjs'

/** Serves the friends API from the same address as the app. */
function friendsApi(): Plugin {
  return {
    name: 'inbit-api',
    configureServer: (server) => {
      server.middlewares.use('/api', createApi())
    },
    configurePreviewServer: (server) => {
      server.middlewares.use('/api', createApi())
    },
  }
}

export default defineConfig({
  // Relative paths, so the app also works from a sub-folder such as GitHub Pages.
  base: './',
  plugins: [react(), friendsApi(), offline()],
  server: { port: 5173, strictPort: true },
  // Loaded only on import; listing them avoids a mid-use reload in development.
  optimizeDeps: { include: ['tesseract.js', 'pdfjs-dist'] },
})
