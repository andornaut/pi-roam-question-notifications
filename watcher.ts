// Person-consented Inbox watchers and Web Push delivery.
import {
  type Context,
  contribute,
  type Ctx,
  type FacetHost,
  type PersonId,
  type PiRoamPrincipal,
  type Reference,
  reportError,
  type RequestId,
  RequestInbox,
  type RequestView,
  untilAborted,
  withCancel,
} from "@earendil-works/pi-roam/v1";
import { People, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import {
  Secrets,
  valueUnavailable,
  withSecret,
} from "@earendil-works/pi-roam/v1/server/secrets";

import { type PersonSnapshot, QuestionNotificationStore } from "./contract.ts";
import { questionNotificationsPlugin } from "./plugin.ts";
import { deliver, questionPayload, statusCodeOf } from "./push.ts";
import {
  contactSubject,
  normalizeSeen,
  subscriptionFromBytes,
} from "./subscription.ts";

type ReadyPerson = PersonSnapshot & {
  readonly contact: string;
  readonly privateToken: string;
  readonly publicKey: string;
};

type Active = {
  readonly cancel: () => void;
  readonly done: Promise<void>;
};

const RETRY_MS = 5000;

export function serveQuestionNotificationWatchers(
  host: FacetHost<PiRoamPrincipal>,
): void {
  contribute(host, questionNotificationsPlugin.id("watchers"), (self) => {
    const store = self.get(QuestionNotificationStore, {});
    const secrets = self.get(Secrets, {});
    const people = self.get(People, {});
    const runtime = self.registry(ServerRuntime);

    self.onLive(async (live) => {
      const watched = await store.snapshot.watch(live);
      let current = watched.value;
      const active = new Map<PersonId, Active>();
      const retrying = new Set<PersonId>();
      const timers = new Set<ReturnType<typeof setTimeout>>();
      let tail = Promise.resolve();

      const report = (message: string): void => {
        reportError(
          message,
          new Error("Question notification watcher failed"),
          live,
        );
      };

      const stop = (person: PersonId): void => {
        const entry = active.get(person);
        if (entry === undefined) {
          return;
        }
        active.delete(person);
        entry.cancel();
      };

      const schedule = (): void => {
        tail = tail.then(reconcile).catch(() => {
          report("question-notifications: watcher reconciliation failed");
        });
      };

      const start = async (person: PersonId): Promise<void> => {
        const named = await people.named({ person }, live);
        if (named === null) {
          await store.remove({ person }, live);
          return;
        }
        const scope = withCancel(live);
        const principal: PiRoamPrincipal = {
          kind: "person",
          person,
          name: named.name,
        };
        const done = runtime.value.host
          .root(
            (ctx) => watchPerson(ctx, person, scope.context),
            scope.context,
            { principal },
          )
          .catch(() => {
            if (active.get(person)?.done !== done) {
              return;
            }
            active.delete(person);
            retrying.add(person);
            const timer = setTimeout(() => {
              timers.delete(timer);
              retrying.delete(person);
              schedule();
            }, RETRY_MS);
            timers.add(timer);
            report("question-notifications: an Inbox watcher stopped");
          });
        active.set(person, { cancel: scope.cancel, done });
      };

      const reconcile = async (): Promise<void> => {
        const desired = new Set(
          current.people
            .filter(
              (row) =>
                current.owner !== null &&
                row.contact !== null &&
                row.privateToken !== null &&
                row.publicKey !== null &&
                row.subscriptions.length > 0,
            )
            .map((row) => row.person),
        );
        for (const person of [...active.keys()]) {
          if (!desired.has(person)) {
            stop(person);
          }
        }
        await Promise.all(
          [...desired]
            .filter((person) => !active.has(person) && !retrying.has(person))
            .map((person) => start(person)),
        );
      };

      const readAndSend = async (
        ctx: Ctx<PiRoamPrincipal>,
        inbox: Reference<typeof RequestInbox>,
        person: PersonId,
      ): Promise<void> => {
        const owner = current.owner;
        const row = current.people.find((each) => each.person === person);
        if (
          owner === null ||
          row === undefined ||
          row.contact === null ||
          row.privateToken === null ||
          row.publicKey === null
        ) {
          return;
        }
        const ready = row as ReadyPerson;
        const readPage = async (
          after?: RequestId,
        ): Promise<readonly RequestView[]> => {
          const page = await inbox.actionablePage(
            { limit: 100, ...(after === undefined ? {} : { after }) },
            ctx,
          );
          if (page.next === undefined) {
            return page.rows;
          }
          return [...page.rows, ...(await readPage(page.next))];
        };
        const rows = await readPage();
        const seen = new Set(ready.seen);
        const fresh = rows.filter((row) => !seen.has(row.request));
        await store.markSeen(
          {
            person,
            seen: normalizeSeen([
              ...ready.seen,
              ...rows.map((row) => row.request),
            ]),
          },
          ctx,
        );

        const deliverTo = async (
          token: string,
          request: RequestId,
        ): Promise<void> => {
          if (ctx.abortSignal?.aborted === true) {
            return;
          }
          try {
            const status = await withSecret(
              secrets,
              { thing: owner, token: ready.privateToken },
              (privateBytes) =>
                withSecret(
                  secrets,
                  { thing: owner, token },
                  (subscriptionBytes) =>
                    deliver(
                      subscriptionFromBytes(subscriptionBytes),
                      questionPayload(request),
                      {
                        subject: contactSubject(ready.contact),
                        publicKey: ready.publicKey,
                        privateKey: new TextDecoder().decode(privateBytes),
                      },
                    ),
                  ctx,
                ),
              ctx,
            );
            if (status === 404 || status === 410) {
              await store.removeSubscription({ person, token }, ctx);
            }
          } catch (error) {
            const status = statusCodeOf(error);
            if (valueUnavailable(error) || status === 404 || status === 410) {
              await store.removeSubscription({ person, token }, ctx);
              return;
            }
            reportError(
              `question-notifications: push delivery failed with status ${
                status === undefined ? "unknown" : status
              }`,
              new Error("Push service request failed"),
              ctx,
            );
          }
        };

        const sendAt = async (index: number): Promise<void> => {
          const row = fresh[index];
          if (row === undefined) {
            return undefined;
          }
          await Promise.all(
            ready.subscriptions.map(({ token }) =>
              deliverTo(token, row.request),
            ),
          );
          return sendAt(index + 1);
        };
        await sendAt(0);
      };

      const watchPerson = async (
        ctx: Ctx<PiRoamPrincipal>,
        person: PersonId,
        context: Context,
      ): Promise<void> => {
        const inbox = await ctx.get(RequestInbox, {});
        const revision = await inbox.revision.watch(ctx);
        let readTail = Promise.resolve();
        const scheduleRead = (): void => {
          readTail = readTail
            .then(() => readAndSend(ctx, inbox, person))
            .catch(() => {
              if (context.abortSignal?.aborted !== true) {
                report("question-notifications: an Inbox read failed");
              }
            });
        };
        revision.start(async (call) => {
          if (call.kind === "value") {
            scheduleRead();
          } else {
            report("question-notifications: an Inbox revision failed");
          }
        });
        scheduleRead();
        try {
          await untilAborted(context);
        } finally {
          await readTail;
          await revision.stop();
        }
      };

      watched.start(async (call) => {
        if (call.kind === "value") {
          current = call.value;
          schedule();
        } else {
          report("question-notifications: the subscription snapshot failed");
        }
      });
      schedule();
      try {
        await untilAborted(live);
      } finally {
        const running = [...active.values()];
        for (const timer of timers) {
          clearTimeout(timer);
        }
        for (const person of [...active.keys()]) {
          stop(person);
        }
        await tail;
        await Promise.all(running.map(({ done }) => done));
        await watched.stop();
      }
    });
  });
}
