import "./os-user.ts";

import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  awaitWithContext,
  BACKGROUND_CONTEXT as context,
  type Ctx,
  type PiRoamPrincipal,
  Question,
  type RequestId,
  until,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import {
  owner as machineOwner,
  type PagePerson,
  person,
  type TestServer,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";

import {
  type PushSubscriptionInput,
  QuestionNotifications,
  QuestionNotificationStore,
  type Snapshot,
} from "../contract.ts";
import { inboxPath } from "../routes.ts";
import { subscriptionFromBytes } from "../subscription.ts";
import { BADGE_ASSET, BADGE_PATH, OPEN_PATH } from "../worker-script.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const KEY = Symbol.for("andornaut.question-notifications.test");
const AUTH = Buffer.alloc(16, 1).toString("base64url");
const P256DH = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 2)]).toString(
  "base64url",
);
const ENDPOINT = "https://push.example.test/owner";

const MOCK_SOURCE = [
  'const KEY = Symbol.for("andornaut.question-notifications.test");',
  "const state = () => globalThis[KEY];",
  "export function generateKeys() {",
  "  const current = state();",
  "  current.generated += 1;",
  '  return { publicKey: "public-" + current.generated,',
  '    privateKey: "private-" + current.generated };',
  "}",
  "export function questionPayload(request) {",
  '  return { title: "Pi Roam question",',
  '    body: "A new question is waiting in your Inbox.",',
  '    url: "/-/~inbox/" + encodeURIComponent(request) + "?app=pi.coding.app",',
  "    tag: request };",
  "}",
  "export async function deliver(subscription, payload, vapidDetails) {",
  "  const current = state();",
  "  if (current.failure !== undefined) throw current.failure;",
  "  current.calls.push({ subscription, payload, vapidDetails });",
  "  for (const resolve of current.waiters.splice(0)) resolve();",
  "  return 201;",
  "}",
  "export function statusCodeOf(error) {",
  '  return typeof error === "object" && error !== null &&',
  '    typeof error.statusCode === "number" ? error.statusCode : undefined;',
  "}",
].join(String.fromCharCode(10));

type MockCall = {
  readonly subscription: PushSubscriptionInput;
  readonly payload: { readonly url: string; readonly tag: string };
  readonly vapidDetails: {
    readonly subject: string;
    readonly publicKey: string;
    readonly privateKey: string;
  };
};

type MockState = {
  calls: MockCall[];
  generated: number;
  waiters: (() => void)[];
  failure?: { readonly statusCode: number };
};

let folder: string;
let server: TestServer;
let owner: PagePerson;
let pi: WorkspaceId;
let mock: MockState;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "question-notifications-"));
  mock = { calls: [], generated: 0, waiters: [] };
  Object.assign(globalThis, { [KEY]: mock });
  const stage = join(folder, "plugin");
  await cp(ROOT, stage, {
    recursive: true,
    filter: (path) =>
      !/^(node_modules|test|tests|docs|\.git)(\/|$)/.test(
        path.slice(ROOT.length),
      ),
  });
  await writeFile(join(stage, "push.ts"), MOCK_SOURCE);
  server = await testServer({ plugins: [stage] }, context);
  owner = await machineOwner(server, context);
  pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
});

afterEach(async () => {
  await server?.close(context);
  Reflect.deleteProperty(globalThis, KEY);
  await rm(folder, { recursive: true, force: true });
});

function asServer<T>(
  fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
  return server.host.root(fn, context);
}

async function as<T>(
  who: PagePerson,
  fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
  return (await server.client(who, context)).root(fn, context);
}

function subscription(endpoint: string): PushSubscriptionInput {
  return { endpoint, keys: { auth: AUTH, p256dh: P256DH } };
}

