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
