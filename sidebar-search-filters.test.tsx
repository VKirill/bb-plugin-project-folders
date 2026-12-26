// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { installTestMatchMedia } from "./test-match-media";
import { defaultPrefs } from "./preferences";
import { usePinnedFilter } from "./src/modules/sidebar-view";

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
    title?: string;
    isUnread?: boolean;
    isPinned?: boolean;
    indicator?: string;
    parentThreadId?: string | null;
    hostId?: string;
  } = {},
) =>
  ({
    id,
    projectId,
    title: opts.title ?? id,
    titleFallback: null,
    displayTitle: opts.title ?? id,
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
    isPinned: opts.isPinned ?? false,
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
  { id: "f1", projectId: "p1", hostId: "h1", parentId: null, path: "/work/api", name: "Backend API" },
  { id: "f2", projectId: "p2", hostId: "h1", parentId: null, path: "/side/web", name: "Frontend" },
];

describe("sidebar search and smart filter chips", () => {
  it("hides filter chips when no chats match a filter", async () => {
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [chat("c1", "p1", "e1", { title: "OAuth login" })],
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

    expect(await view.findByText("OAuth login")).toBeTruthy();
    expect(view.queryByRole("group", { name: "Chat filters" })).toBeNull();
    view.lifecycle.unmount();
  });

  it.each(["Tree", "Machines", "Threads"])(
    "combines and clears status filters independently in %s",
    async (mode) => {
      const view = renderSlot(
        app.threadLists[0]!,
        { activeThreadId: null, onNavigate() {} },
        {
          sidebarThreads: {
            threads: [
              chat("w", "p1", "e1", { title: "Working alone", indicator: "runtime" }),
              chat("u", "p1", "e1", { title: "Unread alone", isUnread: true }),
              chat("parent", "p1", "e1", { title: "Working parent", indicator: "runtime" }),
              chat("child", "p1", "e1", {
                title: "Unread child",
                parentThreadId: "parent",
                isUnread: true,
                isPinned: true,
              }),
              chat("pinned", "p1", "e1", { title: "Pinned alone", isPinned: true }),
              chat("idle", "p1", "e1", { title: "Other idle" }),
            ],
            projects: [{ id: "p1", name: "Work" }],
          },
          rpc: {
            list: () => ({
              folders,
              roots: [roots[0]!],
              machines: [{ id: "h1", name: "Mini", connected: true }],
              bindings: { e1: "f1" },
              errors: [],
            }),
            prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
            prefs_save: () => ({ ok: true }),
          },
        },
      );
      await view.findByText("Other idle");
      const modeButton = view.getByRole("button", { name: mode });
      if (modeButton.getAttribute("aria-pressed") !== "true") fireEvent.click(modeButton);
      await view.findByRole("button", { name: mode, pressed: true });

      const working = view.getByRole("button", { name: /^Working\s*2$/, pressed: false });
      const unread = view.getByRole("button", { name: /^Unread\s*2$/, pressed: false });
      // Exercise both activation orders in the same view.
      for (const [first, second, firstMatch, secondMatch] of [
        [working, unread, "Working alone", "Unread alone"],
        [unread, working, "Unread alone", "Working alone"],
      ] as const) {
        fireEvent.click(first);
        expect(view.getByText(firstMatch)).toBeTruthy();
        expect(view.queryByText(secondMatch)).toBeNull();

        fireEvent.click(second);
        expect(first.getAttribute("aria-pressed")).toBe("true");
        expect(second.getAttribute("aria-pressed")).toBe("true");
        expect(view.getByText(firstMatch)).toBeTruthy();
        expect(view.getByText(secondMatch)).toBeTruthy();
        expect(view.getAllByText("Working parent")).toHaveLength(1);
        expect(view.getAllByText("Unread child")).toHaveLength(1);
        expect(view.queryByText("Other idle")).toBeNull();

        const search = view.getByPlaceholderText("Search sections and chats…");
        fireEvent.change(search, { target: { value: "Backend API" } });
        expect(view.getAllByText("Unread child")).toHaveLength(1);
        fireEvent.change(search, { target: { value: "Working parent" } });
        expect(view.getByText("Unread child")).toBeTruthy();
        expect(view.queryByText(firstMatch)).toBeNull();
        expect(view.queryByText(secondMatch)).toBeNull();
        fireEvent.keyDown(search, { key: "Escape" });
        expect(view.getByText(firstMatch)).toBeTruthy();
        expect(view.getByText(secondMatch)).toBeTruthy();
        expect(first.getAttribute("aria-pressed")).toBe("true");
        expect(second.getAttribute("aria-pressed")).toBe("true");

        fireEvent.click(first);
        expect(second.getAttribute("aria-pressed")).toBe("true");
        expect(view.queryByText(firstMatch)).toBeNull();
        expect(view.getByText(secondMatch)).toBeTruthy();
        fireEvent.click(second);
        expect(view.getByText("Other idle")).toBeTruthy();
      }

      const pinned = view.getByRole("button", { name: /^Pinned\s*2$/, pressed: false });
      fireEvent.click(pinned);
      expect(pinned.getAttribute("aria-pressed")).toBe("true");
      expect(view.getByText("Pinned alone")).toBeTruthy();
      expect(view.getByText("Working parent")).toBeTruthy();
      expect(view.getByText("Unread child")).toBeTruthy();
      expect(view.queryByText("Unread alone")).toBeNull();
      expect(view.queryByText("Working alone")).toBeNull();
      expect(view.queryByText("Other idle")).toBeNull();

      fireEvent.click(unread);
      fireEvent.click(working);
      expect(view.getAllByText("Unread child")).toHaveLength(1);
      expect(view.getByText("Pinned alone")).toBeTruthy();
      expect(view.getByText("Unread alone")).toBeTruthy();
      expect(view.getByText("Working alone")).toBeTruthy();
      expect(view.queryByText("Other idle")).toBeNull();

      const search = view.getByPlaceholderText("Search sections and chats…");
      fireEvent.change(search, { target: { value: "missing chat" } });
      fireEvent.click(view.getByRole("button", { name: "Reset" }));
      expect(view.getByText("Other idle")).toBeTruthy();
      expect(pinned.getAttribute("aria-pressed")).toBe("false");
      view.lifecycle.unmount();
    },
  );

  it("keeps the existing individual filter behavior and searches ancestor folders in Chats mode", async () => {
    const nestedFolders = [
      { id: "g1", projectId: "p1", hostId: "h1", parentId: null, path: "/work/platform", name: "Platform" },
      { id: "f1", projectId: "p1", hostId: "h1", parentId: "g1", path: "/work/platform/api", name: "Backend API" },
      folders[1]!,
    ];
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: "open-read", onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            // Working root with idle child -> Working shows both.
            chat("w-root", "p1", "e1", { title: "Running main", isUnread: true, indicator: "runtime" }),
            chat("w-child", "p1", "e1", { title: "Batch child", parentThreadId: "w-root" }),
            // Unread-error and waiting chats -> included in Unread.
            chat("err-1", "p1", "e1", { title: "Deploy failed", isUnread: true, indicator: "unread-error" }),
            chat("wait-1", "p1", "e1", { title: "Need input", isUnread: true, indicator: "waiting-for-input" }),
            // Branch where parent is read and child is unread -> Unread keeps parent + child.
            chat("u-parent", "p1", "e1", { title: "Deploy branch" }),
            chat("u-child", "p1", "e1", { title: "Subtask unread", parentThreadId: "u-parent", isUnread: true }),
            // Open read chat in a read branch -> stays in Unread without pulling read-parent.
            chat("read-parent", "p2", "e2", { title: "Read parent" }),
            chat("open-read", "p2", "e2", { title: "Open read child", parentThreadId: "read-parent" }),
          ],
          projects: [
            { id: "p1", name: "Work" },
            { id: "p2", name: "Side" },
          ],
        },
        rpc: {
          list: () => ({
            folders: nestedFolders,
            roots,
            bindings: { e1: "f1", e2: "f2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    const unreadChip = await view.findByRole("button", { name: /Unread\s*3/ });
    const workingChip = view.getByRole("button", { name: /Working\s*1/ });

    // Working keeps Running main + Batch child only.
    fireEvent.click(workingChip);
    expect(view.getByText("Running main")).toBeTruthy();
    expect(view.getByText("Batch child")).toBeTruthy();
    expect(view.queryByText("Deploy failed")).toBeNull();
    expect(view.queryByText("Open read child")).toBeNull();

    // Unread alone keeps Deploy failed, Need input, Deploy branch + Subtask unread,
    // and Open read child (without Read parent).
    fireEvent.click(workingChip);
    fireEvent.click(unreadChip);
    expect(view.getByText("Deploy failed")).toBeTruthy();
    expect(view.getByText("Need input")).toBeTruthy();
    expect(view.getByText("Deploy branch")).toBeTruthy();
    expect(view.getByText("Subtask unread")).toBeTruthy();
    expect(view.getByText("Open read child")).toBeTruthy();
    expect(view.queryByText("Read parent")).toBeNull();
    expect(view.queryByText("Running main")).toBeNull();

    // Combining Unread + search for parent title keeps the unread child in its branch.
    const search = view.getByPlaceholderText("Search sections and chats…");
    fireEvent.change(search, { target: { value: "Deploy branch" } });
    expect(view.getByText("Deploy branch")).toBeTruthy();
    expect(view.getByText("Subtask unread")).toBeTruthy();
    expect(view.queryByText("Need input")).toBeNull();

    // Bulk collapse button stays disabled with "Collapse all" while filtering.
    const bulkBtn = view.getByRole("button", { name: "Collapse all" }) as HTMLButtonElement;
    expect(bulkBtn.disabled).toBe(true);

    // Escape clears search.
    fireEvent.keyDown(search, { key: "Escape" });
    expect(view.getByText("Need input")).toBeTruthy();

    // Unread off -> switch to Chats mode and search by ancestor group name "Platform".
    fireEvent.click(unreadChip);
    fireEvent.click(view.getByRole("button", { name: /Threads/ }));
    await view.findByRole("button", { name: /Threads/, pressed: true });
    fireEvent.change(search, { target: { value: "Platform" } });
    expect(view.getByText("Running main")).toBeTruthy();
    expect(view.getByText("Deploy failed")).toBeTruthy();
    expect(view.queryByText("Open read child")).toBeNull();

    // No matches -> shows empty state and Reset restores list.
    fireEvent.change(search, { target: { value: "zzzzzz" } });
    expect(view.getByText("Nothing found")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Reset" }));
    expect(view.getByText("Open read child")).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: /Tree/ }));
    await view.findByRole("button", { name: /Tree/, pressed: true });
    view.lifecycle.unmount();
  });

  it("keeps Mark all read tied to the full folder scope even when Working filter is active", async () => {
    const markedIds: string[] = [];
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("w1", "p1", "e1", { title: "Working chat", indicator: "runtime" }),
            chat("u1", "p1", "e1", { title: "Other unread", isUnread: true }),
          ],
          projects: [{ id: "p1", name: "Work" }],
        },
        sdk: {
          threads: {
            markRead: async ({ threadId }: { threadId: string }) => {
              markedIds.push(threadId);
              return {} as never;
            },
          },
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

    // Enable Working filter: only Working chat is displayed in Backend API.
    const workingChip = await view.findByRole("button", { name: /Working\s*1/ });
    fireEvent.click(workingChip);
    expect(view.getByText("Working chat")).toBeTruthy();
    expect(view.queryByText("Other unread")).toBeNull();

    // Mark all as read on Backend API must still be offered and mark u1 (outside the filtered view) read.
    fireEvent.contextMenu(view.getByText("Backend API"));
    fireEvent.click(await view.findByText("Mark all as read"));
    expect(markedIds).toEqual(["u1"]);

    view.lifecycle.unmount();
  });

  it("hides Unread chip in Machines mode when the only unread chat belongs to a hidden machine", async () => {
    const machinePrefs = {
      ...switcherPrefs,
      view: { ...switcherPrefs.view, groupByMachine: true },
    };
    const machineRoots = [
      { id: "r1", projectId: "p1", hostId: "h1", parentId: null, path: "/work", name: "Work" },
      { id: "r2", projectId: "p2", hostId: "h2", parentId: null, path: "/srv/side", name: "Side" },
    ];
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("c-visible", "p1", "e1", { title: "Visible idle", hostId: "h1" }),
            chat("c-hidden-unread", "p2", "e2", {
              title: "Hidden machine unread",
              isUnread: true,
              hostId: "h2",
            }),
          ],
          projects: [
            { id: "p1", name: "Work" },
            { id: "p2", name: "Side" },
          ],
        },
        rpc: {
          list: () => ({
            folders: [],
            roots: machineRoots,
            machines: [
              { id: "h1", name: "Mini", connected: true },
              { id: "h2", name: "Server", connected: true },
            ],
            bindings: {},
            errors: [],
          }),
          prefs_get: () => ({
            prefs: machinePrefs,
            items: { "m:h2": { hidden: true } },
            stored: true,
          }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("Visible idle")).toBeTruthy();
    expect(view.queryByText("Hidden machine unread")).toBeNull();
    // No phantom Unread chip or count from hidden machine h2.
    expect(view.queryByRole("group", { name: "Chat filters" })).toBeNull();
    expect(view.queryByRole("button", { name: /Unread/ })).toBeNull();

    view.lifecycle.unmount();
  });

  it("matches project-group names when searching in Threads and Machines modes", async () => {
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [
            chat("client-chat", "p1", "e1", { title: "Invoice fix", hostId: "h1" }),
            chat("other-chat", "p2", "e2", { title: "Personal note", hostId: "h1" }),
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
            machines: [{ id: "h1", name: "Mini", connected: true }],
            projectGroups: [{ id: "pg1", name: "Acme Clients", order: 0 }],
            projectGroupMembers: { p1: "pg1" },
            bindings: { e1: "f1", e2: "f2" },
            errors: [],
          }),
          prefs_get: () => ({ prefs: switcherPrefs, items: {}, stored: true }),
          prefs_save: () => ({ ok: true }),
        },
      },
    );

    expect(await view.findByText("Invoice fix")).toBeTruthy();
    const search = view.getByPlaceholderText("Search sections and chats…");

    // Threads (chats) mode: searching project-group name finds p1's chat and filters out p2.
    fireEvent.click(view.getByRole("button", { name: /Threads/ }));
    await view.findByRole("button", { name: /Threads/, pressed: true });
    fireEvent.change(search, { target: { value: "Acme Clients" } });
    expect(view.getByText("Invoice fix")).toBeTruthy();
    expect(view.queryByText("Personal note")).toBeNull();

    // Machines mode: searching the same project-group name finds p1's chat under its machine.
    fireEvent.click(view.getByRole("button", { name: /Machines/ }));
    await view.findByRole("button", { name: /Machines/, pressed: true });
    expect(await view.findByText("Invoice fix")).toBeTruthy();
    expect(view.queryByText("Personal note")).toBeNull();

    // Reset mode back to Tree.
    fireEvent.click(view.getByRole("button", { name: /Tree/ }));
    await view.findByRole("button", { name: /Tree/, pressed: true });
    view.lifecycle.unmount();
  });

  it("does not re-enable the pinned filter when a later pin appears", () => {
    function Harness({ threads }: { threads: PluginSidebarThread[] }) {
      const filter = usePinnedFilter(threads);
      return (
        <button
          type="button"
          aria-pressed={filter.pinnedSelected}
          onClick={filter.togglePinnedFilter}
        >
          Pinned {filter.pinnedTotal}
        </button>
      );
    }

    const pinnedThread = chat("pinned-reset", "p1", "e1", { isPinned: true });
    const unpinnedThread = { ...pinnedThread, isPinned: false } as PluginSidebarThread;
    const view = render(<Harness threads={[pinnedThread]} />);
    const chip = view.getByRole("button", { name: /Pinned/ });

    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");

    view.rerender(<Harness threads={[unpinnedThread]} />);
    expect(chip.getAttribute("aria-pressed")).toBe("false");

    view.rerender(<Harness threads={[pinnedThread]} />);
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    view.unmount();
  });
});
