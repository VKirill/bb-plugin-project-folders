import type {
  PluginBoundThreadAction,
  PluginThreadActionChoice,
  PluginThreadActionChoices,
  PluginThreadActionEntry,
} from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";
import type { english } from "../../../../translations";

type LabelKey = keyof typeof english;

/**
 * Known BB core and built-in plugin action label mappings keyed by `<owner>/<id>`.
 *
 * Actions whose label changes with thread state map each recognized English label
 * to its catalog key; unrecognized labels stay untouched so future upstream renames
 * are never mislabeled. Third-party plugin rows (owners not listed here) pass
 * through verbatim.
 */
const ACTION_LABELS: Readonly<
  Record<string, LabelKey | Readonly<Record<string, LabelKey>>>
> = {
  "bb--core/copyLink": "Скопировать ссылку",
  "bb--core/newThreadInEnvironment": "Новый чат в этой среде",
  "bb--core/split": {
    "Open in split": "Открыть в разделении",
    "Focus split": "Переключиться на разделение",
  },
  "bb--core/pin": {
    Pin: "Закрепить",
    Unpin: "Открепить",
  },
  "bb--core/flag": {
    Flag: "Поставить флажок",
    Unflag: "Снять флажок",
  },
  "bb--core/read": {
    "Mark read": "Отметить прочитанным",
    "Mark as read": "Отметить прочитанным",
    "Mark unread": "Отметить непрочитанным",
    "Mark as unread": "Отметить непрочитанным",
  },
  "bb--core/parentNotifications": {
    "Notify parent": "Уведомлять родителя",
  },
  "bb--core/rename": "Переименовать",
  "bb--core/regenerateTitle": "Обновить название",
  "bb--core/archive": {
    Archive: "В архив",
    Unarchive: "Из архива",
  },
  "bb--core/delete": {
    Delete: "Удалить",
  },
  "push-notifications/notifications": {
    Notifications: "Уведомления",
  },
  "thread-list/move": {
    "Move to section": "Переместить в раздел",
  },
};

const CHOICE_LABELS: Readonly<
  Record<string, Readonly<Record<string, LabelKey>>>
> = {
  "bb--core/parentNotifications": {
    Auto: "Авто",
    "When stuck": "При остановке",
    Off: "Выключены",
  },
  "push-notifications/notifications": {
    "Same as default": "Как по умолчанию",
    "All activity": "Все события",
    "Needs input only": "Только если нужен ответ",
    Muted: "Без звука",
    Retry: "Повторить",
  },
  "thread-list/move": {
    Threads: "Чаты",
  },
};

const DETAIL_LABELS: Readonly<
  Record<string, Readonly<Record<string, LabelKey>>>
> = {
  "bb--core/parentNotifications": {
    Auto: "Авто",
    "When stuck": "При остановке",
    Off: "Выключены",
    Mixed: "По-разному",
  },
  "push-notifications/notifications": {
    "All activity": "Все события",
    "Needs input only": "Только если нужен ответ",
    Muted: "Без звука",
    Mixed: "По-разному",
    "Notifications unavailable": "Уведомления недоступны",
  },
};

const HINT_LABELS: Readonly<Record<string, Readonly<Record<string, LabelKey>>>> =
  {
    "push-notifications/notifications": {
      "Limited by a parent thread": "Ограничено родительским чатом",
      "Limited by an ancestor thread": "Ограничено вышестоящим чатом",
      "Some threads are limited by a parent thread":
        "Часть чатов ограничена родительским чатом",
    },
  };

/** Exact English strings emitted by BB core & built-in thread menus. */
const HOST_EXACT_LABELS: Readonly<Record<string, LabelKey>> = {
  "Thread actions": "Действия чата",
  Back: "Назад",
  "Open in split": "Открыть в разделении",
  "Focus split": "Переключиться на разделение",
  "New thread in environment": "Новый чат в этой среде",
  "Copy link": "Скопировать ссылку",
  Pin: "Закрепить",
  Unpin: "Открепить",
  Flag: "Поставить флажок",
  Unflag: "Снять флажок",
  "Mark read": "Отметить прочитанным",
  "Mark as read": "Отметить прочитанным",
  "Mark unread": "Отметить непрочитанным",
  "Mark as unread": "Отметить непрочитанным",
  "Notify parent": "Уведомлять родителя",
  Rename: "Переименовать",
  "Regenerate title": "Обновить название",
  Archive: "В архив",
  Unarchive: "Из архива",
  Delete: "Удалить",
  Notifications: "Уведомления",
  "Same as default": "Как по умолчанию",
  "All activity": "Все события",
  "Needs input only": "Только если нужен ответ",
  Muted: "Без звука",
  Retry: "Повторить",
  Auto: "Авто",
  "When stuck": "При остановке",
  Off: "Выключены",
  Mixed: "По-разному",
  "Notifications unavailable": "Уведомления недоступны",
  "Limited by a parent thread": "Ограничено родительским чатом",
  "Limited by an ancestor thread": "Ограничено вышестоящим чатом",
  "Some threads are limited by a parent thread":
    "Часть чатов ограничена родительским чатом",
  "Move to section": "Переместить в раздел",
  Threads: "Чаты",
};

interface CountPattern {
  readonly regex: RegExp;
  readonly singular: LabelKey;
  readonly plural: LabelKey;
}

