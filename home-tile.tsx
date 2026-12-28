// The Home tile for the per-person notification settings app.
import { homePath, useMessages } from "@earendil-works/pi-roam/v1/web";
import type {
  HomeTileProps,
  PixelGlyph,
} from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";

import { messages } from "./messages.ts";
import { QuestionNotificationsApp } from "./plugin.ts";

const BELL: PixelGlyph = {
  columns: 5,
  cells: [
    [0, 2, "yellow"],
    [1, 1, "yellow"],
    [1, 2, "yellow"],
    [1, 3, "yellow"],
    [2, 0, "yellow"],
    [2, 1, "yellow"],
    [2, 2, "yellow"],
    [2, 3, "yellow"],
    [2, 4, "yellow"],
    [3, 2, "coral"],
  ],
};

export function QuestionNotificationsTile({ onTile }: HomeTileProps) {
  const { t } = useMessages(messages);
  const title = t("app");
  useLayoutEffect(() => {
    onTile({
      title,
      glyph: BELL,
      path: homePath([], QuestionNotificationsApp),
    });
  }, [onTile, title]);
  return null;
}
