// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import {
  hostThreadActions,
  installHostThreadActions,
  removeHostThreadActions,
} from "./test-host-thread-actions";
import { installTestMatchMedia } from "./test-match-media";
import type {
  ThreadActionTargetSource,
  ThreadMenuEntry,
} from "./src/modules/chat-list";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const thread: PluginSidebarThread = {
  id: "t1",
  projectId: "p1",
  title: "Example chat",
  titleFallback: null,
  parentThreadId: null,
  sectionId: null,
  originKind: null,
  originPluginId: null,
  providerId: "codex",
  hasPendingInteraction: false,
  activity: {
    workflows: 0,
    backgroundAgents: 0,
    backgroundCommands: 0,
    planMode: 0,
    goals: 0,
  },
  indicator: "none",
  indicatorLabel: null,
  isUnread: false,
  isPinned: false,
  isArchived: false,
  environment: {
    id: "e1",
    name: null,
    branchName: null,
    providerId: null,
    workspaceDisplayKind: null,
  },
  host: { id: "h1", name: "Mini" },
  createdAt: Date.now(),
  updatedAt: Date.now(),
  lastReadAt: Date.now(),
  latestAttentionAt: Date.now(),
};
const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project",
};

/** A section of another device: a chat filed there works somewhere else. */
const elsewhere = {
  ...root,
  id: "f9",
  hostId: "h2",
  path: "/srv/work",
  name: "Server",
};

function mount({
  places = {},
  folders = [],
  row = thread,
}: {
  places?: Record<string, string>;
  folders?: object[];
  row?: PluginSidebarThread;
} = {}) {
  return renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [row], projects: [] },
      rpc: {
        list: () => ({ folders, roots: [root], bindings: {}, places }),
      } as never,
    },
  );
}

/** Install bb's thread actions and open the chat row's menu. */
async function openNativeMenu(options: Parameters<typeof mount>[0] = {}) {
  removeHostThreadActions();
  installHostThreadActions();
  const view = mount(options);
  fireEvent.contextMenu(await view.findByText("Example chat"));
  await waitFor(() =>
    expect(view.getAllByRole("menuitem").length).toBeGreaterThan(0),
  );
  return view;
}

const rowLabels = (view: ReturnType<typeof mount>) =>
  view.getAllByRole("menuitem").map((row) => row.textContent);

it("shows every action bb and the installed plugins register, in bb's groups", async () => {
  const view = await openNativeMenu();
  expect(rowLabels(view)).toEqual([
    "Copy link",
    "Pin",
    "Mark as unread",
    "Notifications",
    "Rename",
    "Regenerate title",
    "Move to section…",
    "Archive",
    "Delete",
  ]);
  view.lifecycle.unmount();
});

it("shows bb's own rows in the plugin's language and leaves third-party rows alone", async () => {
  localStorage.setItem("project-folders:language", "ru");
  const view = await openNativeMenu();
  expect(rowLabels(view)).toEqual([
    "Скопировать ссылку",
    "Закрепить",
    "Отметить непрочитанным",
    "Notifications",
    "Переименовать",
    "Обновить название",
    "Переместить в подраздел…",
    "В архив",
    "Удалить",
  ]);
  fireEvent.click(view.getByRole("menuitem", { name: "Notifications" }));
  expect(
    view
      .getAllByRole("menuitemradio")
      .map((row) => row.textContent),
  ).toEqual([
    "Same as default",
    "All activity",
    "Needs input only",
    "Muted",
  ]);
  view.lifecycle.unmount();
});

it("separates bb's groups and keeps this plugin's row in organize", async () => {
  const view = await openNativeMenu();
  // open | state | organize | lifecycle.
  expect(
    view.getByRole("menu").querySelectorAll('[role="separator"]'),
  ).toHaveLength(3);
  const rows = view.getAllByRole("menuitem");
  const rename = rows.findIndex((row) => row.textContent === "Rename");
  const move = rows.findIndex((row) => row.textContent === "Move to section…");
  expect(move).toBe(rename + 2);
  view.lifecycle.unmount();
});

