// Website alerts. The push has no content, so nothing private is shown on the lock screen.
self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("Travel With Share", {
      body: "You have a new ride alert. Tap to open.",
      icon: "/apple-touch-icon.png",
      tag: "ride-alert",
      renotify: true,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((all) => (all.length ? all[0].focus() : self.clients.openWindow("/requests"))),
  );
});
