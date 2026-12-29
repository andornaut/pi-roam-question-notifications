import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import {
  BADGE_PATH,
  NOTIFICATION_ICON_PATH,
  SERVICE_WORKER_SOURCE,
  WORKER_SCOPE,
} from "../worker-script.ts";

const ORIGIN = "https://pi.example.test";
const REQUEST_INBOX = "/-/~inbox/request-1?app=pi.coding.app";

function assertInboxUrl(value: string, target = REQUEST_INBOX) {
  const opened = new URL(value);
  assert.equal(opened.origin, ORIGIN);
  assert.equal(opened.pathname, `${WORKER_SCOPE}open`);
  assert.equal(opened.searchParams.get("to"), target);
}

function assertInboxOpen(
  context: { readonly opened: string[] },
  target = REQUEST_INBOX,
) {
  assert.equal(context.opened.length, 1);
  assertInboxUrl(context.opened[0]!, target);
}

type Listener = (event: any) => void;

function worker(clients: any[] = []) {
  const listeners = new Map<string, Listener>();
  const shown: any[] = [];
  const opened: string[] = [];
  const lifecycle: string[] = [];
  const self = {
    location: { origin: "https://pi.example.test" },
    registration: {
      showNotification: async (...args: any[]) => {
        shown.push(args);
      },
    },
    skipWaiting: async () => {
      lifecycle.push("skipWaiting");
    },
    clients: {
      claim: async () => {
        lifecycle.push("claim");
      },
      matchAll: async () => clients,
      openWindow: async (url: string) => {
        opened.push(url);
      },
    },
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener);
    },
  };
  runInNewContext(SERVICE_WORKER_SOURCE, { self, URL });
  return { listeners, shown, opened, lifecycle };
}

async function dispatch(listener: Listener, event: any) {
  const waits: Promise<unknown>[] = [];
  listener({
    ...event,
    waitUntil: (promise: Promise<unknown>) => waits.push(promise),
  });
  await Promise.all(waits);
}

describe("question notification worker", () => {
  it("activates an updated worker without waiting", async () => {
    const context = worker();
    await dispatch(context.listeners.get("install")!, {});
    await dispatch(context.listeners.get("activate")!, {});
    assert.deepEqual(context.lifecycle, ["skipWaiting", "claim"]);
  });

  it("shows the encrypted payload as a notification", async () => {
    const context = worker();
    const push = context.listeners.get("push")!;
    await dispatch(push, {
      data: {
        json: () => ({
          title: "Pi Roam question",
          body: "A new question is waiting in your Inbox.",
          url: "/-/~inbox/request-1?app=pi.coding.app",
          tag: "request-1",
        }),
      },
    });
    assert.equal(context.shown.length, 1);
    assert.equal(context.shown[0][0], "Pi Roam question");
    assert.equal(
      context.shown[0][1].data.url,
      "/-/~inbox/request-1?app=pi.coding.app",
    );
    assert.equal(context.shown[0][1].tag, "request-1");
    assert.equal(context.shown[0][1].icon, NOTIFICATION_ICON_PATH);
    assert.equal(context.shown[0][1].badge, BADGE_PATH);
  });

  it("uses a generic notification when the payload is malformed", async () => {
    const context = worker();
    await dispatch(context.listeners.get("push")!, {
      data: {
        json: () => {
          throw new Error("malformed");
        },
      },
    });
    assert.equal(context.shown[0][0], "Pi Roam question");
    assert.equal(context.shown[0][1].data.url, "/-/~inbox?app=pi.coding.app");
  });

  it("opens an in-scope route to a same-origin Inbox", async () => {
    const context = worker();
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: REQUEST_INBOX },
      },
    });
    assertInboxOpen(context);
  });

  it("opens the Inbox when navigating an existing window is rejected", async () => {
    const client = {
      url: `${ORIGIN}/-/~inbox/old`,
      navigate: async () => {
        throw new TypeError("a different worker controls this client");
      },
      focus: async () => {
        assert.fail("a rejected navigation must not be focused");
      },
    };
    const context = worker([client]);
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: REQUEST_INBOX },
      },
    });
    assertInboxOpen(context);
  });

  it("opens the Inbox when a client URL is not absolute", async () => {
    const client = {
      url: "",
      navigate: async () => {
        throw new TypeError("a different worker controls this client");
      },
      focus: async () => {},
    };
    const context = worker([client]);
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: REQUEST_INBOX },
      },
    });
    assertInboxOpen(context);
  });

  it("contains a malformed click URL in the event wait", async () => {
    const context = worker();
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: "https://[invalid" },
      },
    });
    assert.deepEqual(context.opened, []);
  });

  it("does not open a cross-origin route", async () => {
    const context = worker();
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: "https://outside.example.test/" },
      },
    });
    assert.deepEqual(context.opened, []);
  });

  it("navigates and focuses an existing window", async () => {
    let navigated = "";
    let focused = false;
    const client = {
      url: "https://pi.example.test/~inbox/old",
      navigate: async (url: string) => {
        navigated = url;
        return client;
      },
      focus: async () => {
        focused = true;
      },
    };
    const context = worker([client]);
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: "/-/~inbox/request-1?app=pi.coding.app" },
      },
    });
    assertInboxUrl(navigated);
    assert.equal(focused, true);
    assert.deepEqual(context.opened, []);
  });
});
