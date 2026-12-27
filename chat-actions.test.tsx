// @vitest-environment jsdom
import { beforeAll, afterEach, expect, it } from "vitest";
import { fireEvent, waitFor, cleanup } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { installTestMatchMedia, setCompactViewport } from "./test-match-media";
let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
});
afterEach(() => {
  setCompactViewport(false);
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
const folder = { ...root, id: "f1", path: "/work/Section", name: "Section" };
function mount(failMove = false, scrollElement?: HTMLElement) {
  return renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {}, ...(scrollElement && { experimental_scrollElement: scrollElement }) },
    {
      sidebarThreads: { threads: [thread], projects: [] },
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
        {
          key: "bb--core/pin",
          pluginId: "bb--core",
          group: "1_state",
          action: {
            label: "Pin",
            icon: "Pin",
            run: async () => {},
          },
        },
      ],
      sdk: {
        threads: {
          update: async () => ({}) as never,
          markRead: async () => ({}) as never,
          markUnread: async () => ({}) as never,
          pin: async () => ({}) as never,
          unpin: async () => ({}) as never,
        },
      },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: {},
          errors: [],
        }),
        project_group_create: ({ name }) => ({ id: "pg-new", name, sort: 0 }),
        sidebar_place: () => {
          if (failMove) throw new Error("Section not found.");
          return { ok: true };
        },
        thread_move: () => {
          if (failMove) throw new Error("Section not found.");
          return { path: "/work/Section", asked: true };
        },
      },
    },
  );
}
function pointerDrop(source: Element, target: Element) {
  const original = document.elementFromPoint;
  (document as { elementFromPoint: typeof document.elementFromPoint }).elementFromPoint =
    () => target;
  try {
    fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 20, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20, pointerId: 1 });
  } finally {
    (document as { elementFromPoint: typeof document.elementFromPoint }).elementFromPoint =
      original;
  }
}
it("opens the project menu on right-click with the same actions as the ellipsis", async () => {
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Project"));
  expect(
    await view.findByRole("menuitem", { name: /New section/ }),
  ).toBeTruthy();
  expect(view.getByRole("menuitem", { name: "New project" })).toBeTruthy();
  expect(view.getByRole("menuitem", { name: /^Move$/ })).toBeTruthy();
  expect(view.getByRole("menuitem", { name: /^Delete$/ })).toBeTruthy();
  expect(view.queryByRole("menuitem", { name: /^Archive$/ })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Mark all as read" })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Appearance" })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Working rules" })).toBeNull();
  view.lifecycle.unmount();
});
it.each(["new project", "project row", "ellipsis", "compact ellipsis"])(
  "creates an unassigned top-level project group from %s",
  async (entry) => {
    if (entry === "compact ellipsis") setCompactViewport(true);
    const view = mount();
    if (entry === "new project") {
      const button = await view.findByRole("button", { name: "New project" });
      expect(button.closest(".pf-tree")?.firstElementChild).toBe(button);
      fireEvent.contextMenu(button);
    } else if (entry === "project row") {
      fireEvent.contextMenu(await view.findByRole("button", { name: "Project" }));
    } else {
      const button = await view.findByRole("button", { name: "Chat actions: Project" });
      if (entry === "compact ellipsis") fireEvent.click(button);
      else fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
    }

    fireEvent.click(await view.findByRole("menuitem", { name: "New project group" }));
    await view.findByRole("dialog", { name: "New project group" });
    expect(view.inspection.rpcCalls.some((call) => call.method === "project_group_create")).toBe(false);

    const name = view.getByRole("textbox", { name: "Group name" });
    fireEvent.change(name, { target: { value: "Clients" } });
    fireEvent.submit(name.closest("form")!);
    await waitFor(() => {
      expect(view.queryByRole("dialog", { name: "New project group" })).toBeNull();
    });
    expect(view.inspection.rpcCalls.filter(({ method }) =>
      ["project_group_create", "project_group_assign", "project_move", "group_create"].includes(method)
    ).map(({ method, input }) => ({ method, input }))).toEqual([
      { method: "project_group_create", input: { name: "Clients" } },
    ]);
    view.lifecycle.unmount();
  },
);

