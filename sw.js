// Near & Clear has moved to near-and-clear.pages.dev. This only removes the old saved copy of the app. Clocks people set up are not touched.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('nearclear-')).map(k => caches.delete(k)))).then(() => self.registration.unregister())));
