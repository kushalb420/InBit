import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'

/** Emits sw.js so the installed app opens without a connection. */
export function offline(): Plugin {
  return {
    name: 'inbit-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      // The text-reading engines are large, so they are cached when first used.
      const built = Object.keys(bundle).filter(
        (f) => /\.(js|css)$/.test(f) ? !/tesseract|pdf|worker|readFile/.test(f) : /latin-(?!ext).*\.woff2$/.test(f),
      )
      const files = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', ...built]
      const version = createHash('sha256').update(Object.keys(bundle).sort().join()).digest('hex').slice(0, 10)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'inbit-${version}'
const FILES = ${JSON.stringify(files)}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('inbit-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  // Friends requests always go to the network.
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return
  if (request.mode === 'navigate') {
    // Newest page when online, saved page when not.
    event.respondWith(fetch(request).catch(() => caches.match('./', { ignoreVary: true })))
    return
  }
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then(
      (saved) =>
        saved ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        }),
    ),
  )
})
`,
      })
    },
  }
}
