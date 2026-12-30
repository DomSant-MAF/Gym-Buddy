// Change VERSION whenever any file below changes, or phones will keep the old app.
const VERSION = '1';
const PREFIX = 'gym-buddy-';
const FILES = ['./', 'index.html', 'styles.css', 'js/app.js', 'js/logic.js', 'js/exercises.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(PREFIX + VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
// Only this app's old caches are removed: other apps can share the same web address.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== PREFIX + VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// The saved copy always wins, so a weak signal never slows the app down.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(PREFIX + VERSION).then(async c =>
    (await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
