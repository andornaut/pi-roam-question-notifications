// Server wiring for per-person settings, encrypted storage, Inbox watchers and the Push API worker.
import { readFile } from "node:fs/promises";

import { pluginFile } from "@earendil-works/chord/plugins";
import {
  allow,
  constant,
  defineFacet,
  deny,
  type FacetHost,
  forbidden,
  type PiRoamPrincipal,
  type RequestId,
  RequestInbox,
} from "@earendil-works/pi-roam/v1";
import { Http, thingServer } from "@earendil-works/pi-roam/v1/server";

import {
  QuestionNotificationKeys,
  QuestionNotifications,
  QuestionNotificationStore,
  type Snapshot,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { openTarget } from "./routes.ts";
import { serveQuestionNotificationStore } from "./store.ts";
import { serveQuestionNotificationWatchers } from "./watcher.ts";
import {
  BADGE_ASSET,
  BADGE_PATH,
  OPEN_PATH,
  SERVICE_WORKER_SOURCE,
  WORKER_PATH,
  WORKER_SCOPE,
} from "./worker-script.ts";

const DENIED = deny(
  "question-notifications: only people hold notification settings",
  messages.message("personRequired"),
);

export default defineFacet((host, self) => {
  thingServer(host, QuestionNotificationKeys, { implement: () => ({}) });
  serveQuestionNotificationStore(host);
  serveQuestionNotificationWatchers(host);
  serveSettings(host);

  const bytes = new TextEncoder().encode(SERVICE_WORKER_SOURCE);
  self.contribute(Http, {
    routes: {
      [`GET ${BADGE_PATH}`]: {
        public: true,
        handler: async () => {
          const bytes = await readFile(pluginFile(BADGE_ASSET));
          return {
            kind: "bytes",
            mime: "image/png",
            size: bytes.length,
            read: async (offset, length) =>
              bytes.subarray(offset, offset + length),
          };
        },
      },
      [`GET ${OPEN_PATH}`]: {
        public: true,
        handler: async (request) => {
          const target = openTarget(request.origin, request.query.get("to"));
          if (target === undefined) {
            return { kind: "error", status: 400 };
          }
          return { kind: "redirect", to: target };
        },
      },
      [`GET ${WORKER_PATH}`]: {
        public: true,
        handler: async () => ({
          kind: "bytes",
          mime: "text/javascript",
          size: bytes.length,
          headers: {
            "Cache-Control": "no-cache",
            "Service-Worker-Allowed": WORKER_SCOPE,
          },
          read: async (offset, length) => bytes.slice(offset, offset + length),
        }),
      },
    },
  });
});

function serveSettings(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(
    QuestionNotifications,
    (_params, principal, _admitted, self) => {
      if (principal.kind !== "person") {
        throw forbidden(
          "question-notifications: only people hold notification settings",
          { message: messages.message("personRequired") },
        );
      }
      const person = principal.person;
      const store = self.get(QuestionNotificationStore, {});
      const rowOf = (snapshot: Snapshot) =>
        snapshot.people.find((row) => row.person === person);
      return {
        contact: self.derive(
          [store.snapshot],
          ([snapshot]) => rowOf(snapshot)?.contact ?? null,
        ),
        enabled: self.derive(
          [store.snapshot],
          ([snapshot]) => (rowOf(snapshot)?.subscriptions.length ?? 0) > 0,
        ),
        publicKey: self.derive(
          [store.snapshot],
          ([snapshot]) => rowOf(snapshot)?.publicKey ?? null,
        ),
        subscriptions: self.derive(
          [store.snapshot],
          ([snapshot]) => rowOf(snapshot)?.subscriptions.length ?? 0,
        ),
        configure: ({ contact }, ctx) =>
          store.configure({ person, contact }, ctx),
        subscribe: async ({ subscription }, ctx) => {
          const inbox = await ctx.get(RequestInbox, {});
          const readPage = async (after?: RequestId): Promise<RequestId[]> => {
            const page = await inbox.actionablePage(
              { limit: 100, ...(after === undefined ? {} : { after }) },
              ctx,
            );
            const requests = page.rows.map((row) => row.request);
            if (page.next === undefined) {
              return requests;
            }
            return [...requests, ...(await readPage(page.next))];
          };
          await store.subscribe(
            { person, seen: await readPage(), subscription },
            ctx,
          );
          return null;
        },
        unsubscribe: ({ endpoint }, ctx) =>
          store.unsubscribe({ person, endpoint }, ctx),
        remove: (_args, ctx) => store.remove({ person }, ctx),
      };
    },
    {
      admit: (_params, principal) =>
        constant(principal.kind === "person" ? allow({}) : DENIED),
    },
  );
}
