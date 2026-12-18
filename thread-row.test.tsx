// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { defaultPrefs } from "./preferences";
import { installTestMatchMedia } from "./test-match-media";
const state = vi.hoisted(() => ({ display: "classic", limit: 10 }));
vi.mock("./prefs-store", () => ({
  usePrefs: () => ({
    prefs: {
      ...defaultPrefs,
      chatList: {
        ...defaultPrefs.chatList,
        limit: state.limit,
        threadDisplay: state.display,
      },
    },
    items: {},
    loaded: true,
    savePrefs: vi.fn(),
    saveItem: vi.fn(),
  }),
}));
afterEach(cleanup);
it("keeps classic rows by default and shows provider/status when enabled in EN and RU", async () => {
  installTestMatchMedia();
  const app = await loadPluginApp(() => import("./app"));
  const thread: PluginSidebarThread = {
    id: "t1",
    projectId: "p1",
    title: "Unread chat",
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
    isUnread: true,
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
  const mount = () =>
    renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: { threads: [thread], projects: [] },
        rpc: {
          list: () => ({
            roots: [root],
            folders: [],
            bindings: {},
            errors: [],
            machines: [{ id: "h1", name: "Mini", connected: true }],
          }),
        },
      },
    );
  let view = mount();
  const title = await view.findByText("Unread chat");
  expect(title.closest("a")?.draggable).toBe(false);
  expect(view.baseElement.querySelector(".pf-provider")).toBeNull();
  expect(view.baseElement.querySelector(".pf-thread-state")).toBeNull();
  expect(view.baseElement.querySelector(".pf-status")).toBeNull();
  view.lifecycle.unmount();
  state.display = "provider-status";
  view = mount();
  await view.findByText("Unread chat");
  expect(
    view.baseElement.querySelector(
      '[data-provider-id="codex"][aria-label="codex"]',
    ),
  ).toBeTruthy();
  expect(view.baseElement.querySelector(".pf-thread-state")?.textContent).toBe(
    "Unread",
  );
  view.lifecycle.unmount();
  document.documentElement.lang = "ru";
  view = mount();
  await view.findByText("Unread chat");
  expect(view.baseElement.querySelector(".pf-thread-state")?.textContent).toBe(
    "Непрочитано",
  );
  view.lifecycle.unmount();
  document.documentElement.lang = "en";
});

