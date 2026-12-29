import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, InboxIcon } from "@earendil-works/pi-roam/v1/web";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";

import { QuestionNotificationsTile } from "./home-tile.tsx";
import { messages } from "./messages.ts";
import {
  QuestionNotificationsAppView,
  QuestionNotificationsPreferencesSection,
} from "./notifications-app.tsx";
import {
  QuestionNotificationsApp,
  questionNotificationsPlugin,
} from "./plugin.ts";

export default defineFacet((_host, self) => {
  appView(self, {
    id: QuestionNotificationsApp,
    title: messages.message("app"),
    icon: InboxIcon,
    component: QuestionNotificationsAppView,
  });
  homePart(self, {
    slot: "tile",
    part: questionNotificationsPlugin.id("tile"),
    component: QuestionNotificationsTile,
  });
  preferenceSection(self, {
    name: "question-notifications",
    title: messages.message("app"),
    icon: InboxIcon,
    component: QuestionNotificationsPreferencesSection,
  });
  self.contribute(Translations, messages.translations);
});
