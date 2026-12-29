# Question notifications

[![Test](https://github.com/andornaut/pi-roam-question-notifications/actions/workflows/test.yml/badge.svg?branch=main&event=push)](https://github.com/andornaut/pi-roam-question-notifications/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/license/MIT)

Pi Roam plugin that sends standard Web Push alerts when a question is waiting in your Inbox.

## Features

- Adds a **Question notifications** app, Home tile, and personal settings section for per-person, per-browser opt-in.
- Follows the signed-in person's public `RequestInbox` revision and actionable pages. It does not read Pi Roam's private request tables.
- Generates a VAPID key pair for each person and sends through the browser's standard push service with `web-push`.
- Uses a dedicated service worker at `/x/andornaut.question-notifications/sw.js`, leaving Pi Roam's offline worker unchanged.
- Opens the relevant Coding Inbox request directly when a notification is selected.
- Encrypts push endpoints, browser keys, and VAPID private keys with Pi Roam's `pi.secrets` vault.

## Requirements

- Pi Roam `^1.12.0` with the `pi.secrets`, `pi.coding`, and `pi.preferences` plugins.
- Node.js `26.15.1` or later for development.
- A current browser with service-worker, Push API, and notification support.
- HTTPS with a certificate the browser trusts for initial setup and Inbox access.
- Outbound internet access from Pi Roam and the browser for push delivery. Inbound remote access to Pi Roam is not required.

## Installation

After the package is published, install it with Pi Roam running. The command asks for confirmation; noninteractive use requires `--yes`:

```bash
pi-roam plugin install npm:@andornaut/pi-roam-question-notifications
```

Restart Pi Roam if the Plugins page requests it. A foreground server started with `pi-roam server` must be restarted by its operator.

This is a Pi Roam plugin. `pi install` does not load it into the `pi` CLI.

## Configuration

Open **Global settings**, then **You > Your preferences > Question notifications**. The **Question notifications** Home tile opens the same panel. Enter a contact email. The plugin uses `mailto:<address>` as the VAPID subject shared with the push service. Select **Enable on this device**, allow notification permission, and the browser creates a push subscription.

After updating the plugin, reopen **Question notifications** in Pi Roam preferences on each subscribed browser to pick up service worker changes without resubscribing.

Each person has an independent VAPID key pair and subscription list. **Disable on this device** removes that browser's subscription. **Remove setup** also removes the person's contact, VAPID key, and remaining subscriptions.

Pi Roam can remain LAN-only. Push delivery uses outbound connections to the browser vendor's push service.

## Usage

New actionable questions produce a generic **Pi Roam question** notification. Questions already actionable when a browser is first subscribed are baselined and do not produce retroactive alerts. Seen request ids persist across plugin restarts so questions raised while the plugin is down can be detected.

Selecting a notification closes it and opens the relevant Coding Inbox request directly. A route to Pi Roam is required to load the request.

## Privacy and safety

- Push endpoints, browser subscription keys, and VAPID private keys are stored only through `pi.secrets` and read inside short-lived `withSecret` callbacks.
- Plugin tables contain only opaque tokens, contact email, public keys, request ids, and timestamps. They contain no endpoint, browser key, private key, question title, or question body.
- Notification text is generic. The encrypted payload carries the alert and Inbox route, not the question's content.
- The contact email is shared with the push service as the VAPID contact. Push services also receive normal network metadata.
- Delivery errors are reported without endpoints, subscription keys, or private keys.

## Limitations

- Delivery is best-effort. Browser vendors, push services, device power management, and network availability can delay or prevent delivery, including while the PWA is closed.
- Initial setup and Inbox access require HTTPS. A notification can arrive while the phone is elsewhere, but opening the Inbox still requires a route to Pi Roam.
- Up to 1000 request ids are remembered per person. An older request that remains actionable after its id leaves that window can be treated as new.
- Transient push failures are not retried for an already-seen request. Definitive gone responses and unreadable subscriptions are removed.

## Developing

Requires Node.js `26.15.1` or later, GNU Make, Bash, Git, GNU coreutils/findutils, POSIX awk and Docker. CI uses Docker `29.10.2`. Container checks follow the [container check contract](./docs/container-checks.md).

```bash
make check  # Static checks, all tests, markdownlint, ShellCheck and package dry run
make lint   # Static checks, markdownlint and ShellCheck
make test   # Unit and browser tests
make build  # Package dry run
```

To install from a local checkout after separate approval:

```bash
npm install --ignore-scripts
pi-roam plugin install .
```

### Releasing

Set the new version in `package.json`, `package-lock.json` and `plugin.json`, commit it to `main` and wait for its checks. After separate release approval, push a tag named after the version, which publishes to npm through [trusted publishing](https://docs.npmjs.com/trusted-publishers):

```bash
git tag -a v1.2.3 -m v1.2.3
git push origin v1.2.3
```

## License

[MIT](./LICENSE)