it("icon mode keeps the provider artwork and shows status separately", async () => {
  installTestMatchMedia();
  state.display = "provider-status-icon";
  const app = await loadPluginApp(() => import("./app"));
  const baseThread: PluginSidebarThread = {
    id: "t1",
    projectId: "p1",
    title: "Chat",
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
  const contextUsage = vi.fn(({ keys }: { keys: string[] }) =>
    Object.fromEntries(
      keys.map((threadId) => [
        threadId,
        threadId === "middle"
          ? { usedTokens: 800, modelContextWindow: 1000, estimated: false }
          : null,
      ]),
    ),
  );
  const mount = (...threads: PluginSidebarThread[]) =>
    renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: { threads, projects: [] },
        rpc: {
          thread_context_usage_many: contextUsage,
          list: () => ({
            roots: [root],
            folders: [],
            bindings: {},
            errors: [],
            machines: [{ id: "h1", name: "Mini", connected: true }],
          }),
        },
      },
    );
  const expectNoPill = (view: ReturnType<typeof mount>) => {
    expect(view.baseElement.querySelector(".pf-thread-state")).toBeNull();
    expect(view.baseElement.querySelector(".pf-provider-status-ring")).toBeNull();
    expect(view.baseElement.querySelector(".pf-branch-flag")).toBeNull();
  };

  // An unread chat keeps its provider icon and adds a static status square.
  let view = mount({ ...baseThread, id: "unread", isUnread: true });
  await view.findByText("Chat");
  const unreadStatus = view.baseElement.querySelector(
    '[data-status-icon="unread"]',
  );
  expect(unreadStatus).toBeTruthy();
  expect(
    view.baseElement.querySelector(
      '[data-sidebar-thread-id="unread"] .pf-provider',
    ),
  ).toBeTruthy();
  expect(unreadStatus!.querySelector(".pf-status-unread-square")).toBeTruthy();
  expect(unreadStatus!.querySelector(".pf-context-ring")).toBeNull();
  expect(unreadStatus!.querySelector("svg.pf-status-icon")).toBeNull();
  expect(unreadStatus!.getAttribute("aria-label")).toBe("Unread");
  expectNoPill(view);
  view.lifecycle.unmount();

  document.documentElement.lang = "ru";
  view = mount({ ...baseThread, id: "unread", isUnread: true });
  await view.findByText("Chat");
  expect(
    view.baseElement
      .querySelector('[data-status-icon="unread"]')!
      .getAttribute("aria-label"),
  ).toBe("Непрочитано");
  expectNoPill(view);
  view.lifecycle.unmount();
  document.documentElement.lang = "en";

  // An idle chat keeps the provider artwork.
  view = mount({ ...baseThread, id: "idle" });
  await view.findByText("Chat");
  expect(
    view.baseElement.querySelector("[data-status-icon]"),
  ).toBeNull();
  expect(view.baseElement.querySelector(".pf-status-icon")).toBeNull();
  expectNoPill(view);
  view.lifecycle.unmount();

  // An unfolded branch parent wears its own status even though its
  // children sit right below it: nothing is hidden, so the summary is
  // empty and no worst-of-children upgrade applies.
  localStorage.setItem("project-folders:expanded-chats", JSON.stringify(["parent"]));
  view = mount(
    { ...baseThread, id: "parent", isUnread: true },
    { ...baseThread, id: "child", parentThreadId: "parent", isUnread: true },
  );
  await view.findAllByText("Chat");
  const parentLink = view.baseElement.querySelector(
    '[data-sidebar-thread-id="parent"]',
  );
  const parentRow = parentLink?.parentElement;
  expect(parentLink).toBeTruthy();
  expect(parentRow).toBeTruthy();
  expect(
    parentRow!.querySelector('[data-status-icon="unread"]'),
  ).toBeTruthy();
  view.lifecycle.unmount();

  // A folded middle chat gets the hidden child's higher-priority status.
  // The expanded root still shows the provider, not the grandchild's status.
  localStorage.setItem("project-folders:expanded-chats", JSON.stringify(["root", "middle"]));
  view = mount(
    { ...baseThread, id: "root", title: "Root" },
    {
      ...baseThread, id: "middle", title: "Middle", parentThreadId: "root",
      indicator: "runtime", indicatorLabel: "Thread working",
    },
    {
      ...baseThread, id: "leaf", title: "Leaf", parentThreadId: "middle",
      hasPendingInteraction: true,
    },
  );
  const workingWithContext = await view.findByRole("img", {
    name: "Thread working · Context: 80%",
  });
  expect(workingWithContext.querySelector(".pf-context-ring")).toBeTruthy();
  contextUsage.mockClear();
  fireEvent.click(view.getByRole("button", { name: "Collapse branch: Middle" }));
  expect(view.queryByText("Leaf")).toBeNull();
  expect(view.getByRole("button", { name: "Collapse branch: Root" })).toBeTruthy();
  const rootLink = view.getByText("Root").closest("a")!;
  const middleLink = view.getByText("Middle").closest("a")!;
  expect(rootLink.parentElement?.querySelector("[data-status-icon]")).toBeNull();
  const waiting = within(middleLink.parentElement!).getByRole("img", {
    name: "Needs you",
  });
  expect(waiting.getAttribute("data-status-icon")).toBe("waiting");
  expect(waiting.getAttribute("title")).toBe("Needs you");
  expect(waiting.querySelector(".pf-context-ring")).toBeNull();
  expect(contextUsage).not.toHaveBeenCalled();
  expect(middleLink.getAttribute("title")).not.toBe("Thread working");
  expect(within(middleLink).getByRole("img", { name: "Hidden nested chats: 1" })).toBeTruthy();
  expectNoPill(view);
  view.lifecycle.unmount();
  localStorage.clear();

  // A BB label can also disagree with the chosen icon for a standalone chat.
  view = mount({
    ...baseThread,
    indicator: "unread-success",
    indicatorLabel: "Unread thread succeeded",
    activity: { ...baseThread.activity, backgroundAgents: 1 },
  });
  const working = await view.findByRole("img", { name: "Working" });
  expect(working.getAttribute("data-status-icon")).toBe("working");
  view.lifecycle.unmount();
  state.display = "classic";
});
it("keeps root, section and nested chat lists and Show all inside their own indented chat container", async () => {
  installTestMatchMedia();
  state.display = "classic";
  state.limit = 1;
  const app = await loadPluginApp(() => import("./app"));
  const thread: PluginSidebarThread = {
    id: "t1",
    projectId: "p1",
    title: "Unread chat",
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
  const folders = [
    { ...root, id: "s1", name: "Section", path: "/work/section" },
    {
      ...root,
      id: "s2",
      name: "Nested",
      path: "/work/section/nested",
      parentId: "s1",
    },
  ];
  const threads = ["root", "section", "nested"].flatMap((place) =>
    [0, 1].map((i) => ({
      ...thread,
      id: `${place}-${i}`,
      title: `${place} chat ${i}`,
      indicator: place === "section" && i === 0 ? ("runtime" as const) : thread.indicator,
      hasPendingInteraction: place === "nested" && i === 0,
      environment: { ...thread.environment!, id: `e-${place}` },
    })),
  );
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads, projects: [] },
      rpc: {
        list: () => ({
          roots: [root],
          folders,
          bindings: { "e-section": "s1", "e-nested": "s2" },
          errors: [],
          machines: [{ id: "h1", name: "Mini", connected: true }],
        }),
      },
    },
  );
  await view.findByText("Nested");
  const containers = [
    ...view.baseElement.querySelectorAll<HTMLElement>(".pf-children"),
  ];
  expect(containers).toHaveLength(3);
  for (const children of containers) {
    expect(children.style.marginInlineStart).toBe("10px");
    // The default indent: a 12 px step per level.
    expect(children.style.paddingInlineStart).toBe("1px");
    const chats = children.querySelector<HTMLElement>(":scope > .pf-chats")!;
    expect(chats.style.marginInlineStart).toBe("17px");
    expect(chats.querySelectorAll(".pf-thread")).toHaveLength(1);
    expect(chats.querySelector(":scope > .pf-show-more")).toBeTruthy();
    expect(chats.querySelector(".pf-folder")).toBeNull();
  }
  const workingStatus = view.getByRole("img", { name: "Working" });
  expect(workingStatus.classList.contains("pf-status")).toBe(true);
  expect(workingStatus.classList.contains("pf-state-working")).toBe(true);
  expect(workingStatus.textContent).toBe("");
  expect(
    workingStatus.querySelector('[data-icon="Spinner"].pf-status-spinner'),
  ).toBeTruthy();
  expect(view.getByLabelText("Needs you").textContent).toBe("◉");
  view.lifecycle.unmount();
  state.limit = 10;
});