it("keeps the normal New project click opening the project form", async () => {
  const view = mount();
  fireEvent.click(await view.findByRole("button", { name: "New project" }));
  expect(await view.findByRole("dialog", { name: "New project" })).toBeTruthy();
  expect(view.queryByRole("menu")).toBeNull();
  expect(view.queryByRole("dialog", { name: "New project group" })).toBeNull();
  view.lifecycle.unmount();
});

it("sends new chats on a project to the plugin composer with the section tree", async () => {
  const view = mount();
  fireEvent.click(
    await view.findByRole("button", { name: "New chat: Project" }),
  );
  expect(
    view.inspection.navigateCalls.some(
      (c) =>
        c.method === "toPluginPanel" &&
        JSON.stringify(c).includes("chat/p1/root:h1"),
    ),
  ).toBe(true);
  expect(
    view.inspection.navigateCalls.some((c) => c.method === "toCompose"),
  ).toBe(false);
  view.lifecycle.unmount();
});
it("opens the section menu on right-click with delete, not new project", async () => {
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Section"));
  expect(
    await view.findByRole("menuitem", { name: /New section/ }),
  ).toBeTruthy();
  expect(view.getByRole("menuitem", { name: /^Delete$/ })).toBeTruthy();
  expect(view.queryByRole("menuitem", { name: /New project/ })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Mark all as read" })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Appearance" })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Working rules" })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Change path" })).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Move to group…" })).toBeNull();
  view.lifecycle.unmount();
});
it("hides a chat idle for over 48 hours under Show all", async () => {
  const idleAgo = Date.now() - 49 * 60 * 60 * 1000;
  const idle: PluginSidebarThread = {
    ...thread,
    id: "idle-t1",
    title: "Old idle chat",
    createdAt: idleAgo,
    updatedAt: idleAgo,
    lastReadAt: idleAgo,
    latestAttentionAt: idleAgo,
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [thread, idle], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: {},
          errors: [],
        }),
      },
    },
  );
  expect(await view.findByText("Example chat")).toBeTruthy();
  expect(view.queryByText("Old idle chat")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: /Show all/ }));
  expect(await view.findByText("Old idle chat")).toBeTruthy();
  view.lifecycle.unmount();
});
it("opens the chat action menu on right-click and offers native actions plus move", async () => {
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Example chat"));
  expect(await view.findByText("Move to section…")).toBeTruthy();
  expect(await view.findByText("Pin")).toBeTruthy();
  view.lifecycle.unmount();
});
it("files a chat on its own device without moving the workspace or starting a turn", async () => {
  const view = mount();
  const chat = (await view.findByText("Example chat")).closest(".pf-thread")!;
  const target = (await view.findByText("Section")).closest(".pf-heading")!;
  pointerDrop(chat, target);
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((call) => call.method === "sidebar_place"),
    ).toBe(true),
  );
  expect(await view.findByRole("status")).toBeTruthy();
  expect(
    view.inspection.rpcCalls.some((call) => ["thread_move", "thread_place"].includes(call.method)),
  ).toBe(false);
  expect(view.inspection.sdkCalls.some((call) => call.method === "threads.send")).toBe(false);
  view.lifecycle.unmount();
});
it("updates the highlighted section during autoscroll without another pointer move", async () => {
  const scroller = document.createElement("div");
  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  const view = mount(false, scroller);
  const chat = (await view.findByText("Example chat")).closest(".pf-thread")!;
  const a = (await view.findByText("Project")).closest(".pf-heading")!;
  const b = (await view.findByText("Section")).closest(".pf-heading")!;
  const original = document.elementFromPoint;
  document.elementFromPoint = () => scroller.scrollTop > 0 ? b : a;
  try {
    fireEvent.pointerDown(chat, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 95, pointerId: 1 });
    expect(a.classList.contains("pf-drop-target")).toBe(true);
    await waitFor(() => expect(b.classList.contains("pf-drop-target")).toBe(true));
    expect(a.classList.contains("pf-drop-target")).toBe(false);
    fireEvent.pointerUp(window, { clientX: 20, clientY: 95, pointerId: 1 });
    expect(view.inspection.rpcCalls.find(c => c.method === "sidebar_place")?.input)
      .toMatchObject({ threadIds: ["t1"], target: { kind: "folder", id: folder.id } });
  } finally {
    view.lifecycle.unmount();
    document.elementFromPoint = original;
  }
});

