import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import {
  PI_ROAM_BADGE,
  SERVICE_WORKER_SOURCE,
  TRANSPARENT_ICON,
  WORKER_PATH,
  workerRegistrationPath,
} from "../worker-script.ts";

const REQUEST_INBOX = "/-/~inbox/request-1?app=pi.coding.app";
const ORIGIN = "https://pi.example";
const REQUEST_INBOX_URL = `${ORIGIN}${REQUEST_INBOX}`;
const GENERIC_INBOX_URL = `${ORIGIN}/-/~inbox?app=pi.coding.app`;

type Listener = (event: any) => void;

function worker() {
  const listeners = new Map<string, Listener>();
  const shown: any[] = [];
  const opened: string[] = [];
  let resolveOpen: (() => void) | undefined;
  const self = {
    location: { origin: ORIGIN },
    clients: {
      openWindow: (url: string) => {
        opened.push(url);
        return new Promise<void>((resolve) => {
          resolveOpen = () => resolve();
        });
      },
    },
    registration: {
      showNotification: async (...args: any[]) => {
        shown.push(args);
      },
    },
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener);
    },
  };
  runInNewContext(SERVICE_WORKER_SOURCE, { self, URL });
  return { listeners, shown, opened, finishOpen: () => resolveOpen?.() };
}

function dispatchSync(listener: Listener, event: any) {
  const waits: Promise<unknown>[] = [];
  listener({
    ...event,
    waitUntil: (promise: Promise<unknown>) => waits.push(promise),
  });
  return waits;
}

async function dispatch(listener: Listener, event: any) {
  await Promise.all(dispatchSync(listener, event));
}

function clickEvent(data?: any) {
  let closed = false;
  return {
    event: {
      notification: {
        data,
        close: () => {
          closed = true;
        },
      },
    },
    closed: () => closed,
  };
}

describe("question notification worker", () => {
  it("changes the registration URL only when the script changes", async () => {
    const path = await workerRegistrationPath(SERVICE_WORKER_SOURCE);
    const hash = createHash("sha256")
      .update(SERVICE_WORKER_SOURCE)
      .digest("hex");
    assert.equal(path, `${WORKER_PATH}?v=${hash}`);
    const changed = `${SERVICE_WORKER_SOURCE}\n`;
    assert.notEqual(await workerRegistrationPath(changed), path);
  });

  it("shows the encrypted payload as a notification", async () => {
    const context = worker();
    const push = context.listeners.get("push")!;
    await dispatch(push, {
      data: {
        json: () => ({
          title: "Pi Roam question",
          body: "A new question is waiting in your Inbox.",
          url: REQUEST_INBOX,
          tag: "request-1",
        }),
      },
    });
    assert.equal(context.shown.length, 1);
    assert.equal(context.shown[0][0], "Pi Roam question");
    const options = context.shown[0][1];
    assert.equal(options.data.url, REQUEST_INBOX);
    assert.equal(options.tag, "request-1");
    assert.equal(options.icon, TRANSPARENT_ICON);
    assert.match(options.icon, /^data:image\/png;base64,/);
    assert.equal(options.badge, PI_ROAM_BADGE);
    assert.match(options.badge, /^data:image\/png;base64,/);
    assert.equal(options.image, undefined);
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

  it("opens the exact absolute request Inbox URL directly", async () => {
    const context = worker();
    const click = context.listeners.get("notificationclick")!;
    const { closed, event } = clickEvent({ url: REQUEST_INBOX });
    const waits = dispatchSync(click, event);
    assert.equal(closed(), true);
    assert.deepEqual(context.opened, [REQUEST_INBOX_URL]);
    assert.equal(waits.length, 1);
    context.finishOpen();
    await Promise.all(waits);
  });

  it("calls openWindow synchronously before its promise resolves", async () => {
    const context = worker();
    const click = context.listeners.get("notificationclick")!;
    const { event } = clickEvent({ url: REQUEST_INBOX });
    const waits = dispatchSync(click, event);
    assert.deepEqual(context.opened, [REQUEST_INBOX_URL]);
    assert.equal(waits.length, 1);
    context.finishOpen();
    await Promise.all(waits);
  });

  it("uses the generic Inbox for missing or malformed click data", async () => {
    await Promise.all(
      [undefined, null, {}, { url: 42 }, "malformed"].map((data) => {
        const context = worker();
        const click = context.listeners.get("notificationclick")!;
        const { closed, event } = clickEvent(data);
        const waits = dispatchSync(click, event);
        assert.equal(closed(), true);
        assert.deepEqual(context.opened, [GENERIC_INBOX_URL]);
        assert.equal(waits.length, 1);
        context.finishOpen();
        return Promise.all(waits);
      }),
    );
  });

  it("does not open an invalid click URL", () => {
    const context = worker();
    const click = context.listeners.get("notificationclick")!;
    const { closed, event } = clickEvent({ url: "https://[" });
    const waits = dispatchSync(click, event);
    assert.equal(closed(), true);
    assert.deepEqual(context.opened, []);
    assert.equal(waits.length, 0);
  });

  it("does not open a cross-origin click URL", () => {
    const context = worker();
    const click = context.listeners.get("notificationclick")!;
    const { closed, event } = clickEvent({
      url: "https://other.example/-/~inbox/request-1?app=pi.coding.app",
    });
    const waits = dispatchSync(click, event);
    assert.equal(closed(), true);
    assert.deepEqual(context.opened, []);
    assert.equal(waits.length, 0);
  });
});
