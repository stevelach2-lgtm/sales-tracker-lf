// Push only. This worker does not cache pages or deals.
self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (error) { payload = {}; }
  const title = payload.title || 'Flip Tracker';
  const options = {
    body: payload.body || '',
    icon: '/flip/apple-touch-icon.png',
    badge: '/flip/apple-touch-icon.png',
    data: { url: payload.url || '/flip/deals' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/flip/';
  event.waitUntil(self.clients.openWindow(url));
});
