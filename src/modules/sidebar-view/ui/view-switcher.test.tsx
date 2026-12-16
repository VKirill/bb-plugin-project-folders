// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { defaultPrefs, type ItemStyles, type Prefs } from "../../../../preferences";
import { installTestMatchMedia } from "../../../../test-match-media";

const state = vi.hoisted(() => ({
  prefs: null as Prefs | null,
  items: {} as ItemStyles,
  savePrefs: vi.fn(async (next: Prefs) => {
    state.prefs = next;
  }),
}));

vi.mock("../../../../prefs-store", () => ({
  usePrefs: () => ({
    prefs: state.prefs ?? defaultPrefs,
    items: state.items,
    loaded: true,
    savePrefs: state.savePrefs,
    saveItem: vi.fn(),
    saveFolderNotifications: vi.fn(),
  }),
}));

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../../app"));
});
afterEach(() => {
  cleanup();
  state.prefs = null;
  state.items = {};
  state.savePrefs.mockClear();
  localStorage.clear();
  document.documentElement.lang = "";
});

const DAY = 24 * 60 * 60 * 1000;
const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project",
};

const makeThread = (
  id: string,
  envId: string | null,
  over: Partial<PluginSidebarThread> = {},
): PluginSidebarThread =>
  ({
    id,
    projectId: "p1",
    title: `Chat ${id}`,
    titleFallback: null,
    displayTitle: `Chat ${id}`,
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
      goals: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    href: `/projects/p1/threads/${id}`,
    isHidden: false,
    environment: envId
      ? {
          id: envId,
          name: null,
          branchName: null,
          path: `/work/${envId}`,
          isWorktree: false,
          providerId: null,
          workspaceDisplayKind: null,
        }
      : null,
    experimental_workEnvironmentIds: [],
    host: { id: "h1", name: "Mini", experimental_icon: "Laptop" },
    createdAt: Date.now() - 60_000,
    updatedAt: Date.now() - 60_000,
    lastReadAt: null,
    latestAttentionAt: Date.now() - 60_000,
    experimental_statusChangedAt: Date.now() - 60_000,
    ...over,
  }) as PluginSidebarThread;

function mountTree(
  threads: PluginSidebarThread[],
  folders: Array<
    Omit<typeof root, "parentId"> & {
      parentId: string | null;
      kind?: "folder" | "group";
    }
  >,
  bindings: Record<string, string>,
  activeThreadId: string | null = null,
) {
  return renderSlot(
    app.threadLists[0]!,
    {
      activeThreadId,
      activeProjectId: null,
      isCompactViewport: false,
      experimental_scrollElement: document.createElement("div"),
      onNavigate() {},
    },
    {
      sidebarThreads: { threads, projects: [] },
      rpc: {
        list: () => ({
          roots: [root],
          folders,
          bindings,
          places: {},
          errors: [],
          machines: [{ id: "h1", name: "Mini", connected: true }],
        }),
      },
    },
  );
}

