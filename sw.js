// __BUILD_ID__ is substituted by the Pages deploy workflow, so every deploy
// gets its own cache and the activate handler drops the previous one. Without
// this a stale cached copy can survive a deploy and make it look like the
// deploy never landed.
const CACHE_NAME = 'etch-__BUILD_ID__';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon.svg'
];
// Third-party asset: must match the CDN URL loaded by index.html. Cached
// opportunistically because addAll() rejects as a whole if any single
// request fails, which would abort the entire service worker install.
const OPTIONAL_ASSETS = [
  'https://unpkg.com/heic-to@1.6.5/dist/iife/heic-to.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(c =>
      c.addAll(ASSETS).then(() =>
        Promise.all(OPTIONAL_ASSETS.map(url => c.add(url).catch(() => {})))
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  // The HEIC library is pinned to a version, so a copy never goes stale:
  // cache first. Fetched with CORS rather than as the script tag asks, which
  // would be opaque, so a CDN error can be told apart and kept out - and
  // cached on first use, should the install-time copy have failed.
  if (OPTIONAL_ASSETS.includes(e.request.url)) {
    e.respondWith(caches.match(e.request.url).then(hit => hit ||
      fetch(e.request.url, { mode: 'cors' }).then(r => {
        if (r.ok) {
          const clone = r.clone();
          // Held open until stored: an idle worker is stopped, and a 3MB
          // copy still being written would be lost with it.
          e.waitUntil(caches.open(CACHE_NAME).then(c => c.put(e.request.url, clone)));
        }
        return r;
      // Without CORS headers the fetch above fails where the script tag's own
      // request would not: fall back to that, uncached.
      }).catch(() => fetch(e.request))));
    return;
  }
  e.respondWith(
    fetch(e.request).then(r => {
      // Only what is worth serving offline. An error page kept here replaced
      // the good copy, so a moment's outage broke the app offline until the
      // next deploy; and the About box's ?nocache= check stored a fresh copy
      // of the page each time it was opened.
      const keep = e.request.method === 'GET' && r.ok &&
        !e.request.url.includes('nocache=');
      if (keep) {
        const clone = r.clone();
        // Held open until stored, as above.
        e.waitUntil(caches.open(CACHE_NAME).then(c => c.put(e.request, clone)));
      }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
