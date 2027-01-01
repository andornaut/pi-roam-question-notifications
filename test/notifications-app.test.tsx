import assert from "node:assert/strict";
import { it } from "node:test";

import { BACKGROUND_CONTEXT, type RequestId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { homePath } from "@earendil-works/pi-roam/v1/web";
import { PreferenceSections } from "@earendil-works/pi-roam/v1/web/preferences";
import { waitFor } from "@testing-library/dom";

import {
  QuestionNotificationsAppView,
  QuestionNotificationsPreferencesSection,
} from "../notifications-app.tsx";
import { inboxPath } from "../routes.ts";
import {
  PI_ROAM_BADGE,
  SERVICE_WORKER_SOURCE,
  TRANSPARENT_ICON,
  WORKER_SCOPE,
  workerRegistrationPath,
} from "../worker-script.ts";

const ENDPOINT = "https://push.example.test/browser";

type BrowserMock = {
  getSubscriptionCalls: number;
  unsubscribeCalls: number;
  registerCall?: { readonly path: string; readonly scope: string };
  subscribeOptions?: PushSubscriptionOptions;
};

type BrowserOptions = {
  readonly existingSubscription?: boolean;
};

function mockBrowser(
  permission: NotificationPermission,
  options: BrowserOptions = {},
): BrowserMock {
  const mock: BrowserMock = {
    getSubscriptionCalls: 0,
    unsubscribeCalls: 0,
  };
  const browserSubscription = {
    endpoint: ENDPOINT,
    toJSON: () => ({
      endpoint: ENDPOINT,
      expirationTime: null,
      keys: {
        auth: base64Url(new Uint8Array(16).fill(1)),
        p256dh: publicKey(),
      },
    }),
    unsubscribe: async () => {
      mock.unsubscribeCalls += 1;
      return true;
    },
  } as unknown as PushSubscription;
  const registration = {
    pushManager: {
      getSubscription: async () => {
        mock.getSubscriptionCalls += 1;
        return options.existingSubscription ? browserSubscription : null;
      },
      subscribe: async (options: PushSubscriptionOptions) => {
        mock.subscribeOptions = options;
        return browserSubscription;
      },
    },
  } as unknown as ServiceWorkerRegistration;
  Object.defineProperty(window, "isSecureContext", {
    configurable: true,
    value: true,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: async (path: string, options: { scope: string }) => {
        mock.registerCall = { path, scope: options.scope };
        return registration;
      },
    },
  });
  Object.defineProperty(window, "PushManager", {
    configurable: true,
    value: {},
  });
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { requestPermission: async () => permission },
  });
  return mock;
}

async function assertWorkerRegistration(browser: BrowserMock) {
  assert.deepEqual(browser.registerCall, {
    path: await workerRegistrationPath(SERVICE_WORKER_SOURCE),
    scope: WORKER_SCOPE,
  });
}

