import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, InboxIcon } from "@earendil-works/pi-roam/v1/web";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";

import { QuestionNotificationsTile } from "./home-tile.tsx";
import { messages } from "./messages.ts";
import { QuestionNotificationsAppView } from "./notifications-app.tsx";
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
  self.contribute(Translations, messages.translations);
});