async function configureAndSubscribe(
  who: PagePerson,
  contact: string,
  endpoint: string,
): Promise<string> {
  return as(who, async (ctx) => {
    const settings = await ctx.get(QuestionNotifications, {});
    const publicKey = await settings.configure!({ contact }, ctx);
    await settings.subscribe!({ subscription: subscription(endpoint) }, ctx);
    return publicKey;
  });
}

async function subscriptionCount(who: PagePerson): Promise<number> {
  return as(who, async (ctx) => {
    const settings = await ctx.get(QuestionNotifications, {});
    const watch = await settings.subscriptions.watch(ctx);
    const value = watch.value;
    await watch.stop();
    return value;
  });
}

async function readSnapshot(): Promise<Snapshot> {
  return asServer(async (ctx) => {
    const store = await ctx.get(QuestionNotificationStore, {});
    const watch = await store.snapshot.watch(ctx);
    const value = watch.value;
    await watch.stop();
    return value;
  });
}

function snapshotWhere(
  predicate: (snapshot: Snapshot) => boolean,
): Promise<Snapshot> {
  return asServer(async (ctx) => {
    const store = await ctx.get(QuestionNotificationStore, {});
    return until(
      store.snapshot,
      predicate,
      within("notification snapshot", ctx),
    );
  });
}

function personRow(snapshot: Snapshot, who: PagePerson) {
  const row = snapshot.people.find((each) => each.person === who.person);
  assert.ok(row);
  return row;
}

async function raiseQuestion(key: string) {
  return asServer(async (ctx) => {
    const things = await ctx.get(Things, {});
    return raiseAsServer(
      things,
      Question,
      {
        workspace: pi,
        input: { question: "Proceed?", choices: ["Yes", "No"] },
        why: "Integration test",
        by: { kind: "person", person: owner.person },
        to: [owner.person],
        key,
      },
      ctx,
    );
  });
}

async function waitForCalls(count: number): Promise<void> {
  if (mock.calls.length < count) {
    await awaitWithContext(
      new Promise<void>((resolve) => {
        mock.waiters.push(resolve);
      }),
      within("push delivery", context),
    );
  }
  assert.ok(mock.calls.length >= count);
}

it("serves the packaged notification badge as a PNG", async () => {
  const response = await fetch(`http://127.0.0.1:${server.port}${BADGE_PATH}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  const expected = await readFile(join(ROOT, BADGE_ASSET));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
});

it("redirects a notification open to the same-origin Inbox", async () => {
  const target = inboxPath("request 1" as RequestId);
  const response = await fetch(
    `http://127.0.0.1:${server.port}${OPEN_PATH}?to=${encodeURIComponent(target)}`,
    { redirect: "manual" },
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), target);
});

it("rejects invalid notification open targets", async () => {
  const targets = [
    null,
    "https://outside.example.test/",
    "//outside.example.test/",
    "https://[invalid",
  ];
  await Promise.all(
    targets.map(async (target) => {
      const query = target === null ? "" : `?to=${encodeURIComponent(target)}`;
      const response = await fetch(
        `http://127.0.0.1:${server.port}${OPEN_PATH}${query}`,
        { redirect: "manual" },
      );
      assert.equal(response.status, 400, target ?? "missing target");
    }),
  );
});

it("stores only opaque metadata and deduplicates a subscription", async () => {
  assert.equal(
    await configureAndSubscribe(owner, "owner@example.test", ENDPOINT),
    "public-1",
  );
  assert.equal(
    await configureAndSubscribe(owner, "owner@example.test", ENDPOINT),
    "public-1",
  );
  assert.equal(mock.generated, 1);
  assert.equal(await subscriptionCount(owner), 1);

  const snapshot = await readSnapshot();
  const stored = JSON.stringify(snapshot);
  assert.ok(!stored.includes(ENDPOINT));
  assert.ok(!stored.includes(AUTH));
  assert.ok(!stored.includes(P256DH));
  assert.ok(!stored.includes("private-1"));
  assert.ok(stored.includes("public-1"));

  await asServer(async (ctx) => {
    const row = personRow(snapshot, owner);
    const token = row.subscriptions[0]!.token;
    const secrets = await ctx.get(Secrets, {});
    const decrypted = await withSecret(
      secrets,
      { thing: snapshot.owner!, token },
      (bytes) => subscriptionFromBytes(bytes),
      ctx,
    );
    assert.equal(decrypted.endpoint, ENDPOINT);
  });

  await as(owner, async (ctx) => {
    const settings = await ctx.get(QuestionNotifications, {});
    await settings.unsubscribe!({ endpoint: ENDPOINT }, ctx);
  });
  assert.equal(await subscriptionCount(owner), 0);
});