it("uses the release coordinates rather than the last highlighted target", async () => {
  const view = mount();
  const chat = (await view.findByText("Example chat")).closest(".pf-thread")!;
  const a = (await view.findByText("Project")).closest(".pf-heading")!;
  const b = (await view.findByText("Section")).closest(".pf-heading")!;
  const original = document.elementFromPoint;
  document.elementFromPoint = (x) => x < 30 ? a : b;
  try {
    fireEvent.pointerDown(chat, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 20, pointerId: 1 });
    expect(a.classList.contains("pf-drop-target")).toBe(true);
    fireEvent.pointerUp(window, { clientX: 40, clientY: 20, pointerId: 1 });
    expect(view.inspection.rpcCalls.find(c => c.method === "sidebar_place")?.input)
      .toMatchObject({ threadIds: ["t1"], target: { kind: "folder", id: folder.id } });
  } finally {
    view.lifecycle.unmount();
    document.elementFromPoint = original;
  }
});
it("offers inline rename from the context menu and supports Escape", async () => {
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Example chat"));
  fireEvent.click(await view.findByText("Rename"));
  const input = await view.findByRole("textbox", { name: "Rename" });
  expect((input as HTMLInputElement).value).toBe("Example chat");
  fireEvent.change(input, { target: { value: "Changed" } });
  fireEvent.keyDown(input, { key: "Escape" });
  expect(await view.findByText("Example chat")).toBeTruthy();
  view.lifecycle.unmount();
});
it("starts inline rename on double-click", async () => {
  const view = mount();
  fireEvent.doubleClick(await view.findByText("Example chat"));
  expect(await view.findByRole("textbox", { name: "Rename" })).toBeTruthy();
  view.lifecycle.unmount();
});
it("saves a renamed title through the native BB action", async () => {
  const view = mount();
  fireEvent.doubleClick(await view.findByText("Example chat"));
  const input = await view.findByRole("textbox", { name: "Rename" });
  fireEvent.change(input, { target: { value: "Updated title" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() =>
    expect(
      view.inspection.sdkCalls.some(
        (c) =>
          c.method === "threads.update" &&
          JSON.stringify(c.args).includes("Updated title"),
      ),
    ).toBe(true),
  );
  view.lifecycle.unmount();
});
it("reports a rejected drop without opening the destination dialog", async () => {
  const view = mount(true);
  const chat = (await view.findByText("Example chat")).closest(".pf-thread")!;
  const target = (await view.findByText("Section")).closest(".pf-heading")!;
  pointerDrop(chat, target);
  expect(await view.findByRole("alert")).toBeTruthy();
  expect(view.queryByRole("dialog")).toBeNull();
  view.lifecycle.unmount();
});
it("selects a destination before explicitly moving from the menu", async () => {
  const view = mount();
  fireEvent.contextMenu(await view.findByText("Example chat"));
  fireEvent.click(await view.findByText("Move to section…"));
  const dialog = await view.findByRole("dialog");
  const section = Array.from(dialog.querySelectorAll("button")).find(
    (b) => b.textContent === "Section",
  )!;
  fireEvent.click(section);
  expect(view.inspection.rpcCalls.some((c) => c.method === "thread_move")).toBe(
    false,
  );
  fireEvent.click(
    await view.findByRole("button", { name: "Move", exact: true }),
  );
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "thread_move"),
    ).toBe(true),
  );
  view.lifecycle.unmount();
});
it("only files a chat into a section that lives on another device", async () => {
  // A chat cannot change machine, so its folder stays where it works.
  const remote = {
    ...folder,
    id: "f2",
    hostId: "h2",
    path: "/srv/project/Server",
    name: "Server",
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [thread], projects: [] },
      sdk: {
        threads: {
          update: async () => ({}) as never,
          markRead: async () => ({}) as never,
          markUnread: async () => ({}) as never,
          pin: async () => ({}) as never,
          unpin: async () => ({}) as never,
        },
      },
      rpc: {
        list: () => ({
          folders: [folder, remote],
          roots: [root, { ...root, hostId: "h2", path: "/srv/project" }],
          bindings: {},
          places: {},
          errors: [],
          machines: [
            { id: "h1", name: "Mini", connected: true },
            { id: "h2", name: "OVH", connected: true },
          ],
        }),
        thread_place: () => ({ ok: true }),
      },
    },
  );
  fireEvent.contextMenu(await view.findByText("Example chat"));
  fireEvent.click(await view.findByText("Move to section…"));
  const dialog = await view.findByRole("dialog");
  const remoteRow = Array.from(dialog.querySelectorAll("button")).find((b) =>
    b.textContent?.startsWith("Server"),
  )!;
  fireEvent.click(remoteRow);
  fireEvent.click(
    await view.findByRole("button", { name: "Move", exact: true }),
  );
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "thread_place"),
    ).toBe(true),
  );
  expect(view.inspection.rpcCalls.some((c) => c.method === "thread_move")).toBe(
    false,
  );
  view.lifecycle.unmount();
});
it("auto-collapses section when chats have been inactive for over 2 hours and expands on toggle", async () => {
  const oldThread: PluginSidebarThread = {
    ...thread,
    id: "old-t1",
    title: "Inactive chat",
    updatedAt: Date.now() - 3 * 60 * 60 * 1000,
    latestAttentionAt: Date.now() - 3 * 60 * 60 * 1000,
    createdAt: Date.now() - 3 * 60 * 60 * 1000,
    environment: {
      id: "env-sec",
      name: null,
      branchName: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [oldThread], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: { "env-sec": folder.id },
          errors: [],
        }),
      },
    },
  );

  expect(await view.findByText("Section")).toBeTruthy();
  expect(view.queryByText("Inactive chat")).toBeNull();

  fireEvent.click(view.getByText("Section"));
  expect(await view.findByText("Inactive chat")).toBeTruthy();

  view.lifecycle.unmount();
});
it("allows manual collapse even when active thread is inside the section", async () => {
  const activeThread: PluginSidebarThread = {
    ...thread,
    id: "active-t1",
    title: "Working chat",
    environment: {
      id: "env-sec",
      name: null,
      branchName: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: "active-t1", onNavigate() {} },
    {
      sidebarThreads: { threads: [activeThread], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: { "env-sec": folder.id },
          errors: [],
        }),
      },
    },
  );

  expect(await view.findByText("Working chat")).toBeTruthy();

  // User clicks to collapse section
  fireEvent.click(view.getByText("Section"));
  await waitFor(() => {
    expect(view.queryByText("Working chat")).toBeNull();
  });

  view.lifecycle.unmount();
});
it("styles section and project labels as bold/unread when there is an unread chat", async () => {
  const unreadThread: PluginSidebarThread = {
    ...thread,
    id: "unread-t1",
    title: "Unread chat",
    isUnread: true,
    environment: {
      id: "env-sec",
      name: null,
      branchName: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [unreadThread], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: { "env-sec": folder.id },
          errors: [],
        }),
      },
    },
  );

  const sectionBtn = (await view.findByText("Section")).closest("button")!;
  expect(sectionBtn.className).toContain("pf-unread");

  const projectBtn = (await view.findByText("Project")).closest("button")!;
  expect(projectBtn.className).toContain("pf-unread");

  view.lifecycle.unmount();
});
it("files a chat from a section on another device into any section of its project", async () => {
  const remoteRoot = { ...root, hostId: "h2", path: "/srv/work" };
  const group = {
    ...folder,
    id: "g1",
    parentId: folder.id,
    name: "Group",
    path: "@group/g1",
    kind: "group",
  };
  const remote = {
    ...folder,
    id: "f2",
    hostId: "h2",
    parentId: group.id,
    name: "Remote",
    path: "/srv/sites/remote",
  };
  const remoteChat: PluginSidebarThread = {
    ...thread,
    id: "t2",
    title: "Remote chat",
    host: { id: "h2", name: "Hub" },
    updatedAt: Date.now(),
    latestAttentionAt: Date.now(),
    environment: {
      id: "env-remote",
      name: null,
      branchName: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [remoteChat], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder, group, remote],
          roots: [root, remoteRoot],
          bindings: { "env-remote": remote.id },
          places: {},
          errors: [],
          machines: [
            { id: "h1", name: "Mini", connected: true },
            { id: "h2", name: "Hub", connected: true },
          ],
        }),
        thread_place: () => ({ ok: true }),
      },
    },
  );
  fireEvent.contextMenu(await view.findByText("Remote chat"));
  fireEvent.click(await view.findByText("Move to section…"));
  const dialog = await view.findByRole("dialog");
  const row = (name: string) =>
    Array.from(dialog.querySelectorAll("button.pf-move-target")).find((b) =>
      b.textContent?.includes(name),
    ) as HTMLButtonElement;
  // The project appears once, with its whole tree under it.
  expect(
    Array.from(dialog.querySelectorAll("button.pf-move-target")).filter((b) =>
      b.textContent?.includes("Project"),
    ),
  ).toHaveLength(1);
  expect(row("Remote").textContent).toContain("Currently here");
  // A section on the other device takes the chat: only the tree place changes.
  expect(row("Section").disabled).toBe(false);
  // A group takes chats too: only the tree place changes.
  expect(row("Group").disabled).toBe(false);
  fireEvent.click(row("Section"));
  fireEvent.click(
    await view.findByRole("button", { name: "Move", exact: true }),
  );
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some(
        (c) =>
          c.method === "thread_place" &&
          JSON.stringify(c.input) ===
            JSON.stringify({
              threadId: "t2",
              projectId: "p1",
              folderId: "f1",
            }),
      ),
    ).toBe(true),
  );
  view.lifecycle.unmount();
});
it("shows where a filed chat works and offers to file it back", async () => {
  // A section of the server, holding a chat that runs on the laptop.
  const other = {
    ...folder,
    id: "f2",
    hostId: "h2",
    path: "/srv/project/Other",
    name: "Other",
  };
  const filed: PluginSidebarThread = {
    ...thread,
    id: "t3",
    title: "Filed chat",
    updatedAt: Date.now(),
    latestAttentionAt: Date.now(),
    environment: {
      id: "env-sec",
      name: null,
      branchName: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [filed], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder, other],
          roots: [root, { ...root, hostId: "h2", path: "/srv/project" }],
          bindings: { "env-sec": folder.id },
          places: { t3: other.id },
          errors: [],
          machines: [
            { id: "h1", name: "Mini", connected: true },
            { id: "h2", name: "OVH", connected: true },
          ],
        }),
        thread_place_clear: () => ({ ok: true }),
      },
    },
  );
  const row = (await view.findByText("Filed chat")).closest(".pf-thread")!;
  // Listed under Other, and named by the machine it really runs on; the
  // folder itself is in the badge's tooltip.
  expect(row.textContent).toContain("Mini");
  expect(row.querySelector(".pf-host-badge")?.getAttribute("title")).toContain(
    "/work/Section",
  );
  fireEvent.contextMenu(await view.findByText("Filed chat"));
  fireEvent.click(await view.findByText("File back where it works"));
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "thread_place_clear"),
    ).toBe(true),
  );
  view.lifecycle.unmount();
});
it("files a dropped chat under a group without moving its folder", async () => {
  const group = {
    ...folder,
    id: "g1",
    parentId: null,
    name: "Group",
    path: "@group/g1",
    kind: "group",
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [thread], projects: [] },
      sdk: {
        threads: {
          update: async () => ({}) as never,
          markRead: async () => ({}) as never,
          markUnread: async () => ({}) as never,
          pin: async () => ({}) as never,
          unpin: async () => ({}) as never,
        },
      },
      rpc: {
        sidebar_place: () => ({ ok: true }),
        list: () => ({
          folders: [folder, group],
          roots: [root],
          bindings: {},
          places: {},
          errors: [],
          machines: [{ id: "h1", name: "Mini", connected: true }],
        }),
      },
    },
  );
  const chat = (await view.findByText("Example chat")).closest(".pf-thread")!;
  const target = (await view.findByText("Group")).closest(".pf-heading")!;
  const original = document.elementFromPoint;
  (document as { elementFromPoint: typeof document.elementFromPoint }).elementFromPoint =
    () => target;
  try {
    fireEvent.pointerDown(chat, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 20, pointerId: 1 });
    expect(target.className).toContain("pf-drop-target");
    expect(target.className).not.toContain("pf-drop-refused");
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20, pointerId: 1 });
  } finally {
    (document as { elementFromPoint: typeof document.elementFromPoint }).elementFromPoint =
      original;
  }
  await waitFor(() =>
    expect(
      view.inspection.rpcCalls.some((c) => c.method === "sidebar_place"),
    ).toBe(true),
  );
  expect(
    view.inspection.rpcCalls.some((c) => c.method === "thread_move"),
  ).toBe(false);
  view.lifecycle.unmount();
});
it("opens the folder ellipsis on a phone-width viewport without crashing", async () => {
  setCompactViewport(true);
  const view = mount();
  fireEvent.click(
    await view.findByRole("button", { name: "Chat actions: Project" }),
  );
  expect(
    await view.findByRole("menuitem", { name: /New section/ }),
  ).toBeTruthy();
  expect(view.getByText("Sorting")).toBeTruthy();
  fireEvent.click(view.getByText("Sorting"));
  expect(await view.findByText("Chat sorting")).toBeTruthy();
  expect(view.getByText("Section sorting")).toBeTruthy();
  expect(
    view.getByRole("menuitemradio", { name: /Recent activity/ }),
  ).toBeTruthy();
  expect(view.getByRole("menuitemradio", { name: /Active first/ })).toBeTruthy();
  expect(view.getByRole("menuitemradio", { name: /Manual order/ })).toBeTruthy();
  view.lifecycle.unmount();
});

