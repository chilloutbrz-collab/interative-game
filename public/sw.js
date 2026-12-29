self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Pronto para receber Web Push quando o back-end agendar notificacoes
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'ECOS', body: 'Nova mensagem recebida.' };
  event.waitUntil(
    self.registration.showNotification(data.title || 'ECOS', {
      body: data.body || '',
      vibrate: [200, 100, 200],
      data: { url: data.url || '/' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
