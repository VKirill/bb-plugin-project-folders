/**
 * bb draws its own thread actions with English labels (`Copy link`, `Rename`,
 * `Mark unread`, …) even in a Russian UI: the labels are hardcoded in bb's
 * client and the thread-actions API has no locale field. This plugin renders
 * those rows in its chat menu, so it translates the labels it knows through its
 * own catalog. A label bb has already localized does not match a key here and
 * is shown unchanged.
 */

import { t } from "./i18n";
import { english } from "./translations";

/** Every label bb or a bundled plugin puts on a row, by its English text. */
const KNOWN_LABELS: Record<string, keyof typeof english> = {
  "Open in split": "Открыть в разделении",
  "Focus split": "Переключиться на разделение",
  "Copy link": "Скопировать ссылку",
  Pin: "Закрепить",
  Unpin: "Открепить",
  "Mark read": "Отметить прочитанным",
  "Mark unread": "Отметить непрочитанным",
  "Mark as read": "Отметить прочитанным",
  "Mark as unread": "Отметить непрочитанным",
  Rename: "Переименовать",
  "Regenerate title": "Обновить название",
  "Move to section": "Переместить в раздел",
  "Move to project": "Переместить в проект",
  Archive: "В архив",
  Unarchive: "Из архива",
  Delete: "Удалить",
  Notifications: "Уведомления",
  "All messages": "Все сообщения",
  "Only when input is needed": "Только когда нужен ввод",
  Muted: "Без уведомлений",
};

/** The row's label in the plugin's language, when the plugin knows it. */
export function threadActionLabel(label: string): string {
  const key = KNOWN_LABELS[label];
  return key === undefined ? label : t(key);
}