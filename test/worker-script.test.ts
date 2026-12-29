import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import { SERVICE_WORKER_SOURCE } from "../worker-script.ts";

const REQUEST_INBOX = "/-/~inbox/request-1?app=pi.coding.app";

type Listener = (event: any) => void;

function worker() {
  const listeners = new Map<string, Listener>();
  const shown: any[] = [];
  const self = {
    registration: {
      showNotification: async (...args: any[]) => {
        shown.push(args);
      },
    },
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener);
    },
  };
  runInNewContext(SERVICE_WORKER_SOURCE, { self });
  return { listeners, shown };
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
          url: REQUEST_INBOX,
          tag: "request-1",
        }),
      },
    });
    assert.equal(context.shown.length, 1);
    assert.equal(context.shown[0][0], "Pi Roam question");
    assert.equal(context.shown[0][1].data.url, REQUEST_INBOX);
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
});
