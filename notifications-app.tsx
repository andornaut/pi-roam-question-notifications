// The per-person opt-in screen. Browser and server changes share one host action per button.
import {
  Button,
  Container,
  Field,
  Heading,
  Input,
  Stack,
} from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import {
  type Action,
  ErrorLine,
  type Held,
  RowNote,
  useAction,
  useHeld,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";

import { applicationServerKey, subscriptionInput } from "./browser-push.ts";
import { QuestionNotifications } from "./contract.ts";
import { messages } from "./messages.ts";
import { useBrowserPush } from "./use-browser-push.ts";

const READ = ["contact", "enabled", "publicKey"] as const;
type SettingsHeld = Held<typeof QuestionNotifications, typeof READ>;

export function QuestionNotificationsPreferencesSection() {
  return <QuestionNotificationsPanel showTitle={false} />;
}

export function QuestionNotificationsAppView() {
  return <QuestionNotificationsPanel showTitle />;
}

function QuestionNotificationsPanel({
  showTitle,
}: {
  readonly showTitle: boolean;
}) {
  const hold = useHeld(QuestionNotifications, {}, READ);
  if (hold.kind === "failed") {
    return <ErrorLine text={hold.error} />;
  }
  if (hold.kind !== "ready") {
    return null;
  }
  return <Settings held={hold.held} showTitle={showTitle} />;
}

function Settings({
  held,
  showTitle,
}: {
  readonly held: SettingsHeld;
  readonly showTitle: boolean;
}) {
  const action = useAction(held);
  const browser = useBrowserPush();
  return (
    <SettingsForm
      key={held.data.contact ?? ""}
      held={held}
      action={action}
      browser={browser}
      showTitle={showTitle}
    />
  );
}

function SettingsForm({
  action,
  browser,
  held,
  showTitle,
}: {
  readonly held: SettingsHeld;
  readonly action: Action;
  readonly browser: ReturnType<typeof useBrowserPush>;
  readonly showTitle: boolean;
}) {
  const { t } = useMessages(messages);
  const [draft, setDraft] = useState(held.data.contact ?? "");
  const [problem, setProblem] = useState<string>();
  const busy = action.pending;

  const enable = async () => {
    setProblem(undefined);
    let subscribed: PushSubscription | undefined;
    const result = await action.run(async (ctx: Context) => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error(t("permissionDenied"));
      }
      const registration = await browser.ensureRegistration();
      const publicKey = await held.plain.configure(
        { contact: draft.trim() },
        ctx,
      );
      subscribed = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(publicKey),
      });
      try {
        await held.plain.subscribe(
          { subscription: subscriptionInput(subscribed) },
          ctx,
        );
      } catch (error) {
        await subscribed.unsubscribe().catch(() => false);
        throw error;
      }
    });
    if (result.kind === "done" && subscribed !== undefined) {
      browser.setSubscription(subscribed);
    } else if (result.kind === "failed") {
      setProblem(result.error);
    }
  };

  const disable = async () => {
    setProblem(undefined);
    const current =
      browser.subscription ??
      (await browser.registration?.pushManager.getSubscription()) ??
      null;
    if (current === null) {
      return;
    }
    const result = await action.run(async (ctx) => {
      await held.plain.unsubscribe({ endpoint: current.endpoint }, ctx);
      await current.unsubscribe();
    });
    if (result.kind === "done") {
      browser.setSubscription(null);
    } else if (result.kind === "failed") {
      setProblem(result.error);
    }
  };

  const remove = async () => {
    setProblem(undefined);
    const current =
      browser.subscription ??
      (await browser.registration?.pushManager.getSubscription()) ??
      null;
    const result = await action.run(async (ctx) => {
      await held.plain.remove({}, ctx);
      if (current !== null) {
        await current.unsubscribe();
      }
    });
    if (result.kind === "done") {
      browser.setSubscription(null);
      setDraft("");
    } else if (result.kind === "failed") {
      setProblem(result.error);
    }
  };

  const status =
    browser.support === "insecure"
      ? t("insecure")
      : browser.support === "unsupported"
        ? t("unsupported")
        : held.data.enabled
          ? t("enabled")
          : held.data.publicKey !== null
            ? t("configured")
            : t("notConfigured");

  return (
    <Container>
      <Stack gap="large" data-question-notifications="">
        {showTitle ? (
          <Heading level={2} size={4}>
            {t("title")}
          </Heading>
        ) : null}
        <RowNote>{t("intro")}</RowNote>
        <RowNote data-notification-status="">{status}</RowNote>
        <Field.Root>
          <Field.Label>{t("contactLabel")}</Field.Label>
          <Input
            autoComplete="email"
            data-notification-contact=""
            onValueChange={setDraft}
            readOnly={busy || held.data.enabled}
            type="email"
            value={draft}
          />
          <Field.Description>{t("contactHelp")}</Field.Description>
        </Field.Root>
        <Stack direction="row" gap="small">
          {held.data.enabled ? (
            <Button
              data-notification-disable=""
              disabled={busy || browser.support !== "ready"}
              hierarchy="secondary"
              onClick={() => void disable()}
              type="button"
            >
              {t("disable")}
            </Button>
          ) : (
            <Button
              data-notification-enable=""
              disabled={
                busy || browser.support !== "ready" || draft.trim() === ""
              }
              onClick={() => void enable()}
              type="button"
            >
              {t("enable")}
            </Button>
          )}
          {held.data.contact !== null || browser.subscription !== null ? (
            <Button
              data-notification-remove=""
              disabled={busy}
              hierarchy="tertiary"
              onClick={() => void remove()}
              type="button"
            >
              {t("remove")}
            </Button>
          ) : null}
        </Stack>
        <ErrorLine text={problem ?? browser.error ?? action.error} />
      </Stack>
    </Container>
  );
}
