// Service-worker registration and existing browser subscription state.
import { useCallback, useEffect, useState } from "react";

import {
  SERVICE_WORKER_SOURCE,
  WORKER_SCOPE,
  workerRegistrationPath,
} from "./worker-script.ts";

export type BrowserSupport = "loading" | "ready" | "insecure" | "unsupported";

export function useBrowserPush() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(
    null,
  );
  const [support, setSupport] = useState<BrowserSupport>("loading");
  const [error, setError] = useState<string>();

  const ensureRegistration = useCallback(async () => {
    if (!window.isSecureContext) {
      setSupport("insecure");
      throw new Error("Web Push requires HTTPS");
    }
    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window) ||
      typeof Notification.requestPermission !== "function"
    ) {
      setSupport("unsupported");
      throw new Error("This browser does not support Web Push");
    }
    const path = await workerRegistrationPath(SERVICE_WORKER_SOURCE);
    const registered = await navigator.serviceWorker.register(path, {
      scope: WORKER_SCOPE,
    });
    setRegistration(registered);
    setSupport("ready");
    setError(undefined);
    return registered;
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(ensureRegistration)
      .then((registered) => registered.pushManager.getSubscription())
      .then((existing) => {
        if (active) {
          setSubscription(existing);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(errorText(cause));
        }
      });
    return () => {
      active = false;
    };
  }, [ensureRegistration]);

  return {
    ensureRegistration,
    error,
    registration,
    setError,
    setSubscription,
    subscription,
    support,
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
