// Opened without internet, the site says so instead of the browser's own error page.
const KEPT = 'offline-1';
self.addEventListener('install', event => event.waitUntil(caches.open(KEPT).then(c => c.add(new Request('offline.html', { cache: 'reload' }))).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n !== KEPT).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate') event.respondWith(fetch(event.request).catch(async () => await caches.match('offline.html') || Response.error()));
});

// Shows the reminders the server sends, even when the site is closed.
self.addEventListener('push', event => {
  let note = {};
  try { note = event.data.json(); } catch {}
  const tag = note.tag || 'eru';
  // renotify: a reminder that replaces yesterday's, still on the screen, rings again.
  event.waitUntil(self.registration.showNotification(note.title || 'Egyptian Russian University', { body: note.body || '', tag, renotify: true, vibrate: [200, 100, 200], icon: 'icon-192.png', badge: 'badge.png', data: './' }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(open => open[0] ? open[0].focus() : self.clients.openWindow('./')));
});
