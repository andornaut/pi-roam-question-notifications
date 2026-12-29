---
id: question-0003
title: Diagnose Android notification activation
status: cancelled
approved: Andornaut request to ask Codex for help
---

## Scope

Determine why Android Web Push notifications neither open the Pi Roam PWA nor use the configured badge after b5812ee, and recommend a minimal tested fix.

## Decisions

- No click, worker-update, redirect, icon, or badge fix is integrated. The owner asked to remove the unsuccessful changes and revisit them later.
- Preserve the notification payload shape, including `url`, until a future click design is chosen.

## References

- Android reports on `1a96e77` and `b5812ee`: the notification dismissed without opening the PWA.
- The original click handler also failed before those revisions.

## Verification

The diagnostic review made no code changes or commit and did not rerun the desktop gate. Actual Android behavior remains unverified. It recommends remote Android Chrome inspection of the active worker, click callback, open request, and final navigation before another fix.

## Outcome

The root cause remains unconfirmed. This item is cancelled because the owner deferred the fix and asked to remove the unsuccessful code. No deployment or restart was performed.
