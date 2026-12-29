---
id: question-0005
title: Suppress the generated notification monogram
status: done
approved: Andornaut request to fix the remaining gray P
---

## Scope

Supply a transparent large icon to prevent the generated origin initial, without changing the app badge, click behavior or subscription.

## Decisions

Use a transparent one-pixel PNG for the large icon. Leave the badge unset so the installed app supplies the small icon. The inline image requires no network access.

## References

- Chromium's [NotificationBuilderBase.ensureNormalizedIcon](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/notifications/android/java/src/org/chromium/chrome/browser/notifications/NotificationBuilderBase.java) generates a monogram when the icon is absent or has zero width.

## Verification

`CHECK_MEMORY=4G make check` passed on `e677b98`: 23 unit tests, 6 Chromium tests, static checks and package dry run. Chromium decoded the image as one fully transparent pixel.

## Outcome

The worker sets the notification icon without changing the badge or click handler. Android controls the space reserved for the icon. Visual confirmation requires a fresh notification on Android.