it("marks a chat only when its section belongs to another machine", async () => {
  // Same machine: moving a chat around the tree is an arrangement, not a
  // mismatch, and needs no badge.
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [thread], projects: [] },
      sdk: {
        threads: {
          update: async () => ({}) as never,
          markRead: async () => ({}) as never,
          markUnread: async () => ({}) as never,
          pin: async () => ({}) as never,
          unpin: async () => ({}) as never,
        },
      },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: { e1: "f1" },
          places: { [thread.id]: "" },
          errors: [],
          machines: [{ id: "h1", name: "Mini", connected: true }],
        }),
      },
    },
  );
  const title = await view.findByText("Example chat");
  expect(title.parentElement?.querySelector(".pf-host-badge")).toBeNull();
  view.lifecycle.unmount();
});
it("keeps the title truncated when a chat shows the folder it works in", async () => {
  const remote = {
    ...folder,
    id: "f9",
    hostId: "h2",
    path: "/srv/project/Server",
    name: "Server",
  };
  // A chat filed away from its working folder carries a badge after the title.
  // The title has to keep the truncation rules; when they were bound to the
  // last span, the badge took them and long titles wrapped over three lines.
  const active = {
    ...thread,
    updatedAt: Date.now(),
    latestAttentionAt: Date.now(),
    createdAt: Date.now(),
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [active], projects: [] },
      rpc: {
        list: () => ({
          folders: [folder, remote],
          roots: [root, { ...root, hostId: "h2", path: "/srv/project" }],
          errors: [],
          // Filed into a section of the server while it works on the laptop.
          places: { [thread.id]: remote.id },
          bindings: { e1: "f1" },
          machines: [
            { id: "h1", name: "Mini", connected: true },
            { id: "h2", name: "OVH", connected: true },
          ],
        }),
      },
    },
  );
  const title = await view.findByText("Example chat");
  expect(title.className).toContain("pf-thread-title");
  const badge = title.parentElement?.querySelector(".pf-host-badge");
  expect(badge).toBeTruthy();
  expect(title.nextElementSibling).toBe(badge);
  // The machine the chat runs on, with its folder in the tooltip.
  expect(badge?.textContent).toBe("Mini");
  expect(badge?.getAttribute("title")).toContain("/work/Section");
  view.lifecycle.unmount();
});
it("marks unread subtree chats read and skips archived and pending", async () => {
  const nested = {
    ...folder,
    id: "f2",
    parentId: "f1",
    path: "/work/Section/Nested",
    name: "Nested",
  };
  const unread = { ...thread, isUnread: true };
  const nestedUnread = {
    ...thread,
    id: "t2",
    title: "Nested unread",
    environment: { ...thread.environment, id: "e2" },
    isUnread: true,
  };
  const pending = {
    ...thread,
    id: "t3",
    title: "Waiting chat",
    isUnread: true,
    hasPendingInteraction: true,
  };
  const archived = {
    ...thread,
    id: "t4",
    title: "Archived unread",
    isUnread: true,
    isArchived: true,
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: {
        threads: [unread, nestedUnread, pending, archived],
        projects: [],
      },
      sdk: { threads: { markRead: async () => ({}) as never } },
      rpc: {
        list: () => ({
          folders: [folder, nested],
          roots: [root],
          bindings: { e1: "f1", e2: "f2" },
          errors: [],
        }),
      },
    },
  );
  fireEvent.contextMenu(await view.findByText("Section"));
  fireEvent.click(await view.findByRole("menuitem", { name: "Mark all as read" }));
  await waitFor(() => {
    const reads = view.inspection.sdkCalls.filter(
      (call) => call.method === "threads.markRead",
    );
    expect(
      reads.map((call) => (call.args[0] as { threadId: string }).threadId).sort(),
    ).toEqual(["t1", "t2"]);
  });
  view.lifecycle.unmount();
});
it("marks every unread project chat from the project root menu", async () => {
  const atRoot = { ...thread, isUnread: true };
  const inSection = {
    ...thread,
    id: "t2",
    title: "Section unread",
    environment: { ...thread.environment, id: "e2" },
    isUnread: true,
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: { threads: [atRoot, inSection], projects: [] },
      sdk: { threads: { markRead: async () => ({}) as never } },
      rpc: {
        list: () => ({
          folders: [folder],
          roots: [root],
          bindings: { e2: "f1" },
          errors: [],
        }),
      },
    },
  );
  fireEvent.contextMenu(await view.findByText("Project"));
  fireEvent.click(await view.findByRole("menuitem", { name: "Mark all as read" }));
  await waitFor(() => {
    const reads = view.inspection.sdkCalls.filter(
      (call) => call.method === "threads.markRead",
    );
    expect(
      reads.map((call) => (call.args[0] as { threadId: string }).threadId).sort(),
    ).toEqual(["t1", "t2"]);
  });
  view.lifecycle.unmount();
});
it("keeps Shift-range selection in visual device-first order when rootless projects follow MachineSidebar", async () => {
  const now = Date.now();
  const chatA = {
    ...thread,
    id: "tA",
    projectId: "p1",
    title: "Chat A",
    updatedAt: now + 40,
    latestAttentionAt: now + 40,
  };
  const chatB = {
    ...thread,
    id: "tB",
    projectId: "p1",
    title: "Chat B",
    updatedAt: now + 30,
    latestAttentionAt: now + 30,
  };
  const chatC = {
    ...thread,
    id: "tC",
    projectId: "p-rootless",
    title: "Chat C",
    environment: null,
    updatedAt: now + 20,
    latestAttentionAt: now + 20,
  };
  const chatD = {
    ...thread,
    id: "tD",
    projectId: "p-rootless",
    title: "Chat D",
    environment: null,
    updatedAt: now + 10,
    latestAttentionAt: now + 10,
  };
  const view = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: {
        threads: [chatA, chatB, chatC, chatD],
        projects: [{ id: "p-rootless", name: "Rootless", isPersonal: false }],
      },
      rpc: {
        list: () => ({
          folders: [],
          roots: [root],
          machines: [{ id: "h1", name: "Mini", connected: true }],
          bindings: {},
          errors: [],
        }),
        prefs_get: () => ({
          prefs: {
            view: { groupByMachine: true },
          },
          items: {},
        }),
      },
    },
  );

  const rowB = await view.findByText("Chat B");
  const rowC = await view.findByText("Chat C");
  fireEvent.click(rowB, { shiftKey: true });
  fireEvent.click(rowC, { shiftKey: true });

  await waitFor(() => {
    const selected = Array.from(
      view.container.querySelectorAll<HTMLElement>(
        ".pf-selected [data-sidebar-thread-id]",
      ),
    ).map((el) => el.dataset.sidebarThreadId);
    expect(selected).toEqual(["tB", "tC"]);
  });
  view.lifecycle.unmount();
});
it("displays bb harness chats (projectId: null) inside their bound section in both flat and device-grouped trees", async () => {
  const harnessChat = {
    ...thread,
    id: "t-harness",
    projectId: null,
    title: "Harness chat",
    environment: null,
    experimental_workEnvironmentIds: ["env-harness"],
  };
  for (const groupByMachine of [false, true]) {
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      {
        sidebarThreads: {
          threads: [harnessChat],
          projects: [{ id: "personal", name: "Personal", isPersonal: true }],
        },
        rpc: {
          list: () => ({
            folders: [folder],
            roots: [root],
            machines: [{ id: "h1", name: "Mini", connected: true }],
            bindings: { "env-harness": "f1" },
            errors: [],
          }),
          prefs_get: () => ({
            prefs: {
              view: { groupByMachine },
              chatList: { autoCollapseInactive: false },
            },
            items: {},
          }),
        },
      },
    );
    expect(await view.findByText("Harness chat")).toBeTruthy();
    view.lifecycle.unmount();
  }
});

