// Offline support. Network first, so a new deploy shows up straight away;
// the saved copy is only used when there is no connection.
const CACHE = 'one-thing-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/config.js', 'js/model.js', 'js/store.js', 'js/update.js', 'js/version.js',
  'js/covers.js', 'js/persist/local.js', 'js/persist/cloud.js', 'js/importers/index.js', 'js/importers/csv.js', 'js/importers/zip.js',
  'js/ui/dom.js', 'js/ui/ink.js', 'js/ui/brands.js', 'js/views/focus.js', 'js/views/lists.js', 'js/views/ledger.js', 'js/views/dialogs.js',
  'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  const art = /^(upload\.wikimedia\.org|static\.tvmaze\.com|covers\.openlibrary\.org|archive\.org|s4\.anilist\.co|cdn\.myanimelist\.net|fonts\.(googleapis|gstatic)\.com)$/.test(url.hostname);
  if (!own && !art) return; // searches always go to the network
  e.respondWith(fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: own }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
