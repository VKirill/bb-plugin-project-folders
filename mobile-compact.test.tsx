// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { defaultPrefs } from "./preferences";
import { installTestMatchMedia, setCompactViewport } from "./test-match-media";

const state = vi.hoisted(() => ({
  display: "classic" as "classic" | "provider-status" | "provider-status-icon",
}));
vi.mock("./prefs-store", () => ({
  usePrefs: () => ({
    prefs: {
      ...defaultPrefs,
      chatList: {
        ...defaultPrefs.chatList,
        threadDisplay: state.display,
      },
    },
    items: {},
    loaded: true,
    savePrefs: vi.fn(),
    saveItem: vi.fn(),
  }),
}));

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
});
afterEach(() => {
  vi.useRealTimers();
  setCompactViewport(false);
  cleanup();
  localStorage.clear();
  document.documentElement.lang = "";
  delete (window.navigator as { language?: string }).language;
});

const thread = (overrides: Partial<PluginSidebarThread> = {}): PluginSidebarThread => ({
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
  ...overrides,
});

const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project",
};

function mountTree(
  threads: PluginSidebarThread[],
  activeThreadId: string | null = null,
  folders: Array<typeof root> = [],
  bindings: Record<string, string> = {},
) {
  return renderSlot(
    app.threadLists[0]!,
    { activeThreadId, onNavigate() {} },
    {
      sidebarThreads: { threads, projects: [] },
      threadActions: (target, { requestRename }) => [
        {
          key: "bb--core/rename",
          pluginId: "bb--core",
          group: "2_organize",
          action: {
            label: "Rename",
            icon: "Edit",
            run: async () => {
              requestRename(target.id);
            },
          },
        },
      ],
      rpc: {
        list: () => ({
          roots: [root],
          folders,
          bindings,
          errors: [],
          machines: [{ id: "h1", name: "Mini", connected: true }],
        }),
      },
    },
  );
}

const openCalls = (view: ReturnType<typeof renderSlot>) =>
  view.inspection.navigateCalls.filter((c) => c.method === "toThread");

it("renders no status element for an inactive thread on compact and desktop", async () => {
  state.display = "provider-status";
  const desktop = mountTree([thread()]);
  await desktop.findByText("Example chat");
  expect(desktop.baseElement.querySelector(".pf-thread-state")).toBeNull();
  expect(desktop.baseElement.querySelector(".pf-provider-status-ring")).toBeNull();
  desktop.lifecycle.unmount();

  setCompactViewport(true);
  const compact = mountTree([thread()]);
  await compact.findByText("Example chat");
  expect(compact.baseElement.querySelector(".pf-thread-state")).toBeNull();
  expect(compact.baseElement.querySelector(".pf-provider-status-ring")).toBeNull();
  compact.lifecycle.unmount();
});

it("frames the provider icon with status-colored rings for working, waiting, failed and unread threads", async () => {
  state.display = "provider-status";
  setCompactViewport(true);
  const compact = mountTree([
    thread({ id: "t1", title: "Running chat", indicator: "runtime" }),
    thread({ id: "t2", title: "Waiting chat", hasPendingInteraction: true }),
    thread({ id: "t3", title: "Failed chat", indicator: "unread-error" }),
    thread({ id: "t4", title: "Unread chat", isUnread: true }),
    thread({ id: "t5", title: "Quiet chat" }),
  ]);
  await compact.findByText("Quiet chat");

  const cases = [
    ["Running chat", "working", "Working"],
    ["Waiting chat", "waiting", "Needs you"],
    ["Failed chat", "failed", "Failed"],
    ["Unread chat", "unread", "Unread"],
  ] as const;
  for (const [title, status, label] of cases) {
    const row = compact.getByText(title).closest("a")!;
    const rings = row.querySelectorAll(
      `.pf-provider.pf-provider-ringed > .pf-provider-status-ring.pf-state-${status}`,
    );
    expect(rings).toHaveLength(1);
    expect(rings[0].getAttribute("role")).toBe("img");
    expect(rings[0].getAttribute("aria-label")).toBe(label);
    expect(row.querySelector(".pf-thread-state")).toBeNull();
  }
  const quietRow = compact.getByText("Quiet chat").closest("a")!;
  expect(quietRow.querySelector(".pf-provider-status-ring")).toBeNull();
  expect(quietRow.querySelector(".pf-provider-ringed")).toBeNull();
  compact.lifecycle.unmount();

  setCompactViewport(false);
  const desktop = mountTree([thread({ indicator: "runtime" })]);
  await desktop.findByText("Example chat");
  const desktopRings = desktop.baseElement.querySelectorAll(
    ".pf-provider.pf-provider-ringed > .pf-provider-status-ring.pf-state-working",
  );
  expect(desktopRings).toHaveLength(1);
  const pill = desktop.baseElement.querySelector(
    ".pf-thread-state.pf-state-working",
  );
  expect(pill?.textContent).toBe("Working");
  desktop.lifecycle.unmount();
});

it("styles the provider status ring as a circular border and spins only working rings", () => {
  const css = readFileSync("style.css", "utf8");
  const start = css.indexOf(".pf-provider-status-ring {");
  expect(start).toBeGreaterThan(-1);
  const block = css.slice(start, css.indexOf("}", start));
  expect(block).toContain("border-radius: 50%");
  expect(block).toContain("border: 1.5px solid currentColor");
  expect(css).toMatch(
    /\.pf-provider-status-ring\.pf-state-working\s*\{[^}]*animation:\s*pf-spin\b/,
  );
  expect(css).toMatch(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.pf-provider-status-ring\.pf-state-working[^}]*animation:\s*none/,
  );
});

