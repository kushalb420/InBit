import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offline } from './offline.ts'

export default defineConfig({
  // Relative paths, so the app also works from a sub-folder such as GitHub Pages.
  base: './',
  plugins: [react(), offline()],
  server: { port: 5173, strictPort: true },
  // Loaded only on import; listing them avoids a mid-use reload in development.
  optimizeDeps: { include: ['tesseract.js', 'pdfjs-dist'] },
})
