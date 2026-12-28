import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { applicationServerKey, subscriptionInput } from "../browser-push.ts";

const PUBLIC_KEY = Buffer.concat([
  Buffer.from([4]),
  Buffer.alloc(64, 3),
]).toString("base64url");

describe("browser push helpers", () => {
  it("decodes a canonical VAPID public key", () => {
    const key = applicationServerKey(PUBLIC_KEY);
    assert.equal(key.length, 65);
    assert.equal(key[0], 4);
    assert.equal(Buffer.from(key).toString("base64url"), PUBLIC_KEY);
  });

  it("rejects an invalid public key", () => {
    assert.throws(() => applicationServerKey("AA"));
    assert.throws(() => applicationServerKey(`${PUBLIC_KEY}=`));
  });

  it("reads the browser subscription JSON", () => {
    const subscription = {
      toJSON: () => ({
        endpoint: "https://push.example.test/abc",
        expirationTime: null,
        keys: {
          auth: Buffer.alloc(16, 1).toString("base64url"),
          p256dh: PUBLIC_KEY,
        },
      }),
    } as unknown as PushSubscription;
    assert.deepEqual(subscriptionInput(subscription), {
      endpoint: "https://push.example.test/abc",
      keys: {
        auth: Buffer.alloc(16, 1).toString("base64url"),
        p256dh: PUBLIC_KEY,
      },
    });
  });

  it("rejects incomplete browser JSON", () => {
    const subscription = { toJSON: () => ({}) } as unknown as PushSubscription;
    assert.throws(() => subscriptionInput(subscription));
  });
});
