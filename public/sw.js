// Caches the app shell only. API responses (personal data) are never cached.
const CACHE = 'shell-v1', FILES = ['./', 'style.css', 'app.js', 'remote.js', 'i18n.js', 'util.js', 'vendor/qrcode.js', 'vendor/jsqr.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
