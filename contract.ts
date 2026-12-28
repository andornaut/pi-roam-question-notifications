// Contracts for per-person Web Push settings. Snapshots contain only opaque tokens and safe metadata.
import {
  arr,
  bool,
  EpochMs,
  int,
  method,
  nul,
  obj,
  opt,
  PersonId,
  type RequestId,
  Server,
  type Static,
  str,
  type StringSchema,
  ThingId,
  union,
} from "@earendil-works/pi-roam/v1";

import { questionNotificationsPlugin } from "./plugin.ts";

export const MAX_SEEN_REQUESTS = 1000;

export const Contact = str({
  min: 3,
  max: 320,
  pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$",
});

export const Endpoint = str({ min: 1, max: 4096 });
export const SecretToken = str({ min: 1, max: 200 });
export const PublicKey = str({ min: 1, max: 256 });

export const PushSubscription = obj({
  endpoint: Endpoint,
  expirationTime: opt(union([int({ min: 0 }), nul()])),
  keys: obj({
    auth: str({ min: 1, max: 512 }),
    p256dh: str({ min: 1, max: 512 }),
  }),
});
export type PushSubscriptionInput = Static<typeof PushSubscription>;

const RequestIdSchema = str() as StringSchema<RequestId>;

export const SeenRequests = arr(RequestIdSchema, { max: MAX_SEEN_REQUESTS });
const SeenRequestsInput = arr(RequestIdSchema);

export const SubscriptionRow = obj({
  createdAt: EpochMs,
  token: SecretToken,
});

export const PersonSnapshot = obj({
  contact: union([Contact, nul()]),
  person: PersonId,
  privateToken: union([SecretToken, nul()]),
  publicKey: union([PublicKey, nul()]),
  seen: SeenRequests,
  subscriptions: arr(SubscriptionRow),
});
export type PersonSnapshot = Static<typeof PersonSnapshot>;

export const Snapshot = obj({
  owner: union([ThingId, nul()]),
  people: arr(PersonSnapshot),
});
export type Snapshot = Static<typeof Snapshot>;

/** The seeded thing whose lifecycle owns every encrypted key and subscription. */
export const QuestionNotificationKeys = questionNotificationsPlugin.thing(
  "keys",
  {
    version: 1,
    seed: { name: "Question notification keys", input: {} },
    input: obj({}),
    ticks: {},
  },
);

/** Server-local storage. Web facets cannot hold this contract or its private-key tokens. */
export const QuestionNotificationStore = questionNotificationsPlugin.local(
  "store",
  {
    version: 1,
    params: {},
    members: {
      snapshot: Snapshot,
      configure: method(obj({ contact: Contact, person: PersonId }), PublicKey),
      subscribe: method(
        obj({
          person: PersonId,
          seen: SeenRequestsInput,
          subscription: PushSubscription,
        }),
        nul(),
      ),
      unsubscribe: method(obj({ endpoint: Endpoint, person: PersonId }), nul()),
      remove: method(obj({ person: PersonId }), nul()),
      markSeen: method(
        obj({ person: PersonId, seen: SeenRequestsInput }),
        nul(),
      ),
      removeSubscription: method(
        obj({ person: PersonId, token: SecretToken }),
        nul(),
      ),
    },
  },
);

/** The signed-in person's live settings. The server binds each object to its caller. */
export const QuestionNotifications = questionNotificationsPlugin.remote(
  "settings",
  {
    version: 1,
    params: {},
    hostAddress: () => Server(),
    admission: obj({}),
    state: {
      contact: union([Contact, nul()]),
      enabled: bool(),
      publicKey: union([PublicKey, nul()]),
      subscriptions: int({ min: 0 }),
    },
    methods: {
      configure: method(obj({ contact: Contact }), PublicKey),
      subscribe: method(obj({ subscription: PushSubscription }), nul()),
      unsubscribe: method(obj({ endpoint: Endpoint }), nul()),
      remove: method(obj({}), nul()),
    },
  },
);
