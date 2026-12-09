// Offline cache. Pages: network first (so updates arrive). Files that never change
// (built assets, face models, Quran text, fonts): cache first. Database calls are never cached.
const VERSION = 'rf-v1'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png']

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('rf-v') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const LONG_LIVED = /\/(assets|models|litert|mediapipe|quran|fonts|icons)\//

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return   // Supabase, translations: straight to the network

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put('./index.html', copy)); return res })
        .catch(() => caches.match('./index.html')),
    )
    return
  }
  if (LONG_LIVED.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)) }
        return res
      })),
    )
  }
})
