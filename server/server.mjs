/** Serves the built app and its API: `npm run build`, then `npm start`. */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { createApi } from './api.mjs'

const root = resolve(import.meta.dirname, '../dist')
const port = Number(process.env.PORT ?? 8787)
// Only this computer can connect, unless --lan is given.
const host = process.argv.includes('--lan') ? '0.0.0.0' : (process.env.HOST ?? '127.0.0.1')
const api = createApi()

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.gz': 'application/gzip',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

if (!existsSync(join(root, 'index.html'))) {
  console.error('Build the app first: npm run build')
  process.exit(1)
}

createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    req.url = req.url.slice(4)
    return api(req, res)
  }
  let path
  try {
    path = resolve(root, `.${decodeURIComponent(new URL(req.url, 'http://local').pathname)}`)
  } catch {
    path = root
  }
  const inside = path.startsWith(root + sep)
  const file = inside && existsSync(path) && statSync(path).isFile() ? path : join(root, 'index.html')
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  createReadStream(file).pipe(res)
}).listen(port, host, () => {
  console.log(`InBit is running at http://localhost:${port}`)
  if (host === '0.0.0.0') {
    for (const net of Object.values(networkInterfaces()).flat()) {
      if (net.family === 'IPv4' && !net.internal) console.log(`Friends on your Wi-Fi: http://${net.address}:${port}`)
    }
    console.log('This connection is not encrypted. Use it only on a network you trust.')
  }
})
