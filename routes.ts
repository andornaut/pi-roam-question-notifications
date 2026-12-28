// Complete addresses for the Coding Inbox, shared by the server payload and the Push API worker.
import type { RequestId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";

export function inboxPath(request?: RequestId): string {
  const piece =
    request === undefined ? "~inbox" : `~inbox/${encodeURIComponent(request)}`;
  return `/-/${piece}?app=${CodingApp}`;
}

export const INBOX_PATH = inboxPath();
