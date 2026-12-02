// Offline-Cache für jnotes: App-Dateien werden beim ersten Besuch gespeichert,
// danach gilt: Netzwerk zuerst (damit Updates ankommen), bei Offline aus dem Cache.
const CACHE = 'jnotes-v5';
const FILES = [
  './', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-180.png',
  './css/app.css',
  './js/main.js', './js/util.js', './js/store.js', './js/items.js', './js/templates.js', './js/engine.js', './js/tools.js',
  './js/editor.js', './js/library.js', './js/export.js', './js/pdfimport.js', './js/settings.js', './js/recognize.js',
  './vendor/perfect-freehand.js', './vendor/jspdf.umd.min.js',
  './fonts/figtree-latin-400-normal.woff2', './fonts/figtree-latin-500-normal.woff2', './fonts/figtree-latin-600-normal.woff2',
  './fonts/figtree-latin-700-normal.woff2', './fonts/caveat-latin-400-normal.woff2', './fonts/caveat-latin-600-normal.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
