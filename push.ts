// The only module that talks to a push service. Tests stage a replacement for this module.
import type { RequestId } from "@earendil-works/pi-roam/v1";
import { generateVAPIDKeys, sendNotification } from "web-push";

import type { PushSubscriptionInput } from "./contract.ts";
import { inboxPath } from "./routes.ts";

export type VapidKeys = {
  readonly publicKey: string;
  readonly privateKey: string;
};

export type VapidDetails = {
  readonly subject: string;
  readonly publicKey: string;
  readonly privateKey: string;
};

export type NotificationPayload = {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly tag: string;
};

export function generateKeys(): VapidKeys {
  return generateVAPIDKeys();
}

export function questionPayload(request: RequestId): NotificationPayload {
  return {
    title: "Pi Roam question",
    body: "A new question is waiting in your Inbox.",
    url: inboxPath(request),
    tag: request,
  };
}

export async function deliver(
  subscription: PushSubscriptionInput,
  payload: NotificationPayload,
  vapidDetails: VapidDetails,
): Promise<number> {
  const result = await sendNotification(subscription, JSON.stringify(payload), {
    TTL: 24 * 60 * 60,
    timeout: 10_000,
    urgency: "high",
    vapidDetails,
  });
  return result.statusCode;
}

export function statusCodeOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) {
    return undefined;
  }
  const status = error.statusCode;
  return typeof status === "number" && Number.isInteger(status)
    ? status
    : undefined;
}
