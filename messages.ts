import { questionNotificationsPlugin } from "./plugin.ts";

export const messages = questionNotificationsPlugin.messages({
  en: {
    app: "Question notifications",
    configured:
      "A push key is configured. Enable this browser to receive question alerts.",
    contactFirst: "Configure a contact email before subscribing this browser.",
    contactHelp:
      "Used as the VAPID contact shared with the browser's push service. Use an address you control.",
    contactLabel: "Contact email",
    disable: "Disable on this device",
    enabled: "Notifications are enabled on this device.",
    enable: "Enable on this device",
    intro:
      "Send an alert to this browser when a new question is waiting in your Pi Roam Inbox.",
    invalidSubscription: "The browser returned an invalid push subscription.",
    notConfigured: "Enter your contact email and enable this browser.",
    notReady: "Question notifications are still starting. Try again.",
    permissionDenied:
      "Notification permission was not granted. Allow notifications in the browser settings and try again.",
    personRequired:
      "Only a signed-in person can change question notifications.",
    remove: "Remove setup",
    title: "Question notifications",
    insecure:
      "Web Push requires HTTPS. Open Pi Roam through its HTTPS address.",
    unsupported:
      "This browser does not support Web Push. Use a current browser on HTTPS.",
  },
});
