/* OHARA service worker: shows push notifications sent by the backend (reminders, alerts, "ring now"). */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'OHARA', body: event.data ? event.data.text() : '' };
  }
  const { title = 'OHARA', body = '', tag, url = '/', data = {} } = payload;

  event.waitUntil(
    (async () => {
      // If OHARA is open, let the page ring the reminder full-screen.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of windows) w.postMessage({ type: 'ohara-push', title, body, data });
      await self.registration.showNotification(title, {
        body,
        tag,
        data: { url, ...data },
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        requireInteraction: Boolean(data.reminderId),
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).pathname.startsWith(url));
      if (open) return open.focus();
      return self.clients.openWindow(url);
    })(),
  );
});
