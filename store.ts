// Versioned tables and encrypted-value lifecycle for question notifications.
import {
  awaitWithContext,
  type Context,
  EpochMs,
  epochOf,
  type FacetHost,
  invalid,
  json,
  PersonId,
  type PiRoamPrincipal,
  query,
  reportError,
  type RequestId,
  str,
  ThingId,
  until,
  untilAborted,
} from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
  Secrets,
  valueUnavailable,
  withSecret,
} from "@earendil-works/pi-roam/v1/server/secrets";

import {
  Contact,
  type PersonSnapshot,
  PublicKey,
  QuestionNotificationKeys,
  QuestionNotificationStore,
  SecretToken,
  SeenRequests,
  type Snapshot,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { questionNotificationsPlugin } from "./plugin.ts";
import { generateKeys } from "./push.ts";
import {
  normalizeContact,
  normalizeEndpoint,
  normalizeSeen,
  normalizeSubscription,
  subscriptionBytes,
  subscriptionFromBytes,
} from "./subscription.ts";

const METADATA_ID = "local";

const Metadata = questionNotificationsPlugin.table("metadata", {
  version: 1,
  columns: { id: str(), owner: ThingId },
  key: ["id"],
});

const PeopleRows = questionNotificationsPlugin.table("people", {
  version: 1,
  columns: {
    person: PersonId,
    contact: json(Contact, { version: 1 }),
    publicKey: json(PublicKey, { version: 1 }),
    privateToken: json(SecretToken, { version: 1 }),
    seen: json(SeenRequests, { version: 1 }),
  },
  key: ["person"],
});

const SubscriptionRows = questionNotificationsPlugin.table("subscriptions", {
  version: 1,
  columns: {
    createdAt: EpochMs,
    person: PersonId,
    token: str(),
  },
  key: ["token"],
  indexes: { by_person: ["person"] },
});

type StoredPerson = {
  readonly person: PersonId;
  readonly contact: string;
  readonly publicKey: string;
  readonly privateToken: string;
  readonly seen: RequestId[];
};

type StoredSubscription = {
  readonly createdAt: EpochMs;
  readonly person: PersonId;
  readonly token: string;
};

type ReadyPerson = PersonSnapshot & {
  readonly contact: string;
  readonly privateToken: string;
  readonly publicKey: string;
};

const EMPTY: Snapshot = { owner: null, people: [] };

export function serveQuestionNotificationStore(
  host: FacetHost<PiRoamPrincipal>,
): void {
  host.serve(QuestionNotificationStore, (_params, self) => {
    const metadata = self.table(Metadata);
    const peopleTable = self.table(PeopleRows);
    const subscriptionTable = self.table(SubscriptionRows);
    const secrets = self.get(Secrets, {});
    const ownerThing = self.get(OneThing, {
      kind: QuestionNotificationKeys.name,
    });
    const vault = self.get(OneThing, { kind: FileVaultKind.name });
    const state = self.writable<Snapshot>(EMPTY);
    const tails = new Map<PersonId, Promise<void>>();
    const ready = Promise.withResolvers<null>();
    let startupFailure: unknown;

    const readyNow = async (ctx: Context): Promise<void> => {
      await awaitWithContext(ready.promise, ctx);
      if (startupFailure !== undefined) {
        throw startupFailure;
      }
    };

    const ownerNow = (): ThingId => {
      const owner = state.value.owner;
      if (owner === null) {
        throw invalid("args", "question-notifications: store is not ready", {
          message: messages.message("notReady"),
        });
      }
      return owner;
    };

    const personState = (person: PersonId): PersonSnapshot | undefined =>
      state.value.people.find((row) => row.person === person);

    const readyPerson = (person: PersonId): ReadyPerson => {
      const row = personState(person);
      if (
        row === undefined ||
        row.contact === null ||
        row.privateToken === null ||
        row.publicKey === null
      ) {
        throw invalid(
          "args",
          "question-notifications: configure a contact first",
          { message: messages.message("contactFirst") },
        );
      }
      return row as ReadyPerson;
    };

    const replacePerson = (next: PersonSnapshot): void => {
      const owner = ownerNow();
      const present = state.value.people.some(
        (row) => row.person === next.person,
      );
      state.set({
        owner,
        people: present
          ? state.value.people.map((row) =>
              row.person === next.person ? next : row,
            )
          : [...state.value.people, next],
      });
    };

    const removePersonState = (person: PersonId): void => {
      state.set({
        owner: ownerNow(),
        people: state.value.people.filter((row) => row.person !== person),
      });
    };

    const rowOf = (person: ReadyPerson): StoredPerson => ({
      person: person.person,
      contact: person.contact,
      publicKey: person.publicKey,
      privateToken: person.privateToken,
      seen: person.seen,
    });

    const serial = <T>(
      person: PersonId,
      work: () => Promise<T>,
    ): Promise<T> => {
      const previous = tails.get(person) ?? Promise.resolve();
      const result = previous.catch(() => undefined).then(work);
      const tail = result.then(
        () => undefined,
        () => undefined,
      );
      tails.set(person, tail);
      void tail.finally(() => {
        if (tails.get(person) === tail) {
          tails.delete(person);
        }
      });
      return result;
    };

    const removeSubscriptionNow = async (
      owner: ThingId,
      person: PersonId,
      token: string,
      ctx: Context,
    ): Promise<void> => {
      await secrets.remove({ thing: owner, token }, ctx);
      await self.tx((tx) => {
        tx.delete(subscriptionTable, { token });
        return null;
      }, ctx);
      const current = personState(person);
      if (current !== undefined) {
        replacePerson({
          ...current,
          subscriptions: current.subscriptions.filter(
            (row) => row.token !== token,
          ),
        });
      }
    };

    const matchingTokens = async (
      owner: ThingId,
      person: ReadyPerson,
      endpoint: string,
      ctx: Context,
    ): Promise<string[]> => {
      const matches = await Promise.all(
        person.subscriptions.map(async ({ token }) => {
          try {
            const same = await withSecret(
              secrets,
              { thing: owner, token },
              (bytes) => subscriptionFromBytes(bytes).endpoint === endpoint,
              ctx,
            );
            return same ? token : null;
          } catch (error) {
            if (valueUnavailable(error)) {
              return null;
            }
            throw error;
          }
        }),
      );
      return matches.filter((token): token is string => token !== null);
    };

    self.onLive(async (ctx) => {
      try {
        const owner = await until(
          ownerThing.thing,
          (thing) => thing !== "",
          ctx,
        );
        await until(vault.thing, (thing) => thing !== "", ctx);
        const loaded = await self.tx(async (tx) => {
          const meta = await tx.get(metadata, { id: METADATA_ID });
          const people: StoredPerson[] = [];
          const subscriptions: StoredSubscription[] = [];
          for await (const row of tx.rows(peopleTable, query(PeopleRows))) {
            people.push(row);
          }
          for await (const row of tx.rows(
            subscriptionTable,
            query(SubscriptionRows),
          )) {
            subscriptions.push(row);
          }
          return { meta, people, subscriptions };
        }, ctx);
        if (loaded.meta?.owner !== owner) {
          await self.tx((tx) => {
            for (const row of loaded.people) {
              tx.delete(peopleTable, { person: row.person });
            }
            for (const row of loaded.subscriptions) {
              tx.delete(subscriptionTable, { token: row.token });
            }
            tx.put(metadata, { id: METADATA_ID, owner });
            return null;
          }, ctx);
          state.set(EMPTY);
          state.set({ owner, people: [] });
        } else {
          state.set({
            owner,
            people: loaded.people.map((row) => ({
              ...row,
              subscriptions: loaded.subscriptions
                .filter((subscription) => subscription.person === row.person)
                .map(({ createdAt, token }) => ({ createdAt, token })),
            })),
          });
          const tokens = state.value.people.flatMap((person) => [
            ...(person.privateToken === null ? [] : [person.privateToken]),
            ...person.subscriptions.map(({ token }) => token),
          ]);
          await secrets.keepOnly({ thing: owner, tokens }, ctx);
        }
      } catch (error) {
        startupFailure = error;
        reportError("question-notifications: store startup failed", error, ctx);
      } finally {
        ready.resolve(null);
      }
      await untilAborted(ctx);
    });

    return {
      snapshot: self.derive([state], ([snapshot]) => snapshot),
      configure: ({ contact, person }, ctx) =>
        serial(person, async () => {
          await readyNow(ctx);
          const owner = ownerNow();
          const normalized = normalizeContact(contact);
          const existing = personState(person);
          if (
            existing !== undefined &&
            existing.contact !== null &&
            existing.privateToken !== null &&
            existing.publicKey !== null
          ) {
            const ready = existing as ReadyPerson;
            const next = { ...ready, contact: normalized };
            await self.tx((tx) => {
              tx.put(peopleTable, rowOf(next));
              return null;
            }, ctx);
            replacePerson(next);
            return ready.publicKey;
          }
          const keys = generateKeys();
          const bytes = new TextEncoder().encode(keys.privateKey);
          let token: string;
          try {
            token = await secrets.put({ thing: owner, value: bytes }, ctx);
          } finally {
            bytes.fill(0);
          }
          const next: ReadyPerson = {
            person,
            contact: normalized,
            publicKey: keys.publicKey,
            privateToken: token,
            seen: [],
            subscriptions: [],
          };
          try {
            await self.tx((tx) => {
              tx.put(peopleTable, rowOf(next));
              return null;
            }, ctx);
          } catch (error) {
            await secrets.remove({ thing: owner, token }, ctx);
            throw error;
          }
          replacePerson(next);
          return keys.publicKey;
        }),
      subscribe: ({ person, seen, subscription }, ctx) =>
        serial(person, async () => {
          await readyNow(ctx);
          const owner = ownerNow();
          const existing = readyPerson(person);
          const normalized = normalizeSubscription(subscription);
          const duplicates = await matchingTokens(
            owner,
            existing,
            normalized.endpoint,
            ctx,
          );
          if (duplicates.length > 0) {
            return null;
          }
          const baseline =
            existing.subscriptions.length === 0
              ? normalizeSeen(seen)
              : existing.seen;
          const bytes = subscriptionBytes(normalized);
          let token: string;
          try {
            token = await secrets.put({ thing: owner, value: bytes }, ctx);
          } finally {
            bytes.fill(0);
          }
          const createdAt = epochOf(Date.now());
          try {
            await self.tx((tx) => {
              tx.put(subscriptionTable, {
                createdAt,
                person,
                token,
              });
              tx.put(peopleTable, rowOf({ ...existing, seen: baseline }));
              return null;
            }, ctx);
          } catch (error) {
            await secrets.remove({ thing: owner, token }, ctx);
            throw error;
          }
          replacePerson({
            ...existing,
            seen: baseline,
            subscriptions: [...existing.subscriptions, { createdAt, token }],
          });
          return null;
        }),
      unsubscribe: ({ endpoint, person }, ctx) =>
        serial(person, async () => {
          await readyNow(ctx);
          const owner = ownerNow();
          const existing = personState(person);
          if (existing === undefined) {
            return null;
          }
          const ready = readyPerson(person);
          const tokens = await matchingTokens(
            owner,
            ready,
            normalizeEndpoint(endpoint),
            ctx,
          );
          const removeAt = async (index: number): Promise<void> => {
            const token = tokens[index];
            if (token === undefined) {
              return undefined;
            }
            await removeSubscriptionNow(owner, person, token, ctx);
            return removeAt(index + 1);
          };
          await removeAt(0);
          return null;
        }),
      remove: ({ person }, ctx) =>
        serial(person, async () => {
          await readyNow(ctx);
          const owner = ownerNow();
          const existing = personState(person);
          if (existing === undefined) {
            return null;
          }
          const tokens = [
            ...existing.subscriptions.map(({ token }) => token),
            ...(existing.privateToken === null ? [] : [existing.privateToken]),
          ];
          await self.tx((tx) => {
            for (const { token } of existing.subscriptions) {
              tx.delete(subscriptionTable, { token });
            }
            tx.delete(peopleTable, { person });
            return null;
          }, ctx);
          removePersonState(person);
          try {
            await Promise.all(
              tokens.map((token) =>
                secrets.remove({ thing: owner, token }, ctx),
              ),
            );
          } catch {
            reportError(
              "question-notifications: a removed secret needs startup cleanup",
              new Error("Secret removal failed"),
              ctx,
            );
          }
          return null;
        }),
      markSeen: ({ person, seen }, ctx) =>
        serial(person, async () => {
          await readyNow(ctx);
          const existing = readyPerson(person);
          const normalized = normalizeSeen(seen);
          await self.tx((tx) => {
            tx.put(peopleTable, rowOf({ ...existing, seen: normalized }));
            return null;
          }, ctx);
          replacePerson({ ...existing, seen: normalized });
          return null;
        }),
      removeSubscription: ({ person, token }, ctx) =>
        serial(person, async () => {
          await readyNow(ctx);
          await removeSubscriptionNow(ownerNow(), person, token, ctx);
          return null;
        }),
    };
  });
}
