self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  const d = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(d.title || 'VSF Panel', {
      body: d.body || '',
      icon: '/icon-192.png',
      badge: '/badge-96.png', // small white mark in the Android status bar
      tag: d.id,
      timestamp: d.created_at ? Date.parse(d.created_at) || Date.now() : Date.now(),
      requireInteraction: true, // on desktop, stays until you act on it
      vibrate: [200, 100, 200],
      actions: [
        { action: 'open', title: 'Open panel' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
      data: { url: d.url || '/admin' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
