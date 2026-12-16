// Service worker for /puerta. The build fills in VERSION and URLS (see astro.config.mjs).
const VERSION = '__VERSION__';
const URLS = __URLS__;
const PREFIX = 'eventito-door-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(URLS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Cache first: on a bad connection, waiting for the network is worse than a stale shell.
// API calls are POSTs, so they never go through here.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches
      .match(event.request, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true })
      .then((hit) => hit || fetch(event.request)),
  );
});
