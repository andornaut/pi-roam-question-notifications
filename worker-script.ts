// The dedicated Push API worker. Its narrow scope leaves Pi Roam's offline worker untouched.
import { questionNotificationsPlugin } from "./plugin.ts";
import { INBOX_PATH } from "./routes.ts";

export const WORKER_PATH = questionNotificationsPlugin.route("sw.js");
export const WORKER_SCOPE = questionNotificationsPlugin.route("");
export const OPEN_PATH = questionNotificationsPlugin.route("open");
export const NOTIFICATION_ICON_PATH = "/icons/icon-192.png";
export const BADGE_ASSET = "notification-badge.png";
export const BADGE_PATH = questionNotificationsPlugin.route(BADGE_ASSET);

export const SERVICE_WORKER_SOURCE = `const INBOX_URL = ${JSON.stringify(INBOX_PATH)};
const OPEN_URL = ${JSON.stringify(OPEN_PATH)};
const ICON_URL = ${JSON.stringify(NOTIFICATION_ICON_PATH)};
const BADGE_URL = ${JSON.stringify(BADGE_PATH)};

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title.slice(0, 80) : "Pi Roam question";
  const body = typeof data.body === "string" ? data.body.slice(0, 200) : "A new question is waiting.";
  const url = typeof data.url === "string" ? data.url : INBOX_URL;
  const tag = typeof data.tag === "string" ? data.tag.slice(0, 100) : "pi-roam-question";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: ICON_URL,
    badge: BADGE_URL,
    tag,
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const data = event.notification.data || {};
    let target;
    try {
      target = new URL(typeof data.url === "string" ? data.url : INBOX_URL, self.location.origin);
    } catch {
      return;
    }
    if (target.origin !== self.location.origin) return;
    const open = new URL(OPEN_URL, self.location.origin);
    open.searchParams.set("to", target.pathname + target.search + target.hash);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      let url;
      try {
        url = new URL(client.url);
      } catch {
        continue;
      }
      if (url.origin !== target.origin) continue;
      if (url.href === target.href) {
        try {
          return await client.focus();
        } catch {}
      }
      try {
        const navigated = await client.navigate(open.href);
        if (navigated) return await navigated.focus();
      } catch {}
    }
    return self.clients.openWindow(open.href);
  })());
});
`;
