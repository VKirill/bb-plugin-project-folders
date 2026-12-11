// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { installTestMatchMedia, setCompactViewport } from "../../../../test-match-media";

let app: Awaited<ReturnType<typeof loadPluginApp>>;

beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../../app"));
});

afterEach(() => {
  setCompactViewport(false);
  cleanup();
  localStorage.clear();
  document.documentElement.lang = "";
});

function makeThread(overrides: Partial<PluginSidebarThread> = {}): PluginSidebarThread {
  const now = Date.now();
  const id = overrides.id ?? "t1";
  const projectId = overrides.projectId ?? "p1";
  return {
    id,
    projectId,
    title: "Chat Alpha",
    titleFallback: null,
    displayTitle: overrides.title ?? "Chat Alpha",
    parentThreadId: null,
    lifecycleOwnerThreadId: null,
    parentNotifications: "auto",
    sourceThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "codex",
    status: "idle",
    runtimeStatus: "idle",
    queuedWork: "none",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    href: `/projects/${projectId}/threads/${id}`,
    isHidden: false,
    environment: {
      id: "e1",
      name: null,
      branchName: null,
      path: "/work",
      isWorktree: false,
      providerId: null,
      workspaceDisplayKind: null,
    },
    experimental_workEnvironmentIds: [],
    host: { id: "h1", name: "Mini", experimental_icon: "Laptop" },
    createdAt: now,
    updatedAt: now,
    lastReadAt: now,
    latestAttentionAt: now,
    experimental_statusChangedAt: now,
    ...overrides,
  };
}

const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project",
};

