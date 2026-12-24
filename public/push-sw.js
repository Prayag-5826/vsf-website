self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  const d = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(d.title || 'VSF Panel', {
      body: d.body || '',
      icon: '/icon-192.png',
      tag: d.id,
      data: { url: d.url || '/admin' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
