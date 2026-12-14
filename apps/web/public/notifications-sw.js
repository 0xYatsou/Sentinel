// Chargé par le service worker : un appui sur une notification ramène SENTINEL au premier plan.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pages) => {
      const page = pages[0];
      return page ? page.focus() : self.clients.openWindow('/');
    }),
  );
});