it("adds File back where it works for a chat filed away from its folder", async () => {
  const view = await openNativeMenu({ places: { t1: "f9" }, folders: [elsewhere] });
  expect(view.getByRole("menuitem", { name: "File back where it works" })).toBeTruthy();
  view.lifecycle.unmount();
});

it("runs the picked value of a choice action", async () => {
  const chosen = vi.fn();
  const entries = (
    target: { id: string },
    options: { requestRename?(threadId: string): void },
  ): ThreadMenuEntry[] =>
    hostThreadActions(target, {
      requestRename: options.requestRename ?? (() => undefined),
    }).map((entry) =>
      entry.key === "push-notifications/notifications"
        ? { ...entry, action: { ...entry.action, run: chosen } }
        : entry,
    );
  removeHostThreadActions();
  installHostThreadActions(entries);
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Example chat"));
  fireEvent.click(
    await view.findByRole("menuitem", { name: "Notifications" }),
  );
  fireEvent.click(await view.findByRole("menuitemradio", { name: "Muted" }));
  await waitFor(() => expect(chosen).toHaveBeenCalledWith("muted"));
  view.lifecycle.unmount();
});

it("keeps a disabled choice action from opening or running", async () => {
  const chosen = vi.fn();
  const entries = (
    target: { id: string },
    options: { requestRename?(threadId: string): void },
  ): ThreadMenuEntry[] =>
    hostThreadActions(target, {
      requestRename: options.requestRename ?? (() => undefined),
    }).map((entry) =>
      entry.key === "push-notifications/notifications"
        ? {
            ...entry,
            action: { ...entry.action, disabled: true, run: chosen },
          }
        : entry,
    );
  removeHostThreadActions();
  installHostThreadActions(entries);
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Example chat"));
  const trigger = await view.findByRole("menuitem", { name: "Notifications" });
  expect(trigger.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(trigger);
  expect(chosen).not.toHaveBeenCalled();
  expect(view.queryAllByRole("menuitemradio")).toHaveLength(0);
  view.lifecycle.unmount();
});

it("evaluates bb's actions against the thread fields they read", async () => {
  const seen: ThreadActionTargetSource[] = [];
  // BB 0.51's sidebar payload carries fields the 0.4.104 typings lack.
  const rich = {
    ...thread,
    status: "active",
    pinnedAt: 1_700_000_000_000,
    archivedAt: null,
    isPinned: true,
    environment: { ...thread.environment, path: "/work/checkout" },
  } as unknown as PluginSidebarThread;
  removeHostThreadActions();
  installHostThreadActions((target, options) => {
    seen.push(target);
    return hostThreadActions(target, {
      requestRename: options.requestRename ?? (() => undefined),
    });
  });
  const view = mount({ row: rich });
  fireEvent.contextMenu(await view.findByText("Example chat"));
  await waitFor(() =>
    expect(view.getAllByRole("menuitem").length).toBeGreaterThan(0),
  );
  expect(seen.at(-1)).toEqual({
    id: "t1",
    projectId: "p1",
    parentThreadId: null,
    archivedAt: null,
    pinnedAt: 1_700_000_000_000,
    sectionId: null,
    isUnread: false,
    status: "active",
    environment: { id: "e1", path: "/work/checkout" },
  });
  view.lifecycle.unmount();
});

it("hands Rename to the row's own inline editor", async () => {
  const view = await openNativeMenu();
  fireEvent.click(view.getByRole("menuitem", { name: "Rename" }));
  const input = await view.findByRole("textbox", { name: "Rename" });
  expect((input as HTMLInputElement).value).toBe("Example chat");
  view.lifecycle.unmount();
});

it("keeps the plugin's own rows where bb has no thread actions", async () => {
  removeHostThreadActions();
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Example chat"));
  await waitFor(() => view.getByRole("menuitem", { name: "Rename" }));
  expect(rowLabels(view)).toEqual([
    "Rename",
    "Pin",
    "Mark as unread",
    "Move to section…",
    "Archive",
    "Delete…",
  ]);
  view.lifecycle.unmount();
});