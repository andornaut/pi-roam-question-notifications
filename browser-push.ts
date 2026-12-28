// Browser-only Push API helpers, kept separate from the view for focused tests.
import type { PushSubscriptionInput } from "./contract.ts";

export function applicationServerKey(
  publicKey: string,
): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(publicKey)) {
    throw new Error("Invalid VAPID public key");
  }
  const base64 = publicKey.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const decoded = Uint8Array.from(binary, (character) =>
    character.charCodeAt(0),
  );
  if (
    decoded.length !== 65 ||
    decoded[0] !== 4 ||
    encodeBase64Url(decoded) !== publicKey
  ) {
    throw new Error("Invalid VAPID public key");
  }
  const result = new Uint8Array(decoded.length);
  result.set(decoded);
  return result;
}

export function subscriptionInput(
  subscription: PushSubscription,
): PushSubscriptionInput {
  const json = subscription.toJSON();
  if (
    json.endpoint === undefined ||
    json.keys === undefined ||
    typeof json.keys.auth !== "string" ||
    typeof json.keys.p256dh !== "string"
  ) {
    throw new Error("Invalid push subscription");
  }
  return {
    endpoint: json.endpoint,
    ...(json.expirationTime === undefined || json.expirationTime === null
      ? {}
      : { expirationTime: json.expirationTime }),
    keys: {
      auth: json.keys.auth,
      p256dh: json.keys.p256dh,
    },
  };
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
