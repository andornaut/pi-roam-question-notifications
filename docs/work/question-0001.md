---
id: question-0001
title: Fix Android notification clicks
status: done
approved: Andornaut current request
---

## Scope

Investigate why Android notification clicks dismiss without opening Pi Roam and implement a minimal tested fix that opens the Coding Inbox or initiating session.

## Decisions

- Route clicks through the in-scope `/x/andornaut.question-notifications/open` handoff and a same-origin redirect because Inbox clients can be controlled by a different worker.
- Fall back to `clients.openWindow()` when navigation or focus fails. Preserve same-origin validation and generic notification payloads.

## References

- Fix commit `050e3cfd041a85e18ae483fd38c4ac695225dbb2`.
- Service Workers specification, `WindowClient.navigate()` and `Clients.openWindow()` algorithms.

## Verification

- `CHECK_MEMORY=4G make check` passed on `050e3cfd041a85e18ae483fd38c4ac695225dbb2`: TypeScript, Prettier, ESLint, plugin check, 25 unit tests, 4 browser tests, markdownlint, ShellCheck, and package dry run.
- Regression coverage includes cold open, rejected-navigation fallback, malformed URLs, same-origin redirects, and invalid or external target rejection.
- The main session reran the gate. Test fingerprints were unchanged and no task containers remain.
- Physical Android cold-start and existing-PWA clicks remain unverified.

## Outcome

Notification clicks now hand off through an in-scope open route to the Coding Inbox. The fix is integrated on `main`; runtime deployment and device verification remain separate.