it.each([false, true])("rolls up distinct chat icons through closed ancestors (compact %s)", async (compact) => {
  setCompactViewport(compact);
  const threads: PluginSidebarThread[] = [
    { ...thread, isUnread: true },
    { ...thread, id: "t2", isUnread: true },
    { ...thread, id: "t3", indicator: "runtime" },
    { ...thread, id: "t4", hasPendingInteraction: true },
    { ...thread, id: "t5", indicator: "unread-error", isArchived: true },
    { ...thread, id: "t6", indicator: "queued-failed" },
    { ...thread, id: "t7", indicator: "queued-waiting" },
    { ...thread, id: "t8", indicator: "runtime", queuedWork: "waiting" },
    { ...thread, id: "t9" },
  ];
  const view = renderSlot(app.threadLists[0]!, { activeThreadId: null, onNavigate() {} }, {
    sidebarThreads: { threads, projects: [] },
    sidebarDraftThreadIds: ["t1", "t2"],
    rpc: {
      thread_flags_get: () => ({ t9: 1 }),
      list: () => ({
        folders: [folder, { ...folder, id: "f2", parentId: folder.id, name: "Leaf" }],
        roots: [root],
        bindings: { e1: "f2" },
        errors: [],
        projectGroups: [
          { id: "g1", name: "Outer", sort: 0 },
        ],
        projectGroupMembers: { p1: "g1" },
      }),
    },
  });
  const icons = (button: Element) =>
    Array.from(button.querySelectorAll("[data-status-icon]"), el => el.getAttribute("data-status-icon"));
  const overflow = (button: Element) =>
    button.querySelector("[data-status-overflow]")?.textContent ?? null;
  const statusLabel = (button: Element) =>
    button.querySelector(".pf-collapsed-status")?.getAttribute("aria-label") ?? "";
  for (const name of ["Leaf", "Section", "Project", "Outer"]) {
    const button = (await view.findByText(name)).closest("button")!;
    expect(icons(button)).toEqual([]);
    fireEvent.click(button);
    await waitFor(() => expect(icons(button)).toEqual(["queued-failed", "waiting"]));
    expect(overflow(button)).toBe("+5");
    expect(statusLabel(button).split(" · ")).toHaveLength(7);
  }
  fireEvent.click(view.getByText("Outer"));
  expect(icons(view.getByText("Outer").closest("button")!)).toEqual([]);
  const projectBtn = view.getByText("Project").closest("button")!;
  expect(icons(projectBtn)).toEqual(["queued-failed", "waiting"]);
  expect(overflow(projectBtn)).toBe("+5");
  expect(statusLabel(projectBtn).split(" · ")).toHaveLength(7);
  view.lifecycle.unmount();
});

it("shows a pencil for an otherwise inactive chat only in its own collapsed project", async () => {
  const view = renderSlot(app.threadLists[0]!, { activeThreadId: null, onNavigate() {} }, {
    sidebarThreads: { threads: [thread], projects: [] },
    sidebarDraftThreadIds: [thread.id],
    rpc: {
      list: () => ({ folders: [], roots: [root], bindings: {}, errors: [] }),
    },
  });
  const button = (await view.findByText("Project")).closest("button")!;
  fireEvent.click(button);
  await waitFor(() => expect(button.querySelector('[data-status-icon="draft"]')).toBeTruthy());
  fireEvent.click(button);
  expect(button.querySelector('[data-status-icon="draft"]')).toBeNull();
  view.lifecycle.unmount();
});
