// Complete addresses for the Coding Inbox, shared by the server payload and the Push API worker.
import type { RequestId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";

export function inboxPath(request?: RequestId): string {
  const piece =
    request === undefined ? "~inbox" : `~inbox/${encodeURIComponent(request)}`;
  return `/-/${piece}?app=${CodingApp}`;
}

export const INBOX_PATH = inboxPath();

// A same-origin path for the open redirect, or undefined for an invalid target.
export function openTarget(
  origin: string,
  value: string | null,
): string | undefined {
  if (value === null) {
    return undefined;
  }
  try {
    const base = new URL(origin);
    const target = new URL(value, base);
    if (target.origin !== base.origin) {
      return undefined;
    }
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return undefined;
  }
}
