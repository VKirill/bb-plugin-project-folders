// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { PluginThreadActionEntry } from "@get-bb/plugin-sdk/app";
import { languages } from "../../../../i18n";
import { allCatalogs as catalogs } from "../../../../i18n-catalogs";
import {
  localizeThreadActionEntry,
  threadActionLabel,
  translateHostMenuText,
} from "./thread-action-i18n";

afterEach(() => {
  localStorage.clear();
  document.documentElement.lang = "";
});

function setLang(lang: string) {
  localStorage.setItem("project-folders:language", lang);
}

describe("threadActionLabel & localizeThreadActionEntry", () => {
  it("translates every bb--core and built-in plugin action in Russian", () => {
    setLang("ru");
    expect(threadActionLabel("bb--core/split", "Open in split")).toBe(
      "Открыть в разделении",
    );
    expect(threadActionLabel("bb--core/split", "Focus split")).toBe(
      "Переключиться на разделение",
    );
    expect(
      threadActionLabel(
        "bb--core/newThreadInEnvironment",
        "New thread in environment",
      ),
    ).toBe("Новый чат в этой среде");
    expect(threadActionLabel("bb--core/copyLink", "Copy link")).toBe(
      "Скопировать ссылку",
    );
    expect(threadActionLabel("bb--core/pin", "Pin")).toBe("Закрепить");
    expect(threadActionLabel("bb--core/pin", "Unpin")).toBe("Открепить");
    expect(threadActionLabel("bb--core/flag", "Flag")).toBe(
      "Поставить флажок",
    );
    expect(threadActionLabel("bb--core/flag", "Unflag")).toBe(
      "Снять флажок",
    );
    expect(threadActionLabel("bb--core/read", "Mark read")).toBe(
      "Отметить прочитанным",
    );
    expect(threadActionLabel("bb--core/read", "Mark unread")).toBe(
      "Отметить непрочитанным",
    );
    expect(threadActionLabel("bb--core/rename", "Rename")).toBe(
      "Переименовать",
    );
    expect(
      threadActionLabel("bb--core/regenerateTitle", "Regenerate title"),
    ).toBe("Обновить название");
    expect(threadActionLabel("bb--core/archive", "Archive")).toBe("В архив");
    expect(threadActionLabel("bb--core/archive", "Unarchive")).toBe(
      "Из архива",
    );
    expect(threadActionLabel("bb--core/delete", "Delete")).toBe("Удалить");
    expect(
      threadActionLabel("push-notifications/notifications", "Notifications"),
    ).toBe("Уведомления");
    expect(
      threadActionLabel("bb--core/parentNotifications", "Notify parent"),
    ).toBe("Уведомлять родителя");
    expect(threadActionLabel("bulk-reply/reply", "Reply to 3 threads")).toBe(
      "Ответить в выбранные (3)",
    );
  });

  it("localizes choices, details, and hints for push-notifications and parentNotifications", () => {
    setLang("ru");
    const notificationsEntry: PluginThreadActionEntry = {
      key: "push-notifications/notifications",
      pluginId: "push-notifications",
      group: "20-state",
      action: {
        label: "Notifications",
        detail: "All activity",
        icon: "BellDot",
        choices: {
          hint: "Limited by a parent thread",
          items: [
            { id: "inherit", label: "Same as default", selected: true },
            { id: "all", label: "All activity", selected: false },
            { id: "input-only", label: "Needs input only", selected: false },
            { id: "muted", label: "Muted", selected: false },
            { id: "retry", label: "Retry", selected: false },
          ],
        },
        run: async () => {},
      },
    };
    const localizedNotifications =
      localizeThreadActionEntry(notificationsEntry);
    expect(localizedNotifications.action.label).toBe("Уведомления");
    expect(localizedNotifications.action.detail).toBe("Все события");
    expect(localizedNotifications.action.choices?.hint).toBe(
      "Ограничено родительским чатом",
    );
    expect(
      localizedNotifications.action.choices?.items.map((item) => item.label),
    ).toEqual([
      "Как по умолчанию",
      "Все события",
      "Только если нужен ответ",
      "Без звука",
      "Повторить",
    ]);

    const parentEntry: PluginThreadActionEntry = {
      key: "bb--core/parentNotifications",
      pluginId: "bb--core",
      group: "20-state",
      action: {
        label: "Notify parent",
        detail: "Mixed",
        icon: "Megaphone02",
        choices: {
          hint: "Applies to 2 threads with a parent",
          items: [
            { id: "auto", label: "Auto", selected: false },
            { id: "stuck", label: "When stuck", selected: false },
            { id: "off", label: "Off", selected: false },
          ],
        },
        run: async () => {},
      },
    };
    const localizedParent = localizeThreadActionEntry(parentEntry);
    expect(localizedParent.action.label).toBe("Уведомлять родителя");
    expect(localizedParent.action.detail).toBe("По-разному");
    expect(localizedParent.action.choices?.hint).toBe(
      "Применяется к чатам с родителем: 2",
    );
    expect(
      localizedParent.action.choices?.items.map((item) => item.label),
    ).toEqual(["Авто", "При остановке", "Выключены"]);
  });

  it("leaves third-party actions, unknown labels, and user section names untouched", () => {
    setLang("ru");
    expect(
      threadActionLabel("custom-plugin/deploy", "Deploy preview"),
    ).toBe("Deploy preview");
    expect(threadActionLabel("bb--core/archive", "Archive to bin")).toBe(
      "Archive to bin",
    );

    const moveEntry: PluginThreadActionEntry = {
      key: "thread-list/move",
      pluginId: "thread-list",
      group: "30-organize",
      action: {
        label: "Move to section",
        icon: "SectionMove",
        choices: {
          items: [
            { id: "threads", label: "Threads", selected: false },
            { id: "sec_1", label: "My Backend Section", selected: true },
          ],
        },
        run: async () => {},
      },
    };
    const localizedMove = localizeThreadActionEntry(moveEntry);
    expect(localizedMove.action.label).toBe("Переместить в раздел");
    expect(
      localizedMove.action.choices?.items.map((item) => item.label),
    ).toEqual(["Чаты", "My Backend Section"]);
  });

  it("translates host bulk menu strings in every supported language", () => {
    for (const lang of Object.keys(languages)) {
      setLang(lang);
      const selected = translateHostMenuText("3 threads selected");
      const reply = translateHostMenuText("Reply to 3 threads");
      const notify = translateHostMenuText("Notifications");
      const parent = translateHostMenuText("Notify parent");
      const regen = translateHostMenuText("Regenerate title");
      const srDetail = translateHostMenuText(", All activity");

      expect(selected).toBeTruthy();
      expect(selected).toContain("3");
      expect(reply).toBeTruthy();
      expect(reply).toContain("3");
      expect(notify).toBeTruthy();
      expect(parent).toBeTruthy();
      expect(regen).toBeTruthy();
      expect(srDetail?.startsWith(", ")).toBe(true);

      if (lang !== "en") {
        expect(parent).not.toBe("Notify parent");
        expect(regen).not.toBe("Regenerate title");
        expect(reply).not.toBe("Reply to 3 threads");
      }
      if (lang !== "ru" && lang !== "en") {
        expect(regen).toBe(catalogs[lang as keyof typeof catalogs]["Обновить название"]);
      }
    }
    expect(translateHostMenuText("My custom chat title")).toBeNull();
  });
});
