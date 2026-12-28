// Validation at the browser and secret-storage boundaries. Values are never included in refusals.
import { invalid, type RequestId } from "@earendil-works/pi-roam/v1";

import { MAX_SEEN_REQUESTS, type PushSubscriptionInput } from "./contract.ts";

const CONTACT = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function normalizeContact(contact: string): string {
  const normalized = contact.trim();
  if (!CONTACT.test(normalized)) {
    throw invalid("args", "question-notifications: invalid contact email");
  }
  return normalized;
}

export function contactSubject(contact: string): string {
  return `mailto:${normalizeContact(contact)}`;
}

export function normalizeEndpoint(endpoint: string): string {
  const normalized = endpoint.trim();
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    throw invalid("args", "question-notifications: invalid push endpoint");
  }
  if (
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    url.hash !== ""
  ) {
    throw invalid("args", "question-notifications: invalid push endpoint");
  }
  return normalized;
}

export function normalizeSubscription(
  input: PushSubscriptionInput,
): PushSubscriptionInput {
  const endpoint = normalizeEndpoint(input.endpoint);
  const auth = decodeKey(input.keys.auth, 16, "auth");
  const p256dh = decodeKey(input.keys.p256dh, 65, "p256dh");
  if (p256dh[0] !== 4) {
    throw invalid("args", "question-notifications: invalid p256dh key");
  }
  return {
    endpoint,
    ...(input.expirationTime === undefined
      ? {}
      : { expirationTime: input.expirationTime }),
    keys: {
      auth: auth.toString("base64url"),
      p256dh: p256dh.toString("base64url"),
    },
  };
}

export function subscriptionBytes(
  subscription: PushSubscriptionInput,
): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify(normalizeSubscription(subscription)),
  );
}

export function subscriptionFromBytes(
  bytes: Uint8Array,
): PushSubscriptionInput {
  try {
    return normalizeSubscription(
      JSON.parse(new TextDecoder().decode(bytes)) as PushSubscriptionInput,
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw invalid(
        "args",
        "question-notifications: invalid stored subscription",
      );
    }
    throw error;
  }
}

export function normalizeSeen(seen: readonly RequestId[]): RequestId[] {
  return [...new Set(seen)].slice(-MAX_SEEN_REQUESTS);
}

function decodeKey(value: string, bytes: number, name: string): Buffer {
  if (!BASE64URL.test(value)) {
    throw invalid("args", `question-notifications: invalid ${name} key`);
  }
  const decoded = Buffer.from(value, "base64url");
  if (decoded.length !== bytes || decoded.toString("base64url") !== value) {
    throw invalid("args", `question-notifications: invalid ${name} key`);
  }
  return decoded;
}
