// Service Worker Oficial e Isolado para Notificações Push de Vendas (iOS 16.4+ & Android)
self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "💰 Nova Venda Registrada!",
    body: "Uma nova venda acabou de entrar no sistema.",
    url: "/pedidos",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch (e) {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: "/icon-192.png",
    badge: "/favicon-smk.png",
    vibrate: [250, 100, 250, 100, 350],
    requireInteraction: true,
    tag: "smk-sale-" + Date.now(),
    renotify: true,
    data: {
      url: payload.url || "/pedidos",
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/pedidos";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
