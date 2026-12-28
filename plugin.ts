// The maker of the plugin's names and the token of its app. This module imports nothing else of the plugin's.

import { plugin } from "@earendil-works/pi-roam/v1";

export const questionNotificationsPlugin = plugin(
  "andornaut.question-notifications",
);

/** The per-person notification settings app. */
export const QuestionNotificationsApp = questionNotificationsPlugin.app("app");
