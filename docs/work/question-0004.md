---
id: question-0004
title: Version the notification worker by content
status: done
approved: Andornaut request to fix stale Android worker
---

## Scope

Register a content-versioned worker URL without changing the dedicated scope, subscription or direct Inbox click handler. Verify updates and delivery of the script.

## Decisions

Derive the script URL query from the SHA-256 digest of the worker source. Register it on the existing scope when the settings panel opens. Leave the server route and subscription unchanged.

## References

- [Service worker registration](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register)
- Implementation `68e0c45`, test correction `83c48ae`.

## Verification

`CHECK_MEMORY=4G make check` passed on the tree at `83c48ae`: 23 unit tests, 5 Chromium tests, static checks and package dry run. The versioned HTTPS URL returned the expected script byte for byte.

## Outcome

The settings panel registers a new URL when worker content changes. Verify the active script URL and notification tap on Android after reopening the panel.
