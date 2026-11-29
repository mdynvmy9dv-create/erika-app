self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("Erika", {
    body: "You have a new message.",
    tag: "erika-new-message",
    icon: "/icon",
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/"));
});
