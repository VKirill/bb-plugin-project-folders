// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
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
  opts: { parentThreadId?: string | null; isUnread?: boolean; indicator?: string } = {},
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
    host: { id: "h1", name: "Mini", experimental_icon: "Laptop" },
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

describe("bulk collapse and expand", () => {
  it("toggles collapse all and restores previous open/collapsed state in Tree mode", async () => {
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
});
