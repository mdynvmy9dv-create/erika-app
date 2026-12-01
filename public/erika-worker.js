self.addEventListener("push", event => {
  let thread;
  try { thread = event.data?.json()?.thread; } catch {}
  const known = ["erika","bella","mia","group"].includes(thread) ? thread : "erika";
  event.waitUntil(self.registration.showNotification("Erika", {
    body: "You have a new message.",
    tag: "erika-new-message-"+known,
    icon: "/icon",
    data:{thread:known},
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const thread=event.notification.data?.thread;
  const path=["erika","bella","mia","group"].includes(thread) ? "/threads?chat="+thread : "/";
  event.waitUntil(clients.openWindow(path));
});