describe("localized thread action menus & portaled submenus", () => {
  it("localizes all BB core and push-notifications rows in Russian and portals submenus outside parent menu", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const chosenNotification = vi.fn();

    const view = renderSlot(
      app.threadLists[0]!,
      {
        activeThreadId: null,
        activeProjectId: null,
        isCompactViewport: false,
        experimental_scrollElement: document.createElement("div"),
        onNavigate() {},
      },
      {
        sidebarThreads: { threads: [makeThread()], projects: [] },
        threadActions: (target, { requestRename }) => [
          {
            key: "bb--core/split",
            pluginId: "bb--core",
            group: "10-open",
            action: { label: "Open in split", icon: "Columns2", run: async () => {} },
          },
          {
            key: "bb--core/copyLink",
            pluginId: "bb--core",
            group: "10-open",
            action: { label: "Copy link", icon: "Copy", run: async () => {} },
          },
          {
            key: "bb--core/pin",
            pluginId: "bb--core",
            group: "20-state",
            action: { label: "Pin", icon: "Pin", run: async () => {} },
          },
          {
            key: "push-notifications/notifications",
            pluginId: "push-notifications",
            group: "20-state",
            action: {
              label: "Notifications",
              detail: "All activity",
              icon: "push-notifications/ringing",
              choices: {
                items: [
                  { id: "inherit", label: "Same as default", selected: true },
                  { id: "all", label: "All activity", selected: false },
                  { id: "input-only", label: "Needs input only", selected: false },
                  { id: "muted", label: "Muted", selected: false },
                ],
              },
              run: async (value?: string) => {
                chosenNotification(value);
              },
            },
          },
          {
            key: "bb--core/parentNotifications",
            pluginId: "bb--core",
            group: "20-state",
            action: {
              label: "Notify parent",
              detail: "Auto",
              icon: "Megaphone02",
              choices: {
                items: [
                  { id: "auto", label: "Auto", selected: true },
                  { id: "stuck", label: "When stuck", selected: false },
                  { id: "off", label: "Off", selected: false },
                ],
              },
              run: async () => {},
            },
          },
          {
            key: "bb--core/rename",
            pluginId: "bb--core",
            group: "30-organize",
            action: {
              label: "Rename",
              icon: "Edit",
              run: async () => requestRename(target.id),
            },
          },
          {
            key: "bb--core/regenerateTitle",
            pluginId: "bb--core",
            group: "30-organize",
            action: { label: "Regenerate title", icon: "RotateCcw", run: async () => {} },
          },
          {
            key: "third-party/custom",
            pluginId: "third-party",
            group: "40-settings",
            action: { label: "Custom Plugin Action", icon: "Sparkles", run: async () => {} },
          },
          {
            key: "bb--core/archive",
            pluginId: "bb--core",
            group: "50-lifecycle",
            action: { label: "Archive", icon: "Archive", run: async () => {} },
          },
          {
            key: "bb--core/delete",
            pluginId: "bb--core",
            group: "50-lifecycle",
            action: {
              label: "Delete",
              icon: "Trash2",
              variant: "destructive",
              run: async () => {},
            },
          },
        ],
        rpc: {
          list: () => ({ folders: [], roots: [root], bindings: {}, errors: [] }),
        },
      },
    );

    fireEvent.contextMenu(await view.findByText("Chat Alpha"));

    const parentMenu = await view.findByRole("menu");
    expect(parentMenu.getAttribute("data-bb-ru-skip")).toBe("");
    expect(await view.findByRole("menuitem", { name: "Открыть в разделении" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Скопировать ссылку" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Закрепить" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: /^Уведомления/ })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: /^Уведомлять родителя/ })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Переименовать" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Обновить название" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Переместить в подраздел…" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Custom Plugin Action" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "В архив" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Удалить" })).toBeTruthy();

    // Open Notifications submenu and verify it is portaled outside parentMenu
    // and sizes plugin asset icons (e.g. push-notifications/ringing) to 16px (size-4).
    const notifTrigger = view.getByRole("menuitem", { name: /^Уведомления/ });
    const notifIcon = notifTrigger.querySelector('[data-icon="push-notifications/ringing"]');
    expect(notifIcon?.className).toContain("size-4");
    expect(notifTrigger.className).toContain("[&_[data-icon-root]]:size-4");
    fireEvent.click(notifTrigger);

    const mutedItem = await view.findByRole("menuitem", { name: "Без звука" });
    const submenu = mutedItem.closest('[role="menu"]');
    expect(submenu).toBeTruthy();
    expect(submenu).not.toBe(parentMenu);
    expect(parentMenu.contains(submenu)).toBe(false);
    expect(view.getByRole("menuitem", { name: "Как по умолчанию" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Все события" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Только если нужен ответ" })).toBeTruthy();

    fireEvent.click(mutedItem);
    await waitFor(() => expect(chosenNotification).toHaveBeenCalledWith("muted"));

    // Dynamic language switch updates the menu immediately on next open.
    act(() => {
      localStorage.setItem("project-folders:language", "de");
      window.dispatchEvent(new Event("project-folders:language"));
    });
    fireEvent.contextMenu(view.getByText("Chat Alpha"));
    expect(await view.findByRole("menuitem", { name: /^Benachrichtigungen/ })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: /^Übergeordneten benachrichtigen/ })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "Titel neu generieren" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "In einen Bereich verschieben…" })).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("localizes the ellipsis dropdown menu and portals its submenu outside the parent menu", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const chosenParent = vi.fn();

    const view = renderSlot(
      app.threadLists[0]!,
      {
        activeThreadId: null,
        activeProjectId: null,
        isCompactViewport: false,
        experimental_scrollElement: document.createElement("div"),
        onNavigate() {},
      },
      {
        sidebarThreads: { threads: [makeThread()], projects: [] },
        threadActions: () => [
          {
            key: "bb--core/parentNotifications",
            pluginId: "bb--core",
            group: "20-state",
            action: {
              label: "Notify parent",
              detail: "When stuck",
              icon: "Megaphone02",
              choices: {
                items: [
                  { id: "auto", label: "Auto", selected: false },
                  { id: "stuck", label: "When stuck", selected: true },
                  { id: "off", label: "Off", selected: false },
                ],
              },
              run: async (value?: string) => {
                chosenParent(value);
              },
            },
          },
          {
            key: "bb--core/regenerateTitle",
            pluginId: "bb--core",
            group: "30-organize",
            action: { label: "Regenerate title", icon: "RotateCcw", run: async () => {} },
          },
        ],
        rpc: {
          list: () => ({ folders: [], roots: [root], bindings: {}, errors: [] }),
        },
      },
    );

    const trigger = await view.findByRole("button", { name: "Действия чата" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });

    const parentMenu = await view.findByRole("menu");
    expect(await view.findByRole("menuitem", { name: "Обновить название" })).toBeTruthy();
    const parentNotifTrigger = view.getByRole("menuitem", {
      name: /^Уведомлять родителя/,
    });
    fireEvent.click(parentNotifTrigger);

    const offChoice = await view.findByRole("menuitem", { name: "Выключены" });
    const submenu = offChoice.closest('[role="menu"]');
    expect(submenu).toBeTruthy();
    expect(submenu).not.toBe(parentMenu);
    expect(parentMenu.contains(submenu)).toBe(false);
    expect(view.getByRole("menuitem", { name: "Авто" })).toBeTruthy();
    expect(view.getByRole("menuitem", { name: "При остановке" })).toBeTruthy();

    fireEvent.click(offChoice);
    await waitFor(() => expect(chosenParent).toHaveBeenCalledWith("off"));

    view.lifecycle.unmount();
  });

  it("localizes host bulk context menu items in Russian when multiple chats are selected", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const t1 = makeThread({ id: "t1", title: "Chat One" });
    const t2 = makeThread({ id: "t2", title: "Chat Two" });

    const view = renderSlot(
      app.threadLists[0]!,
      {
        activeThreadId: null,
        activeProjectId: null,
        isCompactViewport: false,
        experimental_scrollElement: document.createElement("div"),
        onNavigate() {},
      },
      {
        sidebarThreads: { threads: [t1, t2], projects: [] },
        threadBulkActions: () => [
          {
            key: "bulk-reply/reply",
            pluginId: "bulk-reply",
            group: "10-open",
            action: { label: "Reply to 2 threads", icon: "ArrowTurnBackward", run: async () => {} },
          },
          {
            key: "push-notifications/notifications",
            pluginId: "push-notifications",
            group: "20-state",
            action: { label: "Notifications", icon: "BellDot", run: async () => {} },
          },
          {
            key: "bb--core/parentNotifications",
            pluginId: "bb--core",
            group: "20-state",
            action: { label: "Notify parent", icon: "Megaphone02", run: async () => {} },
          },
          {
            key: "bb--core/archive",
            pluginId: "bb--core",
            group: "50-lifecycle",
            action: { label: "Archive 2 threads", icon: "Archive", run: async () => {} },
          },
          {
            key: "bb--core/delete",
            pluginId: "bb--core",
            group: "50-lifecycle",
            action: {
              label: "Delete 2 threads",
              icon: "Trash2",
              variant: "destructive",
              run: async () => {},
            },
          },
        ],
        rpc: {
          list: () => ({ folders: [], roots: [root], bindings: {}, errors: [] }),
        },
      },
    );

    const row1 = await view.findByText("Chat One");
    const row2 = await view.findByText("Chat Two");
    fireEvent.click(row1, { shiftKey: true });
    fireEvent.click(row2, { shiftKey: true });

    fireEvent.contextMenu(row2);

    await waitFor(() => {
      const menu = view.getByRole("menu", {
        name: "Действия для выбранных (2)",
      });
      expect(menu.getAttribute("data-bb-ru-skip")).toBe("");
      expect(view.getByRole("menuitem", { name: "Ответить в выбранные (2)" })).toBeTruthy();
      expect(view.getByRole("menuitem", { name: "Уведомления" })).toBeTruthy();
      expect(view.getByRole("menuitem", { name: "Уведомлять родителя" })).toBeTruthy();
      expect(view.getByRole("menuitem", { name: "В архив (2)" })).toBeTruthy();
      expect(view.getByRole("menuitem", { name: "Удалить (2)" })).toBeTruthy();
      expect(
        view.getByRole("menuitem", { name: "Переместить выбранные в раздел…" }),
      ).toBeTruthy();
      expect(view.getByRole("menuitem", { name: "Снять выделение" })).toBeTruthy();
    });

    view.lifecycle.unmount();
  });
});
