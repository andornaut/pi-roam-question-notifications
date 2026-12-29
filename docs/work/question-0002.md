---
id: question-0002
title: Fix Android worker updates and icons
status: done
approved: Andornaut notification test feedback
---

## Scope

Make the dedicated notification worker activate updates promptly and set explicit Pi Roam notification icon and badge assets, with regression tests.

## Decisions

- Activate dedicated worker updates with `skipWaiting()` and `clients.claim()`, and check for updates when the settings panel opens without disrupting existing subscriptions.
- Use Pi Roam's `/icons/icon-192.png` as the large icon and a plugin-served transparent monochrome pixel-logo badge so Android does not substitute its default icon.

## References

- Fix commit `67a025a2a69e31fe0d892fde6243eb7af83a1ba8`.
- MDN Notification `icon` and `badge` properties, and Chord's facet-bound `pluginFile`.

## Verification

- `CHECK_MEMORY=4G make check` passed on `67a025a2a69e31fe0d892fde6243eb7af83a1ba8`: TypeScript, Prettier, ESLint, plugin check, 28 unit tests, 5 browser tests, markdownlint, ShellCheck, and package dry run. The package contains the badge.
- Regression coverage includes worker lifecycle, icon and badge options, PNG pixels and route, package inclusion, update-check failure, and existing click behavior.
- The main session reran the gate. Test fingerprints were unchanged and no task containers remain. CI Test, Lint, and Build passed on `67a025a2a69e31fe0d892fde6243eb7af83a1ba8` in run `52447794690`.
- Physical Android click and badge behavior remain unverified.

## Outcome

Worker updates activate promptly, and notifications use explicit Pi Roam large-icon and monochrome badge assets. The fix is integrated on `main`; runtime deployment and device verification remain separate.