it("baselines existing questions and delivers new ones across a restart", async () => {
  const existing = await raiseQuestion("existing");
  await configureAndSubscribe(owner, "owner@example.test", ENDPOINT);
  await snapshotWhere((snapshot) =>
    personRow(snapshot, owner).seen.includes(existing.request),
  );
  assert.equal(mock.calls.length, 0);

  const fresh = await raiseQuestion("fresh");
  await waitForCalls(1);
  assert.equal(mock.calls[0]!.payload.tag, fresh.request);
  assert.equal(mock.calls[0]!.payload.url, inboxPath(fresh.request));
  assert.equal(mock.calls[0]!.subscription.endpoint, ENDPOINT);
  assert.deepEqual(mock.calls[0]!.vapidDetails, {
    subject: "mailto:owner@example.test",
    publicKey: "public-1",
    privateKey: "private-1",
  });

  await server.stop(context);
  // eslint-disable-next-line require-atomic-updates -- tests restart one server at a time
  server = await server.restart(context);
  const third = await raiseQuestion("third");
  await waitForCalls(2);
  assert.equal(mock.calls.length, 2);
  assert.equal(mock.calls[1]!.payload.tag, third.request);
});

it("keeps each person's keys and subscriptions isolated", async () => {
  const ann = await person(server, { name: "Ann" }, context);
  const ownerKey = await configureAndSubscribe(
    owner,
    "owner@example.test",
    ENDPOINT,
  );
  const annKey = await configureAndSubscribe(
    ann,
    "ann@example.test",
    "https://push.example.test/ann",
  );
  assert.equal(ownerKey, "public-1");
  assert.equal(annKey, "public-2");
  assert.equal(await subscriptionCount(owner), 1);
  assert.equal(await subscriptionCount(ann), 1);

  await as(owner, async (ctx) => {
    const settings = await ctx.get(QuestionNotifications, {});
    await settings.unsubscribe!({ endpoint: ENDPOINT }, ctx);
  });
  assert.equal(await subscriptionCount(owner), 0);
  assert.equal(await subscriptionCount(ann), 1);
});

it("delivers new questions after the seen history reaches its bound", async () => {
  await configureAndSubscribe(owner, "owner@example.test", ENDPOINT);
  const seen = Array.from(
    { length: 1000 },
    (_, index) => `seen-${index}`,
  ) as RequestId[];
  await asServer(async (ctx) => {
    const store = await ctx.get(QuestionNotificationStore, {});
    await store.markSeen({ person: owner.person, seen }, ctx);
  });

  const fresh = await raiseQuestion("after-cap");
  await waitForCalls(1);
  assert.equal(mock.calls[0]!.payload.tag, fresh.request);
  const snapshot = await readSnapshot();
  assert.equal(personRow(snapshot, owner).seen.length, 1000);
});

it("removes a subscription after a definitive gone response", async () => {
  await configureAndSubscribe(owner, "owner@example.test", ENDPOINT);
  mock.failure = { statusCode: 410 };
  await raiseQuestion("gone");
  await snapshotWhere(
    (snapshot) => personRow(snapshot, owner).subscriptions.length === 0,
  );
  assert.equal(await subscriptionCount(owner), 0);
});
