// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { installTestMatchMedia } from "./test-match-media";
import { defaultPrefs } from "./preferences";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
}, 60_000);
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const switcherPrefs = {
  ...defaultPrefs,
  view: { ...defaultPrefs.view, showViewSwitcher: true },
};
const recent = Date.now() - 60_000;
const chat = (
  id: string,
  projectId: string,
  env: string,
  opts: {
    parentThreadId?: string | null;
    isUnread?: boolean;
    indicator?: string;
    hostId?: string;
  } = {},
) =>
  ({
    id,
    projectId,
    title: id,
    titleFallback: null,
    displayTitle: id,
    parentThreadId: opts.parentThreadId ?? null,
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
    indicator: opts.indicator ?? (opts.isUnread ? "unread-success" : "none"),
    indicatorLabel: null,
    isUnread: opts.isUnread ?? false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    href: `/projects/${projectId}/threads/${id}`,
    isHidden: false,
    environment: {
      id: env,
      name: null,
      branchName: null,
      path: `/work/${env}`,
      isWorktree: false,
      providerId: null,
      workspaceDisplayKind: null,
    },
    experimental_workEnvironmentIds: [],
    host: {
      id: opts.hostId ?? "h1",
      name: opts.hostId === "h2" ? "Server" : "Mini",
      experimental_icon: "Laptop",
    },
    createdAt: recent,
    updatedAt: recent,
    lastReadAt: recent,
    latestAttentionAt: recent,
    experimental_statusChangedAt: recent,
  }) as unknown as PluginSidebarThread;

const roots = [
  { id: "p1", projectId: "p1", hostId: "h1", parentId: null, path: "/work", name: "Work" },
  { id: "p2", projectId: "p2", hostId: "h1", parentId: null, path: "/side", name: "Side" },
];
const folders = [
  { id: "f1", projectId: "p1", hostId: "h1", parentId: null, path: "/work/api", name: "API" },
  { id: "f2", projectId: "p2", hostId: "h1", parentId: null, path: "/side/web", name: "Web" },
];

function mountSharedGroup({
  machinesView = true,
  sectionLimit = 0,
  threads = [],
}: {
  machinesView?: boolean;
  sectionLimit?: number;
  threads?: PluginSidebarThread[];
} = {}) {
  const localRoot = roots[0]!;
  const remoteRoot = { ...localRoot, id: "p1-remote", hostId: "h2", path: "/srv/work" };
  const group = {
    ...folders[0]!,
    id: "shared",
    path: "@group/shared",
    name: "Services",
    kind: "group",
  };
  const localSection = { ...folders[0]!, parentId: group.id, name: "Local API" };
  const remoteSection = {
    ...localSection,
    id: "f-remote",
    hostId: "h2",
    path: "/srv/work/api",
    name: "Remote API",
  };
  const newSection = {
    ...remoteSection,
    id: "f-new",
    sort: 1,
    path: "/srv/work/worker",
    name: "Worker",
  };
  let created = false;
  const places: Record<string, string> = {};
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads, projects: [{ id: "p1", name: "Work" }] },
      rpc: {
        list: () => ({
          folders: [
            group, localSection, remoteSection, ...(created ? [newSection] : []),
          ],
          roots: [localRoot, remoteRoot],
          machines: [
            { id: "h1", name: "Mini", connected: true },
            { id: "h2", name: "Server", connected: true },
          ],
          bindings: { "e-local": localSection.id },
          places: { ...places },
          errors: [],
        }),
        prefs_get: () => ({
          prefs: {
            ...switcherPrefs,
            view: { ...switcherPrefs.view, groupByMachine: machinesView },
            chatList: {
              ...switcherPrefs.chatList,
              autoCollapseInactive: false,
              sectionLimit,
              sortSectionsByActivity: false,
            },
          },
          items: {},
          stored: true,
        }),
        prefs_save: () => ({ ok: true }),
        thread_place: ({ threadId, folderId }) => {
          places[threadId] = folderId;
          return { ok: true };
        },
        locations: () => ({
          locations: [
            { hostId: "h1", name: "Mini", path: "/work", available: true, reason: null },
            { hostId: "h2", name: "Server", path: "/srv/work", available: true, reason: null },
          ],
        }),
        archive_matches: () => ({ archives: [] }),
        create: () => {
          created = true;
          return newSection;
        },
      },
    },
  );
  return {
    ...view,
    machine: (hostId: string) =>
      within(view.container.querySelector(`[data-machine-id="${hostId}"]`) as HTMLElement),
  };
}