const HOST_COUNT_PATTERNS: readonly CountPattern[] = [
  {
    regex: /^(\d+) threads? selected$/,
    singular: "Выбрано чатов: {n}",
    plural: "Выбрано чатов: {n}",
  },
  {
    regex: /^Actions for (\d+) threads?$/,
    singular: "Действия для выбранных ({n})",
    plural: "Действия для выбранных ({n})",
  },
  {
    regex: /^Reply to (\d+) threads?$/,
    singular: "Ответить в 1 чат",
    plural: "Ответить в выбранные ({n})",
  },
  {
    regex: /^Archive (\d+) threads?$/,
    singular: "В архив (1)",
    plural: "В архив ({n})",
  },
  {
    regex: /^Unarchive (\d+) threads?$/,
    singular: "Из архива (1)",
    plural: "Из архива ({n})",
  },
  {
    regex: /^Delete (\d+) threads?$/,
    singular: "Удалить (1)",
    plural: "Удалить ({n})",
  },
  {
    regex: /^Applies to (\d+) threads? with a parent$/,
    singular: "Применяется к 1 чату с родителем",
    plural: "Применяется к чатам с родителем: {n}",
  },
];

function translateCountedText(trimmed: string): string | null {
  for (const pattern of HOST_COUNT_PATTERNS) {
    const match = pattern.regex.exec(trimmed);
    if (!match) continue;
    const count = match[1]!;
    const key = count === "1" ? pattern.singular : pattern.plural;
    return t(key).replace("{n}", count);
  }
  return null;
}

/**
 * Localizes one action label given its `<owner>/<id>` entry key and raw label.
 */
export function threadActionLabel(entryKey: string, label: string): string {
  const known = ACTION_LABELS[entryKey];
  if (known !== undefined) {
    const key = typeof known === "string" ? known : known[label];
    if (key !== undefined) return t(key);
  }
  if (
    entryKey === "bb--core/archive" ||
    entryKey === "bb--core/delete" ||
    entryKey === "bulk-reply/reply"
  ) {
    return translateCountedText(label) ?? label;
  }
  return label;
}

function localizeChoice(
  entryKey: string,
  choice: PluginThreadActionChoice,
): PluginThreadActionChoice {
  const table = CHOICE_LABELS[entryKey];
  if (!table) return choice;
  // For `thread-list/move`, only the built-in "threads" choice should be
  // localized — user-created section names must stay untouched.
  if (entryKey === "thread-list/move" && choice.id !== "threads") {
    return choice;
  }
  const key = table[choice.label];
  if (key === undefined) return choice;
  return { ...choice, label: t(key) };
}

function localizeHint(entryKey: string, hint: string): string {
  const exact = HINT_LABELS[entryKey]?.[hint];
  if (exact !== undefined) return t(exact);
  if (entryKey === "bb--core/parentNotifications") {
    return translateCountedText(hint) ?? hint;
  }
  return hint;
}

function localizeChoices(
  entryKey: string,
  choices: PluginThreadActionChoices,
): PluginThreadActionChoices {
  const items = choices.items.map((choice) => localizeChoice(entryKey, choice));
  const heading =
    choices.heading === undefined
      ? undefined
      : threadActionLabel(entryKey, choices.heading);
  const hint =
    choices.hint === undefined
      ? undefined
      : localizeHint(entryKey, choices.hint);
  return {
    ...choices,
    ...(heading === undefined ? {} : { heading }),
    ...(hint === undefined ? {} : { hint }),
    items,
  };
}

function localizeAction(
  entryKey: string,
  action: PluginBoundThreadAction,
): PluginBoundThreadAction {
  const label = threadActionLabel(entryKey, action.label);
  const detailKey =
    action.detail === undefined
      ? undefined
      : DETAIL_LABELS[entryKey]?.[action.detail];
  const detail =
    detailKey === undefined ? action.detail : t(detailKey);
  const choices =
    action.choices === undefined
      ? undefined
      : localizeChoices(entryKey, action.choices);
  return {
    ...action,
    label,
    ...(detail === undefined ? {} : { detail }),
    ...(choices === undefined ? {} : { choices }),
  };
}

/**
 * Localizes a bound thread action entry from `experimental_useThreadActions`
 * into the plugin's active language while leaving third-party rows untouched.
 */
export function localizeThreadActionEntry(
  entry: PluginThreadActionEntry,
): PluginThreadActionEntry {
  return {
    ...entry,
    action: localizeAction(entry.key, entry.action),
  };
}

/**
 * Translates an exact or counted English string rendered by BB's host-owned
 * thread menu (used for bulk selection & compact long-press menus). Returns
 * `null` for unrecognized strings so user titles and third-party plugin labels
 * are never touched.
 */
export function translateHostMenuText(raw: string): string | null {
  const match = /^(\s*(?:,\s*)?)(.*?)(\s*)$/.exec(raw);
  if (!match) return null;
  const [, prefix, core, suffix] = match;
  if (!core) return null;
  const exact = HOST_EXACT_LABELS[core];
  if (exact !== undefined) {
    return `${prefix}${t(exact)}${suffix}`;
  }
  const counted = translateCountedText(core);
  if (counted !== null) {
    return `${prefix}${counted}${suffix}`;
  }
  return null;
}