it("renders an animated spinner for running sessions in classic mode and honors reduced motion", async () => {
  installTestMatchMedia();
  state.display = "classic";
  const app = await loadPluginApp(() => import("./app"));
  const baseThread: PluginSidebarThread = {
    id: "t1",
    projectId: "p1",
    title: "Chat",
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
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: {
        threads: [
          {
            ...baseThread,
            id: "runtime",
            title: "Running chat",
            indicator: "runtime",
            indicatorLabel: "Thread working",
          },
          {
            ...baseThread,
            id: "bg",
            title: "Background chat",
            indicator: "unread-success",
            indicatorLabel: "Unread thread succeeded",
            activity: { ...baseThread.activity, backgroundAgents: 1 },
          },
          {
            ...baseThread,
            id: "waiting",
            title: "Waiting chat",
            indicator: "waiting-for-input",
            indicatorLabel: "Waiting for approval",
          },
          {
            ...baseThread,
            id: "idle",
            title: "Idle chat",
          },
        ],
        projects: [],
      },
      rpc: {
        list: () => ({
          roots: [root],
          folders: [],
          bindings: {},
          errors: [],
          machines: [{ id: "h1", name: "Mini", connected: true }],
        }),
      },
    },
  );

  await view.findByText("Idle chat");
  const runtimeLink = view.getByText("Running chat").closest("a")!;
  const runtimeSpinner = within(runtimeLink).getByRole("img", {
    name: "Thread working",
  });
  expect(runtimeSpinner.classList.contains("pf-state-working")).toBe(true);
  expect(
    runtimeSpinner.querySelector('[data-icon="Spinner"].pf-status-spinner'),
  ).toBeTruthy();

  const bgLink = view.getByText("Background chat").closest("a")!;
  const bgSpinner = within(bgLink).getByRole("img", { name: "Working" });
  expect(
    bgSpinner.querySelector('[data-icon="Spinner"].pf-status-spinner'),
  ).toBeTruthy();

  const waitingLink = view.getByText("Waiting chat").closest("a")!;
  const waitingMarker = within(waitingLink).getByRole("img", {
    name: "Waiting for approval",
  });
  expect(waitingMarker.textContent).toBe("◉");
  expect(waitingMarker.querySelector(".pf-status-spinner")).toBeNull();

  const idleLink = view.getByText("Idle chat").closest("a")!;
  expect(idleLink.querySelector(".pf-status")).toBeNull();
  view.lifecycle.unmount();

  const css = readFileSync("style.css", "utf8");
  expect(css).toMatch(
    /\.pf-status\s+\.pf-status-spinner\s*\{[^}]*animation:\s*pf-spin\b/,
  );
  expect(css).toMatch(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.pf-status\s+\.pf-status-spinner[^}]*animation:\s*none/,
  );
});

