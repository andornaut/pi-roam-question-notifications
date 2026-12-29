// The dedicated Push API worker. Its narrow scope leaves Pi Roam's offline worker untouched.
import { questionNotificationsPlugin } from "./plugin.ts";
import { INBOX_PATH } from "./routes.ts";

export const WORKER_PATH = questionNotificationsPlugin.route("sw.js");
export const WORKER_SCOPE = questionNotificationsPlugin.route("");

// Chrome on Android generates a large monogram when icon is missing, regardless of badge.
export const TRANSPARENT_ICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";

export async function workerRegistrationPath(source: string): Promise<string> {
  const bytes = new TextEncoder().encode(source);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const version = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${WORKER_PATH}?v=${version}`;
}

export const SERVICE_WORKER_SOURCE = `const INBOX_URL = ${JSON.stringify(INBOX_PATH)};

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
    icon: ${JSON.stringify(TRANSPARENT_ICON)},
    tag,
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target;
  try {
    const data = event.notification.data;
    const url = typeof data?.url === "string" ? data.url : INBOX_URL;
    target = new URL(url, self.location.origin);
  } catch {
    return;
  }
  if (target.origin !== self.location.origin) {
    return;
  }
  event.waitUntil(self.clients.openWindow(target.href));
});
`;