describe("sidebar view switcher and inactive section folding", () => {
  it("hides the view switcher by default and keeps New project as first child when enabled", async () => {
    localStorage.setItem("project-folders:language", "ru");
    state.prefs = structuredClone(defaultPrefs);
    const hiddenView = mountTree([], [], {});
    await hiddenView.findByRole("button", { name: "Новый проект" });
    expect(hiddenView.queryByRole("group", { name: "Вид списка" })).toBeNull();
    hiddenView.lifecycle.unmount();

    state.prefs = {
      ...structuredClone(defaultPrefs),
      view: { ...defaultPrefs.view, showViewSwitcher: true },
    };
    const shownView = mountTree([], [], {});
    const newProjectBtn = await shownView.findByRole("button", {
      name: "Новый проект",
    });
    expect(shownView.baseElement.querySelector(".pf-tree")?.firstElementChild).toBe(
      newProjectBtn,
    );
    const group = shownView.getByRole("group", { name: "Вид списка" });
    expect(group).toBeTruthy();
    fireEvent.click(shownView.getByRole("button", { name: "Чаты" }));
    expect(state.savePrefs).toHaveBeenCalledWith(
      expect.objectContaining({
        view: expect.objectContaining({ sidebarMode: "chats" }),
      }),
    );
    shownView.lifecycle.unmount();
  });

  it("renders flat recent chats in Chats mode while excluding hidden sections", async () => {
    localStorage.setItem("project-folders:language", "ru");
    state.prefs = {
      ...structuredClone(defaultPrefs),
      view: {
        ...defaultPrefs.view,
        showViewSwitcher: true,
        sidebarMode: "chats",
      },
    };
    state.items = { "f:s-hidden": { hidden: true } };
    const folders = [
      { ...root, id: "s-vis", name: "VisibleSec", path: "/work/vis" },
      { ...root, id: "s-hidden", name: "HiddenSec", path: "/work/hid" },
    ];
    const threads = [
      makeThread("visible-chat", "e-vis", { title: "Видимый чат", displayTitle: "Видимый чат" }),
      makeThread("hidden-chat", "e-hid", { title: "Скрытый чат", displayTitle: "Скрытый чат" }),
    ];
    const view = mountTree(threads, folders, {
      "e-vis": "s-vis",
      "e-hid": "s-hidden",
    });
    expect(await view.findByText("Видимый чат")).toBeTruthy();
    expect(view.queryByText("Скрытый чат")).toBeNull();
    expect(view.queryByText("VisibleSec")).toBeNull();
    view.lifecycle.unmount();
  });

  it("folds inactive sections behind «Показать разделы (N)» and expands on click", async () => {
    localStorage.setItem("project-folders:language", "ru");
    state.prefs = {
      ...structuredClone(defaultPrefs),
      chatList: {
        ...defaultPrefs.chatList,
        hideInactiveSectionDays: 14,
        minVisibleSections: 1,
      },
    };
    const folders = [
      { ...root, id: "s-active", name: "Активный раздел", path: "/work/active" },
      { ...root, id: "s-old-1", name: "Старый раздел 1", path: "/work/old1" },
      { ...root, id: "s-old-2", name: "Старый раздел 2", path: "/work/old2" },
    ];
    const now = Date.now();
    const threads = [
      makeThread("t-new", "e-active", {
        updatedAt: now - DAY,
        latestAttentionAt: now - DAY,
      }),
      makeThread("t-old", "e-old-1", {
        createdAt: now - 40 * DAY,
        updatedAt: now - 30 * DAY,
        latestAttentionAt: now - 30 * DAY,
        experimental_statusChangedAt: now - 30 * DAY,
      }),
    ];
    const view = mountTree(threads, folders, {
      "e-active": "s-active",
      "e-old-1": "s-old-1",
    });
    expect(await view.findByText("Активный раздел")).toBeTruthy();
    expect(view.queryByText("Старый раздел 1")).toBeNull();
    expect(view.queryByText("Старый раздел 2")).toBeNull();

    const expandBtn = view.getByRole("button", { name: "Показать разделы (2)" });
    fireEvent.click(expandBtn);

    expect(await view.findByText("Старый раздел 1")).toBeTruthy();
    expect(view.getByText("Старый раздел 2")).toBeTruthy();
    expect(view.getByRole("button", { name: "Свернуть разделы" })).toBeTruthy();
    view.lifecycle.unmount();
  });

  it("keeps at least minVisibleSections recent subsections/groups visible inside a parent section", async () => {
    localStorage.setItem("project-folders:language", "ru");
    state.prefs = {
      ...structuredClone(defaultPrefs),
      chatList: {
        ...defaultPrefs.chatList,
        autoCollapseInactive: false,
        hideInactiveSectionDays: 7,
        minVisibleSections: 3,
      },
    };
    const folders = [
      { ...root, id: "parent", name: "Родительский раздел", path: "/work/parent" },
      { ...root, id: "sub-1", parentId: "parent", name: "Недавний подраздел", path: "/work/parent/1" },
      { ...root, id: "sub-2", parentId: "parent", name: "Группа 1", path: "@group/sub-2", kind: "group" as const },
      { ...root, id: "sub-3", parentId: "parent", name: "Средний подраздел", path: "/work/parent/3" },
      { ...root, id: "sub-4", parentId: "parent", name: "Очень старый подраздел", path: "/work/parent/4" },
    ];
    const now = Date.now();
    const threads = [
      makeThread("t1", "e1", {
        createdAt: now - 30 * DAY,
        updatedAt: now - 10 * DAY,
        latestAttentionAt: now - 10 * DAY,
        experimental_statusChangedAt: now - 10 * DAY,
      }),
      makeThread("t2", "e2", {
        createdAt: now - 30 * DAY,
        updatedAt: now - 15 * DAY,
        latestAttentionAt: now - 15 * DAY,
        experimental_statusChangedAt: now - 15 * DAY,
      }),
      makeThread("t3", "e3", {
        createdAt: now - 30 * DAY,
        updatedAt: now - 20 * DAY,
        latestAttentionAt: now - 20 * DAY,
        experimental_statusChangedAt: now - 20 * DAY,
      }),
      makeThread("t4", "e4", {
        createdAt: now - 60 * DAY,
        updatedAt: now - 50 * DAY,
        latestAttentionAt: now - 50 * DAY,
        experimental_statusChangedAt: now - 50 * DAY,
      }),
    ];
    const view = mountTree(threads, folders, {
      e1: "sub-1",
      e2: "sub-2",
      e3: "sub-3",
      e4: "sub-4",
    });

    expect(await view.findByText("Родительский раздел")).toBeTruthy();
    expect(view.getByText("Недавний подраздел")).toBeTruthy();
    expect(view.getByText("Группа 1")).toBeTruthy();
    expect(view.getByText("Средний подраздел")).toBeTruthy();
    expect(view.queryByText("Очень старый подраздел")).toBeNull();
    expect(view.getByRole("button", { name: "Показать разделы (1)" })).toBeTruthy();
    view.lifecycle.unmount();
  });
});
