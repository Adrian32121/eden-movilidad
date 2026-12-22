/* Service Worker Web Push RFC 8292 / aes128gcm — Alertas de arribo <= 3 min */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Eden Movilidad · Unidad próxima',
    body: 'Tu unidad está por llegar a la parada en menos de 3 minutos.',
    routeId: '',
    routeCode: '',
    stopId: '',
    stopName: '',
    vehicleId: '',
    economicNumber: '',
    etaSeconds: 180,
    emittedAt: new Date().toISOString(),
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    } catch {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    }
  }

  const tag = payload.routeId ? `eden-arrival-${payload.routeId}` : 'eden-arrival-alert';
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag,
      renotify: true,
      requireInteraction: false,
      vibrate: [120, 60, 120],
      data: payload,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.postMessage({
            type: 'EDEN_PUSH_FOCUS_ROUTE',
            routeId: data.routeId,
            stopId: data.stopId,
            vehicleId: data.vehicleId,
            routeCode: data.routeCode,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        const query = data.routeId ? `/?route=${encodeURIComponent(data.routeId)}` : '/';
        return self.clients.openWindow(query);
      }
      return undefined;
    }),
  );
});
