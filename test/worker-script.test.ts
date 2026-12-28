import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import { SERVICE_WORKER_SOURCE } from "../worker-script.ts";

type Listener = (event: any) => void;

function worker(clients: any[] = []) {
  const listeners = new Map<string, Listener>();
  const shown: any[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: "https://pi.example.test" },
    registration: {
      showNotification: async (...args: any[]) => {
        shown.push(args);
      },
    },
    clients: {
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
  return { listeners, shown, opened };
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

  it("opens a same-origin Inbox route", async () => {
    const context = worker();
    await dispatch(context.listeners.get("notificationclick")!, {
      notification: {
        close: () => {},
        data: { url: "/-/~inbox/request-1?app=pi.coding.app" },
      },
    });
    assert.deepEqual(context.opened, [
      "https://pi.example.test/-/~inbox/request-1?app=pi.coding.app",
    ]);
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
    assert.equal(
      navigated,
      "https://pi.example.test/-/~inbox/request-1?app=pi.coding.app",
    );
    assert.equal(focused, true);
    assert.deepEqual(context.opened, []);
  });
});
