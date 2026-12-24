// Keeps Near & Clear working with no internet. Raise VERSION whenever a file changes.
const VERSION = 'nearclear-v13';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'app.js', 'icons.js', 'unlock.js', 'codes.js', 'logic.js', 'store.js', 'sound.js', 'share.js', 'qr.js'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('nearclear-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// no-cache: always ask if there is a newer copy. Otherwise, just after an update, old and new files could mix and leave a blank page.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