it("marks flagged chats with an hourly marker on both idle and active rows", async () => {
  installTestMatchMedia();
  state.display = "classic";
  document.documentElement.lang = "en";
  const app = await loadPluginApp(() => import("./app"));
  expect(
    app.icons.some((icon) => icon.name === "project-folders/Hourglass"),
  ).toBe(true);
  const baseThread: PluginSidebarThread = {
    id: "t1",
    projectId: "p1",
    title: "Chat",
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
  const flaggedThread: PluginSidebarThread = {
    ...baseThread,
    id: "flagged",
    title: "Flagged chat",
  };
  const plainThread: PluginSidebarThread = {
    ...baseThread,
    id: "plain",
    title: "Plain chat",
  };
  const root = {
    id: "p1",
    projectId: "p1",
    hostId: "h1",
    parentId: null,
    path: "/work",
    name: "Project",
  };
  const mount = (activeThreadId: string | null) =>
    renderSlot(
      app.threadLists[0]!,
      { activeThreadId, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [flaggedThread, plainThread],
          projects: [],
        },
        rpc: {
          thread_flags_get: () => ({ flagged: Date.now() }),
          list: () => ({
            roots: [root],
            folders: [],
            bindings: {},
            errors: [],
            machines: [{ id: "h1", name: "Mini", connected: true }],
          }),
        },
      },
    );

  let view = mount(null);
  await view.findByText("Flagged chat");
  await waitFor(() =>
    expect(
      view
        .getByText("Flagged chat")
        .closest(".pf-thread")!
        .classList.contains("pf-flagged"),
    ).toBe(true),
  );
  const flaggedRow = view.getByText("Flagged chat").closest(".pf-thread")!;
  const plainRow = view.getByText("Plain chat").closest(".pf-thread")!;
  expect(flaggedRow.classList.contains("pf-flagged")).toBe(true);
  expect(plainRow.classList.contains("pf-flagged")).toBe(false);
  const marker = flaggedRow.querySelector(".pf-flag-mark");
  expect(marker).toBeTruthy();
  expect(marker!.getAttribute("aria-label")).toBe("Flagged to come back to");
  expect(
    marker!.querySelector(
      '[data-icon="project-folders/Hourglass"].pf-flag-icon',
    ),
  ).toBeTruthy();
  expect(plainRow.querySelector(".pf-flag-mark")).toBeNull();
  view.lifecycle.unmount();

  view = mount("flagged");
  await view.findByText("Flagged chat");
  await waitFor(() =>
    expect(
      view
        .getByText("Flagged chat")
        .closest(".pf-thread")!
        .classList.contains("pf-flagged"),
    ).toBe(true),
  );
  const activeRow = view.getByText("Flagged chat").closest(".pf-thread")!;
  expect(activeRow.classList.contains("pf-active")).toBe(true);
  expect(activeRow.classList.contains("pf-flagged")).toBe(true);
  expect(activeRow.querySelector(".pf-flag-mark")).toBeTruthy();
  view.lifecycle.unmount();

  const css = readFileSync("style.css", "utf8");
  expect(css).toMatch(
    /\.pf-thread\.pf-flagged:not\(\.pf-active\):not\(\.pf-selected\)\s*\{[^}]*in oklab[^}]*var\(--warning/,
  );
  expect(css).not.toMatch(
    /\.pf-thread\.pf-flagged:not\(\.pf-active\):not\(\.pf-selected\)\s*\{[^}]*in oklch/,
  );
  expect(css).toMatch(
    /\.pf-flag-mark,[^}]*\.pf-draft-dot[^}]*color:\s*var\(--muted-foreground\)/,
  );
});