function publicKey(): string {
  const bytes = new Uint8Array(65);
  bytes[0] = 4;
  bytes.fill(3, 1);
  return base64Url(bytes);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function applicationServerKey(options: PushSubscriptionOptions): Uint8Array {
  const key = options.applicationServerKey;
  assert.ok(key !== null && key !== undefined);
  if (key instanceof ArrayBuffer) {
    return new Uint8Array(key);
  }
  const view = key as ArrayBufferView;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

it("builds the complete Coding Inbox address", () => {
  const request = "request/one" as RequestId;
  assert.equal(inboxPath(request), homePath(["~inbox", request], CodingApp));
  assert.equal(inboxPath(), homePath(["~inbox"], CodingApp));
});

it("decodes the notification icon as one transparent pixel", async () => {
  const icon = new Image();
  icon.src = TRANSPARENT_ICON;
  await icon.decode();
  assert.equal(icon.naturalWidth, 1);
  assert.equal(icon.naturalHeight, 1);
  const context = document.createElement("canvas").getContext("2d")!;
  context.drawImage(icon, 0, 0);
  assert.equal(context.getImageData(0, 0, 1, 1).data[3], 0);
});

it("decodes the Pi Roam badge as a transparent monochrome logo", async () => {
  const badge = new Image();
  badge.src = PI_ROAM_BADGE;
  await badge.decode();
  assert.equal(badge.naturalWidth, 96);
  assert.equal(badge.naturalHeight, 96);
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const context = canvas.getContext("2d")!;
  context.drawImage(badge, 0, 0);
  const logo = ["###.", "#.#.", "##.#", "#..#"] as const;
  for (let y = 0; y < logo.length; y += 1) {
    for (let x = 0; x < logo[y]!.length; x += 1) {
      const pixel = context.getImageData(x * 24 + 12, y * 24 + 12, 1, 1).data;
      const opaque = logo[y]![x] === "#";
      assert.equal(pixel[3], opaque ? 255 : 0);
      if (opaque) {
        assert.deepEqual([...pixel], [255, 255, 255, 255]);
      }
    }
  }
});

it("registers the same panel in personal settings", async () => {
  const page = await componentPage({ as: "owner" });
  const { value: sections } = await page.host.registry(
    PreferenceSections,
    BACKGROUND_CONTEXT,
  );
  const section = sections.find(
    ({ name }) => name === "question-notifications",
  );
  assert.ok(section);
  assert.equal(section.component, QuestionNotificationsPreferencesSection);

  mockBrowser("denied");
  page.render(<QuestionNotificationsPreferencesSection />);
  await page.screen.findByLabelText("Contact email");
  assert.equal(
    page.screen.queryByRole("heading", { name: "Question notifications" }),
    null,
  );
});

it("enables and disables this browser through the real server contract", async () => {
  const page = await componentPage({ as: "owner" });
  const browser = mockBrowser("granted");
  page.render(<QuestionNotificationsAppView />);
  await page.screen.findByRole("heading", { name: "Question notifications" });
  const input = await page.screen.findByLabelText("Contact email");
  await page.user.type(input, "owner@example.test");
  await page.user.click(
    await page.screen.findByRole("button", { name: "Enable on this device" }),
  );
  await page.screen.findByText("Notifications are enabled on this device.");

  await assertWorkerRegistration(browser);
  assert.ok(browser.subscribeOptions);
  assert.equal(browser.subscribeOptions.userVisibleOnly, true);
  const key = applicationServerKey(browser.subscribeOptions);
  assert.equal(key.length, 65);
  assert.equal(key[0], 4);
  assert.deepEqual(
    page.calls.log.map((call) => call.method),
    ["configure", "subscribe"],
  );

  await page.user.click(
    await page.screen.findByRole("button", { name: "Disable on this device" }),
  );
  await page.screen.findByText(
    "A push key is configured. Enable this browser to receive question alerts.",
  );
  await waitFor(() => assert.equal(browser.unsubscribeCalls, 1));
  assert.equal(page.calls.log.at(-1)?.method, "unsubscribe");
});

it("registers the current worker in preferences without replacing the subscription", async () => {
  const page = await componentPage({ as: "owner" });
  const browser = mockBrowser("granted", { existingSubscription: true });
  page.render(<QuestionNotificationsPreferencesSection />);
  await page.screen.findByRole("button", { name: "Remove setup" });
  await waitFor(() => {
    assert.ok(browser.getSubscriptionCalls > 0);
  });
  await assertWorkerRegistration(browser);
  assert.equal(browser.subscribeOptions, undefined);
  assert.equal(browser.unsubscribeCalls, 0);
  assert.ok(await page.screen.findByLabelText("Contact email"));
});

it("does not configure a key when notification permission is denied", async () => {
  const page = await componentPage({ as: "owner" });
  mockBrowser("denied");
  page.render(<QuestionNotificationsAppView />);
  const input = await page.screen.findByLabelText("Contact email");
  await page.user.type(input, "owner@example.test");
  await page.user.click(
    await page.screen.findByRole("button", { name: "Enable on this device" }),
  );
  await page.screen.findByText(/Notification permission was not granted/);
  assert.deepEqual(page.calls.log, []);
});