function seedExpandedBranches(...ids: string[]) {
  localStorage.setItem("project-folders:expanded-chats", JSON.stringify(ids));
}

describe("bulk collapse and expand", () => {
  it("expands default-folded subthreads explicitly and retains the expansion on reload", async () => {
    const threads = [
      chat("parent", "p1", "e-local"),
      chat("child", "p1", "e-local", { parentThreadId: "parent" }),
    ];
    const view = mountSharedGroup({ threads });
    expect(await view.findByText("parent")).toBeTruthy();
    expect(view.queryByText("child")).toBeNull();

    // Threads has no folder targets that could mask the button's branch state.
    fireEvent.click(view.getByRole("button", { name: "Threads" }));
    await view.findByRole("button", { name: "Threads", pressed: true });
    fireEvent.click(view.getByRole("button", { name: "Expand all" }));
    expect(view.getByText("child")).toBeTruthy();
    view.lifecycle.unmount();

    const remounted = mountSharedGroup({ threads });
    expect(await remounted.findByText("child")).toBeTruthy();
    remounted.lifecycle.unmount();
  });

  it("toggles collapse all and restores previous open/collapsed state in Tree mode", async () => {
    seedExpandedBranches("parent-1", "parent-2");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("parent-1", "p1", "e1"),
            chat("child-1", "p1", "e1", { parentThreadId: "parent-1" }),
            chat("parent-2", "p1", "e1"),
            chat("child-2", "p1", "e1", { parentThreadId: "parent-2" }),
            chat("side-chat", "p2", "e2"),
          ],
          projects: [
            { id: "p1", name: "Work" },
            { id: "p2", name: "Side" },
          ],
        },
        rpc: {
          list: () => ({
            folders,
            roots,
            bindings: { e1: "f1", e2: "f2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("child-1")).toBeTruthy();
    expect(view.getByText("child-2")).toBeTruthy();
    expect(view.getByText("Web")).toBeTruthy();

    fireEvent.click(view.getByText("Side"));
    expect(view.queryByText("Web")).toBeNull();
    const parent2Row = view.getByText("parent-2").closest(".pf-thread")!;
    fireEvent.click(parent2Row.querySelector(".pf-branch-toggle")!);
    expect(view.queryByText("child-2")).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    expect(view.queryByText("API")).toBeNull();
    expect(view.queryByText("parent-1")).toBeNull();

    fireEvent.click(
      view.getByRole("button", { name: "Restore previous state" }),
    );
    expect(view.getByText("API")).toBeTruthy();
    expect(view.getByText("child-1")).toBeTruthy();
    expect(view.queryByText("Web")).toBeNull();
    expect(view.queryByText("child-2")).toBeNull();

    view.lifecycle.unmount();
  });

  it("expands all without a snapshot after manual top-down collapse of root", async () => {
    seedExpandedBranches("parent-1");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("parent-1", "p1", "e1"),
            chat("child-1", "p1", "e1", { parentThreadId: "parent-1" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: [folders[0]!],
            roots: [roots[0]!],
            bindings: { e1: "f1" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("child-1")).toBeTruthy();
    fireEvent.click(view.getByText("Work"));
    expect(view.queryByText("API")).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Expand all" }));
    expect(view.getByText("API")).toBeTruthy();
    expect(view.getByText("child-1")).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("does not revive expired auto-collapsed sections on restore and clears snapshot after manual toggle", async () => {
    const expiredAt = Date.now() - 48 * 60 * 60 * 1000;
    localStorage.setItem(
      "project-folders:collapsed",
      JSON.stringify({ f2: { collapsed: false, at: expiredAt } }),
    );
    const oldChat = {
      ...chat("ancient", "p2", "e2"),
      createdAt: expiredAt,
      updatedAt: expiredAt,
      lastReadAt: expiredAt,
      latestAttentionAt: expiredAt,
    } as unknown as PluginSidebarThread;

    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [chat("fresh", "p1", "e1"), oldChat],
          projects: [
            { id: "p1", name: "Work" },
            { id: "p2", name: "Side" },
          ],
        },
        rpc: {
          list: () => ({
            folders,
            roots,
            bindings: { e1: "f1", e2: "f2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("fresh")).toBeTruthy();
    expect(view.queryByText("ancient")).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    fireEvent.click(
      view.getByRole("button", { name: "Restore previous state" }),
    );
    expect(view.getByText("fresh")).toBeTruthy();
    expect(view.queryByText("ancient")).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    fireEvent.click(view.getByText("Work"));
    fireEvent.click(view.getByText("Work"));
    expect(view.getByRole("button", { name: "Expand all" })).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("toggles collapse and restores previous state in Chats mode including 3-level nested threads", async () => {
    seedExpandedBranches("p1-chat", "c1-chat", "parent-2");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("p1-chat", "p1", "e1"),
            chat("c1-chat", "p1", "e1", { parentThreadId: "p1-chat" }),
            chat("g1-chat", "p1", "e1", { parentThreadId: "c1-chat" }),
            chat("parent-2", "p1", "e1"),
            chat("child-2", "p1", "e1", { parentThreadId: "parent-2" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: [folders[0]!],
            roots: [roots[0]!],
            bindings: { e1: "f1" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    fireEvent.click(await view.findByRole("button", { name: /Threads/ }));
    await view.findByRole("button", { name: /Threads/, pressed: true });
    expect(await view.findByText("g1-chat")).toBeTruthy();
    expect(view.getByText("child-2")).toBeTruthy();

    // Manually collapse parent-2 first.
    const parent2Row = view.getByText("parent-2").closest(".pf-thread")!;
    fireEvent.click(parent2Row.querySelector(".pf-branch-toggle")!);
    expect(view.queryByText("child-2")).toBeNull();

    // Collapse all -> restores previous state keeping parent-2 collapsed.
    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    expect(view.queryByText("c1-chat")).toBeNull();
    fireEvent.click(
      view.getByRole("button", { name: "Restore previous state" }),
    );
    expect(view.getByText("g1-chat")).toBeTruthy();
    expect(view.queryByText("child-2")).toBeNull();

    // Manually collapse top p1-chat -> toggle immediately becomes "Expand all" (no top-down trap).
    const p1Row = view.getByText("p1-chat").closest(".pf-thread")!;
    fireEvent.click(p1Row.querySelector(".pf-branch-toggle")!);
    expect(view.getByRole("button", { name: "Expand all" })).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: /Tree/ }));
    await view.findByRole("button", { name: /Tree/, pressed: true });
    view.lifecycle.unmount();
  });

  it("collapses and expands a single project branch from its context menu and hides Collapse branch when already collapsed", async () => {
    seedExpandedBranches("parent-1", "side-parent");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("parent-1", "p1", "e1"),
            chat("child-1", "p1", "e1", { parentThreadId: "parent-1" }),
            chat("side-parent", "p2", "e2"),
            chat("side-child", "p2", "e2", { parentThreadId: "side-parent" }),
          ],
          projects: [
            { id: "p1", name: "Work" },
            { id: "p2", name: "Side" },
          ],
        },
        rpc: {
          list: () => ({
            folders,
            roots,
            bindings: { e1: "f1", e2: "f2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("child-1")).toBeTruthy();
    expect(view.getByText("side-child")).toBeTruthy();

    fireEvent.contextMenu(view.getByText("Work"));
    fireEvent.click(await view.findByText("Collapse branch"));
    expect(view.queryByText("API")).toBeNull();
    expect(view.getByText("side-child")).toBeTruthy();

    // Already-collapsed project only offers Expand branch.
    fireEvent.contextMenu(view.getByText("Work"));
    expect(await view.findByText("Expand branch")).toBeTruthy();
    expect(view.queryByText("Collapse branch")).toBeNull();

    fireEvent.click(view.getByText("Expand branch"));
    expect(view.getByText("API")).toBeTruthy();
    expect(view.getByText("child-1")).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("preserves later branch edits made in Threads when restoring a Tree collapse snapshot", async () => {
    seedExpandedBranches("branch-a", "branch-b");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("branch-a", "p1", "e1"),
            chat("child-a", "p1", "e1", { parentThreadId: "branch-a" }),
            chat("branch-b", "p1", "e1"),
            chat("child-b", "p1", "e1", { parentThreadId: "branch-b" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: [folders[0]!],
            roots: [roots[0]!],
            bindings: { e1: "f1" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("child-a")).toBeTruthy();
    expect(view.getByText("child-b")).toBeTruthy();

    // Manually fold branch-b before Collapse all in Tree.
    const branchBRow = view.getByText("branch-b").closest(".pf-thread")!;
    fireEvent.click(branchBRow.querySelector(".pf-branch-toggle")!);
    expect(view.queryByText("child-b")).toBeNull();

    // Collapse all in Tree.
    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    expect(view.queryByText("API")).toBeNull();

    // Switch to Threads and reopen branch-b there.
    fireEvent.click(view.getByRole("button", { name: /Threads/ }));
    await view.findByRole("button", { name: /Threads/, pressed: true });
    const branchBThreadsRow = (await view.findByText("branch-b")).closest(
      ".pf-thread",
    )!;
    fireEvent.click(branchBThreadsRow.querySelector(".pf-branch-toggle")!);
    expect(view.getByText("child-b")).toBeTruthy();

    // Switch back to Tree and restore snapshot -> branch-a reopens AND branch-b stays open!
    fireEvent.click(view.getByRole("button", { name: /Tree/ }));
    await view.findByRole("button", { name: /Tree/, pressed: true });
    fireEvent.click(
      view.getByRole("button", { name: "Restore previous state" }),
    );
    expect(view.getByText("API")).toBeTruthy();
    expect(view.getByText("child-a")).toBeTruthy();
    expect(view.getByText("child-b")).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("expands nested manually folded child branches on Expand all in Threads mode", async () => {
    seedExpandedBranches("p1-chat", "c1-chat");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("p1-chat", "p1", "e1"),
            chat("c1-chat", "p1", "e1", { parentThreadId: "p1-chat" }),
            chat("g1-chat", "p1", "e1", { parentThreadId: "c1-chat" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: [folders[0]!],
            roots: [roots[0]!],
            bindings: { e1: "f1" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    fireEvent.click(await view.findByRole("button", { name: /Threads/ }));
    await view.findByRole("button", { name: /Threads/, pressed: true });
    expect(await view.findByText("g1-chat")).toBeTruthy();

    // Fold child c1-chat first, then its parent p1-chat.
    fireEvent.click(
      view.getByText("c1-chat").closest(".pf-thread")!.querySelector(".pf-branch-toggle")!,
    );
    expect(view.queryByText("g1-chat")).toBeNull();
    fireEvent.click(
      view.getByText("p1-chat").closest(".pf-thread")!.querySelector(".pf-branch-toggle")!,
    );
    expect(view.queryByText("c1-chat")).toBeNull();

    // Expand all must open both parent and hidden nested child branch.
    fireEvent.click(view.getByRole("button", { name: "Expand all" }));
    expect(view.getByText("c1-chat")).toBeTruthy();
    expect(view.getByText("g1-chat")).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: /Tree/ }));
    await view.findByRole("button", { name: /Tree/, pressed: true });
    view.lifecycle.unmount();
  });

  it("scopes Collapse branch in Machines mode to only the selected machine copy", async () => {
    seedExpandedBranches("root-h1", "root-h2", "sec-h2-parent");
    const machinePrefs = {
      ...switcherPrefs,
      view: { ...switcherPrefs.view, groupByMachine: true },
    };
    const machineRoots = [
      { id: "r1", projectId: "p1", hostId: "h1", parentId: null, path: "/work", name: "Work" },
      { id: "r2", projectId: "p1", hostId: "h2", parentId: null, path: "/srv/work", name: "Work" },
    ];
    const machineFolders = [
      { id: "f-h1", projectId: "p1", hostId: "h1", parentId: null, path: "/work/api", name: "API Mini" },
      { id: "f-h2", projectId: "p1", hostId: "h2", parentId: null, path: "/srv/work/api", name: "API Server" },
    ];
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("root-h1", "p1", "e-root-h1", { hostId: "h1" }),
            chat("child-h1", "p1", "e-root-h1", { parentThreadId: "root-h1", hostId: "h1" }),
            chat("root-h2", "p1", "e-root-h2", { hostId: "h2" }),
            chat("child-h2", "p1", "e-root-h2", { parentThreadId: "root-h2", hostId: "h2" }),
            chat("sec-h2-parent", "p1", "e-sec-h2", { hostId: "h2" }),
            chat("sec-h2-child", "p1", "e-sec-h2", { parentThreadId: "sec-h2-parent", hostId: "h2" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: machineFolders,
            roots: machineRoots,
            machines: [
              { id: "h1", name: "Mini", connected: true },
              { id: "h2", name: "Server", connected: true },
            ],
            bindings: { "e-sec-h2": "f-h2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: machinePrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("child-h1")).toBeTruthy();
    expect(view.getByText("API Mini")).toBeTruthy();
    expect(view.getByText("API Server")).toBeTruthy();
    expect(view.getByText("child-h2")).toBeTruthy();
    expect(view.getByText("sec-h2-child")).toBeTruthy();

    // Collapse branch on Mini's copy of Work.
    const miniMachine = view.container.querySelector('[data-machine-id="h1"]')!;
    const miniWork = Array.from(miniMachine.querySelectorAll(".pf-label")).find(
      (el) => el.textContent?.includes("Work"),
    )!;
    fireEvent.contextMenu(miniWork);
    fireEvent.click(await view.findByText("Collapse branch"));

    // Mini copy is collapsed; Server copy's section and chat branches stay open.
    expect(view.queryByText("API Mini")).toBeNull();
    expect(view.queryByText("child-h1")).toBeNull();
    expect(view.getByText("API Server")).toBeTruthy();
    expect(view.getByText("child-h2")).toBeTruthy();
    expect(view.getByText("sec-h2-child")).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("reconciles overlapping bulk actions across Tree and Threads so later Threads Collapse all stays folded after Tree Restore", async () => {
    seedExpandedBranches("branch-1");
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("branch-1", "p1", "e1"),
            chat("child-1", "p1", "e1", { parentThreadId: "branch-1" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: [folders[0]!],
            roots: [roots[0]!],
            bindings: { e1: "f1" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("child-1")).toBeTruthy();

    // 1. Collapse all in Tree.
    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    expect(view.queryByText("API")).toBeNull();

    // 2. Switch to Threads -> Expand all, then Collapse all.
    fireEvent.click(view.getByRole("button", { name: /Threads/ }));
    await view.findByRole("button", { name: /Threads/, pressed: true });
    fireEvent.click(view.getByRole("button", { name: "Expand all" }));
    expect(await view.findByText("child-1")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));
    expect(view.queryByText("child-1")).toBeNull();

    // 3. Switch back to Tree -> Restore previous state reopens API, but keeps branch-1 folded!
    fireEvent.click(view.getByRole("button", { name: /Tree/ }));
    await view.findByRole("button", { name: /Tree/, pressed: true });
    fireEvent.click(
      view.getByRole("button", { name: "Restore previous state" }),
    );
    expect(view.getByText("API")).toBeTruthy();
    expect(view.getByText("branch-1")).toBeTruthy();
    expect(view.queryByText("child-1")).toBeNull();

    view.lifecycle.unmount();
  });

  it("does not undo a later Machines collapse when restoring Tree", async () => {
    seedExpandedBranches("local-parent", "root-parent");
    const view = mountSharedGroup({
      machinesView: false,
      threads: [
        chat("local-parent", "p1", "e-local"),
        chat("local-child", "p1", "e-local", { parentThreadId: "local-parent" }),
        chat("root-parent", "p1", "e-root"),
        chat("root-child", "p1", "e-root", { parentThreadId: "root-parent" }),
      ],
    });
    expect(await view.findByText("local-child")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));

    fireEvent.click(view.getByRole("button", { name: "Machines" }));
    await view.findByRole("button", { name: "Machines", pressed: true });
    fireEvent.click(view.getByRole("button", { name: "Collapse all" }));

    fireEvent.click(view.getByRole("button", { name: "Tree" }));
    await view.findByRole("button", { name: "Tree", pressed: true });
    fireEvent.click(view.getByRole("button", { name: "Restore previous state" }));

    expect(view.getByText("root-parent")).toBeTruthy();
    expect(view.queryByText("root-child")).toBeNull();
    expect(view.getByText("Local API")).toBeTruthy();
    expect(view.queryByText("local-parent")).toBeNull();
    view.lifecycle.unmount();
  });

  it("reveals the destination machine copy of a shared group after a menu move", async () => {
    const view = mountSharedGroup({
      threads: [chat("Chat to move", "p1", "e-remote", { hostId: "h2" })],
    });
    expect(await view.findByText("Remote API")).toBeTruthy();
    fireEvent.click(view.machine("h1").getByText("Services"));
    fireEvent.click(view.machine("h2").getByText("Services"));
    fireEvent.contextMenu(view.machine("h2").getByText("Chat to move"));
    fireEvent.click(await view.findByText("Move to section…"));
    const dialog = within(await view.findByRole("dialog"));
    fireEvent.click(dialog.getByText("Services"));
    fireEvent.click(dialog.getByRole("button", { name: "Move", exact: true }));

    await waitFor(() => expect(
      view.inspection.rpcCalls.find((call) => call.method === "thread_place"),
    ).toMatchObject({ input: { threadId: "Chat to move", folderId: "shared" } }));
    await waitFor(() => expect(view.machine("h2").getByText("Remote API")).toBeTruthy());
    expect(view.machine("h2").getByText("Chat to move").closest(".pf-folder")?.textContent)
      .toContain("Services");
    expect(view.machine("h1").queryByText("Local API")).toBeNull();
    view.lifecycle.unmount();
  });

  it("shows a subsection created on the selected machine inside a limited shared group", async () => {
    const view = mountSharedGroup({ sectionLimit: 1 });
    expect(await view.findByText("Remote API")).toBeTruthy();
    fireEvent.contextMenu(view.machine("h2").getByText("Services"));
    fireEvent.click(await view.findByRole("menuitem", { name: /New section/ }));
    const dialog = within(await view.findByRole("dialog"));
    const create = dialog.getByRole("button", { name: "Create", exact: true });
    await waitFor(() => expect(create).toHaveProperty("disabled", false));
    fireEvent.pointerDown(dialog.getByRole("button", { name: "Device" }), { button: 0, ctrlKey: false });
    fireEvent.click(await view.findByRole("menuitem", { name: "Server" }));
    fireEvent.change(dialog.getByRole("textbox", { name: "Section name" }), { target: { value: "Worker" } });
    fireEvent.click(create);

    await waitFor(() => expect(
      view.inspection.rpcCalls.find((call) => call.method === "create"),
    ).toMatchObject({ input: { hostId: "h2" } }));
    expect(await view.machine("h2").findByText("Worker")).toBeTruthy();
    expect(view.machine("h1").queryByText("Worker")).toBeNull();
    view.lifecycle.unmount();
  });

  it("keeps a shared group open on the second machine when collapsing the project branch on the first machine", async () => {
    const machinePrefs = {
      ...switcherPrefs,
      view: { ...switcherPrefs.view, groupByMachine: true },
    };
    const machineRoots = [
      { id: "r1", projectId: "p1", hostId: "h1", parentId: null, path: "/work", name: "Work" },
      { id: "r2", projectId: "p1", hostId: "h2", parentId: null, path: "/srv/work", name: "Work" },
    ];
    const sharedGroupFolders = [
      { id: "g-shared", projectId: "p1", hostId: "h1", parentId: null, path: "@group/g-shared", name: "Services", kind: "group" },
      { id: "s-h1", projectId: "p1", hostId: "h1", parentId: "g-shared", path: "/work/api", name: "API Mini" },
      { id: "s-h2", projectId: "p1", hostId: "h2", parentId: "g-shared", path: "/srv/work/api", name: "API Server" },
    ];
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("chat-h1", "p1", "e-h1", { hostId: "h1" }),
            chat("chat-h2", "p1", "e-h2", { hostId: "h2" }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        rpc: {
          list: () => ({
            folders: sharedGroupFolders,
            roots: machineRoots,
            machines: [
              { id: "h1", name: "Mini", connected: true },
              { id: "h2", name: "Server", connected: true },
            ],
            bindings: { "e-h1": "s-h1", "e-h2": "s-h2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: machinePrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("chat-h1")).toBeTruthy();
    expect(view.getByText("chat-h2")).toBeTruthy();

    // Collapse branch on Mini's project copy.
    const miniMachine = view.container.querySelector('[data-machine-id="h1"]')!;
    const miniWork = Array.from(miniMachine.querySelectorAll(".pf-label")).find(
      (el) => el.textContent?.includes("Work"),
    )!;
    fireEvent.contextMenu(miniWork);
    fireEvent.click(await view.findByText("Collapse branch"));

    // Mini copy (including its copy of Services) is collapsed, while Server's copy of Services & chat-h2 stay open!
    expect(view.queryByText("API Mini")).toBeNull();
    expect(view.queryByText("chat-h1")).toBeNull();
    const serverMachine = view.container.querySelector('[data-machine-id="h2"]')!;
    expect(serverMachine.textContent).toContain("Services");
    expect(view.getByText("API Server")).toBeTruthy();
    expect(view.getByText("chat-h2")).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("includes rootless personal project sections and chat branches in Machines mode Expand all", async () => {
    seedExpandedBranches("inbox-parent");
    const machinePrefs = {
      ...switcherPrefs,
      view: { ...switcherPrefs.view, groupByMachine: true },
    };
    const rootlessFolders = [
      { id: "sec-inbox", projectId: "p-personal", hostId: "", parentId: null, path: "@group/sec-inbox", name: "Inbox", kind: "group" },
    ];
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("inbox-parent", "p-personal", "e-inbox"),
            chat("inbox-child", "p-personal", "e-inbox", { parentThreadId: "inbox-parent" }),
          ],
          projects: [{ id: "p-personal", name: "Personal", isPersonal: true }],
        },
        rpc: {
          list: () => ({
            folders: rootlessFolders,
            roots: [],
            machines: [],
            bindings: {},
            places: { "inbox-parent": "sec-inbox", "inbox-child": "sec-inbox" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: machinePrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("inbox-child")).toBeTruthy();

    // Manually fold the chat branch, then the imported section, then the personal project.
    fireEvent.click(
      view.getByText("inbox-parent").closest(".pf-thread")!.querySelector(".pf-branch-toggle")!,
    );
    expect(view.queryByText("inbox-child")).toBeNull();
    fireEvent.click(view.getByText("Inbox"));
    expect(view.queryByText("inbox-parent")).toBeNull();
    fireEvent.click(view.getByText("No project"));
    expect(view.queryByText("Inbox")).toBeNull();

    // Expand all in Machines must reopen the personal project, its imported section, and the nested chat branch.
    fireEvent.click(view.getByRole("button", { name: "Expand all" }));
    expect(view.getByText("Inbox")).toBeTruthy();
    expect(view.getByText("inbox-parent")).toBeTruthy();
    expect(view.getByText("inbox-child")).toBeTruthy();

    view.lifecycle.unmount();
  });
});
