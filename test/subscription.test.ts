import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { RequestId } from "@earendil-works/pi-roam/v1";

import type { PushSubscriptionInput } from "../contract.ts";
import { questionPayload, statusCodeOf } from "../push.ts";
import {
  contactSubject,
  normalizeContact,
  normalizeEndpoint,
  normalizeSeen,
  normalizeSubscription,
  subscriptionBytes,
  subscriptionFromBytes,
} from "../subscription.ts";

const AUTH = Buffer.alloc(16, 1).toString("base64url");
const P256DH = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 2)]).toString(
  "base64url",
);
const ENDPOINT = "https://push.example.test/subscription/abc";

function subscription(endpoint = ENDPOINT): PushSubscriptionInput {
  return { endpoint, keys: { auth: AUTH, p256dh: P256DH } };
}

describe("subscription validation", () => {
  it("normalizes a valid subscription and round-trips its encrypted bytes", () => {
    const normalized = normalizeSubscription(subscription(`  ${ENDPOINT}  `));
    assert.equal(normalized.endpoint, ENDPOINT);
    assert.deepEqual(
      subscriptionFromBytes(subscriptionBytes(normalized)),
      normalized,
    );
  });

  it("rejects insecure or non-canonical endpoints and keys", () => {
    assert.throws(() => normalizeEndpoint("http://push.example.test/abc"));
    assert.throws(() =>
      normalizeEndpoint("https://user@push.example.test/abc"),
    );
    assert.throws(() =>
      normalizeEndpoint("https://push.example.test/abc#fragment"),
    );
    assert.throws(() =>
      normalizeSubscription({
        endpoint: ENDPOINT,
        keys: { auth: "AA", p256dh: P256DH },
      }),
    );
    assert.throws(() =>
      normalizeSubscription({
        endpoint: ENDPOINT,
        keys: { auth: AUTH, p256dh: Buffer.alloc(65, 2).toString("base64url") },
      }),
    );
    assert.throws(() =>
      normalizeSubscription({
        endpoint: ENDPOINT,
        keys: { auth: `${AUTH}=`, p256dh: P256DH },
      }),
    );
  });

  it("validates contact email and builds the VAPID subject", () => {
    assert.equal(
      normalizeContact("  owner@example.test  "),
      "owner@example.test",
    );
    assert.equal(
      contactSubject("owner@example.test"),
      "mailto:owner@example.test",
    );
    assert.throws(() => normalizeContact("not-an-email"));
  });

  it("deduplicates and bounds seen request ids", () => {
    const ids = Array.from({ length: 1005 }, (_, index) =>
      String(index),
    ) as RequestId[];
    const seen = normalizeSeen([...ids, ids[0]!]);
    assert.equal(seen.length, 1000);
    assert.equal(seen[0], "5");
    assert.equal(seen.at(-1), "1004");
  });
});

describe("push payloads and statuses", () => {
  it("uses generic text and an encoded Inbox route", () => {
    const request = "request/one" as RequestId;
    assert.deepEqual(questionPayload(request), {
      title: "Pi Roam question",
      body: "A new question is waiting in your Inbox.",
      url: "/-/~inbox/request%2Fone?app=pi.coding.app",
      tag: request,
    });
  });

  it("reads only numeric status codes", () => {
    assert.equal(statusCodeOf({ statusCode: 410 }), 410);
    assert.equal(statusCodeOf({ statusCode: "410" }), undefined);
    assert.equal(statusCodeOf(new Error("failed")), undefined);
  });
});
