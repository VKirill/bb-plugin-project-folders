import { t } from "../../../../i18n";
import { english } from "../../../../translations";

type LabelKey = keyof typeof english;

/**
 * bb's own rows hand over English labels. They are mapped back to the labels
 * this plugin already uses, by the stable action id under `bb--core/`, so the
 * menu reads the same as the rest of the plugin.
 *
 * An id whose row switches its label with the thread's state — pin/unpin,
 * read/unread, archive/unarchive, the two split modes — lists the labels it
 * can show. A label bb does not recognise stays as bb wrote it, so a row bb
 * renames is never mislabelled.
 *
 * Third-party rows (the push-notifications plugin, for one) are left to their
 * owners: their ids are not in this table and their labels are shown as is.
 */
const CORE_LABELS: Record<string, LabelKey | Record<string, LabelKey>> = {
  copyLink: "Скопировать ссылку",
  split: {
    "Open in split": "Открыть в разделении",
    "Focus split": "Переключиться на разделение",
  },
  pin: {
    Pin: "Закрепить",
    Unpin: "Открепить",
  },
  read: {
    "Mark read": "Отметить прочитанным",
    "Mark as read": "Отметить прочитанным",
    "Mark unread": "Отметить непрочитанным",
    "Mark as unread": "Отметить непрочитанным",
  },
  rename: "Переименовать",
  regenerateTitle: "Обновить название",
  archive: {
    Archive: "В архив",
    Unarchive: "Из архива",
  },
  delete: "Удалить",
};

/**
 * The label to draw for one of bb's rows, in the plugin's language.
 *
 * @param entryKey the row's `<owner>/<id>` key as bb handed it over
 * @param label the row's label as bb handed it over
 */
export function threadActionLabel(entryKey: string, label: string): string {
  const owner = "bb--core/";
  if (!entryKey.startsWith(owner)) return label;
  const known = CORE_LABELS[entryKey.slice(owner.length)];
  const key = typeof known === "string" ? known : known?.[label];
  return key === undefined ? label : t(key);
}