it("renders the row menu trigger only on the active row on a phone", async () => {
  state.display = "classic";
  setCompactViewport(true);
  const compact = mountTree(
    [thread({ id: "t1", title: "Alpha chat" }), thread({ id: "t2", title: "Beta chat" })],
    "t1",
  );
  await compact.findByText("Beta chat");
  const triggers = compact.baseElement.querySelectorAll(
    'button[aria-label="Chat actions"]',
  );
  expect(triggers).toHaveLength(1);
  expect(triggers[0].closest(".pf-thread")!.className).toContain("pf-active");
  compact.lifecycle.unmount();

  setCompactViewport(false);
  const desktop = mountTree(
    [thread({ id: "t1", title: "Alpha chat" }), thread({ id: "t2", title: "Beta chat" })],
    "t1",
  );
  await desktop.findByText("Beta chat");
  expect(
    desktop.baseElement.querySelectorAll('button[aria-label="Chat actions"]'),
  ).toHaveLength(2);
  desktop.lifecycle.unmount();
});

it("keeps the active chat's menu button alongside its status on a phone", async () => {
  state.display = "provider-status-icon";
  setCompactViewport(true);
  const view = mountTree([thread({ isUnread: true })], "t1");
  const button = await view.findByRole("button", { name: "Chat actions" });
  expect(view.getByRole("img", { name: "Unread" })).toBeTruthy();

  vi.useFakeTimers();
  fireEvent.click(button);
  act(() => vi.advanceTimersByTime(200));
  expect(view.getByRole("menuitem", { name: "Rename" })).toBeTruthy();
  expect(openCalls(view)).toHaveLength(0);
  view.lifecycle.unmount();
});

it("delegates compact row context menus to BB's native context menu without opening the chat", async () => {
  state.display = "classic";
  setCompactViewport(true);
  const view = mountTree([thread({ id: "t2", title: "Beta chat" })], "t1");
  const row = (await view.findByText("Beta chat")).closest(".pf-thread")!;
  fireEvent.contextMenu(row);
  expect(await view.findByRole("menuitem", { name: "Move to section…" })).toBeTruthy();
  expect(view.getByRole("menuitem", { name: "Rename" })).toBeTruthy();
  expect(openCalls(view)).toHaveLength(0);
  view.lifecycle.unmount();
});

it("collapses the child indent to an 8px level step on a phone", async () => {
  state.display = "classic";
  setCompactViewport(true);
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
  const threads = ["root", "section", "nested"].map((place, i) => ({
    ...thread({ id: `${place}-${i}`, title: `${place} chat` }),
    environment: { ...thread().environment!, id: `e-${place}` },
  }));
  const view = mountTree(threads, null, folders, {
    "e-section": "s1",
    "e-nested": "s2",
  });
  await view.findByText("Nested");
  const containers = [
    ...view.baseElement.querySelectorAll<HTMLElement>(".pf-children"),
  ];
  expect(containers.length).toBeGreaterThan(1);
  for (const children of containers) {
    expect(children.style.marginInlineStart).toBe("0px");
    expect(children.style.marginInlineEnd).toBe("0px");
    expect(children.style.paddingInlineStart).toBe("7px");
    expect(children.style.paddingInlineEnd).toBe("0px");
    expect(children.style.borderInlineStartWidth).toBe("1px");
    expect(children.style.borderInlineEndWidth).toBe("0px");
    const chats = children.querySelector<HTMLElement>(":scope > .pf-chats")!;
    expect(chats.style.marginInlineStart).toBe("0px");
  }
  view.lifecycle.unmount();
});

it("keeps an icon-only New project button first on a phone and the text label on desktop", async () => {
  state.display = "classic";
  setCompactViewport(true);
  const compact = mountTree([]);
  const compactButton = await compact.findByRole("button", {
    name: "New project",
  });
  const tree = compact.baseElement.querySelector(".pf-tree")!;
  expect(tree.firstElementChild).toBe(compactButton);
  expect(compactButton.textContent.trim()).toBe("");
  compact.lifecycle.unmount();

  document.documentElement.lang = "ru";
  const russian = mountTree([]);
  await russian.findByRole("button", { name: "Новый проект" });
  russian.lifecycle.unmount();

  document.documentElement.lang = "en";
  setCompactViewport(false);
  const desktop = mountTree([]);
  const desktopButton = await desktop.findByRole("button", {
    name: "New project",
  });
  expect(desktopButton.textContent).toContain("New project");
  expect(desktopButton.getAttribute("aria-label")).toBeNull();
  desktop.lifecycle.unmount();
});

it("speaks Russian from navigator.language when nothing is stored, English from a stored choice", async () => {
  state.display = "classic";
  document.documentElement.lang = "";
  Object.defineProperty(window.navigator, "language", {
    value: "ru-RU",
    configurable: true,
  });
  const russian = mountTree([]);
  await russian.findByRole("button", { name: "Новый проект" });
  russian.lifecycle.unmount();

  localStorage.setItem("project-folders:language", "en");
  const english = mountTree([]);
  const stored = await english.findByRole("button", { name: "New project" });
  expect(stored.textContent).toContain("New project");
  english.lifecycle.unmount();
});
