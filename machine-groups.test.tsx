// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { installTestMatchMedia } from "./test-match-media";
import {
  defaultPrefs,
  machineKey,
  parseItemStyles,
  parsePrefs,
  prefsSchema,
  presetAppearance,
  projectColor,
  resolveMachineStyle,
  resolveStyle,
} from "./preferences";
import {
  groupRootsByMachine,
  orderMachines,
  projectMachineScopes,
} from "./src/modules/machine-groups/models/tree";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const baseActivity = {
  workflows: 0,
  backgroundAgents: 0,
  backgroundCommands: 0,
  planMode: 0,
  goals: 0,
};

describe("machine-groups logic", () => {
  it("defaults groupByMachine, machineOrder, startingFolders, and machine level for older saved preferences", () => {
    const { groupByMachine: _drop, machineOrder: _dropOrder, ...oldView } =
      defaultPrefs.view;
    const { startingFolders: _dropSf, ...oldProjects } = defaultPrefs.projects;
    const { machine: _dropLevel, ...oldLevels } = defaultPrefs.appearance.levels;
    const legacy = {
      ...defaultPrefs,
      projects: oldProjects,
      view: oldView,
      appearance: { ...defaultPrefs.appearance, levels: oldLevels },
    };
    const parsed = parsePrefs(legacy);
    expect(parsed.view.groupByMachine).toBe(false);
    expect(parsed.view.machineOrder).toEqual([]);
    expect(parsed.projects.startingFolders).toEqual({});
    expect(parsed.appearance.levels.machine).toEqual({
      icon: "icon:Zap",
      fill: "none",
    });
    expect(prefsSchema.parse(legacy).view.groupByMachine).toBe(false);
  });

  it("supports per-machine styles, cascade, machines preset, and machine color inheritance", () => {
    const items = parseItemStyles({
      "m:h1": {
        icon: "emoji:🏠",
        color: "teal",
        fill: "row",
        cascade: true,
        limit: 5,
      },
      "p:p2": { color: "rose" },
      "x:bad": { icon: "icon:Code" },
    });
    expect(Object.keys(items)).toEqual(["m:h1", "p:p2"]);

    // Cascade applies machine style to projects on that machine unless overridden.
    expect(
      resolveStyle({
        prefs: defaultPrefs,
        items,
        folders: [],
        projectId: "p1",
        folder: null,
        hostId: "h1",
      }),
    ).toMatchObject({ icon: "emoji:🏠", color: "teal", fill: "row", limit: 5 });
    expect(
      resolveStyle({
        prefs: defaultPrefs,
        items,
        folders: [],
        projectId: "p2",
        folder: null,
        hostId: "h1",
      }).color,
    ).toBe("rose");

    const prefs = {
      ...defaultPrefs,
      view: { ...defaultPrefs.view, groupByMachine: true },
      appearance: presetAppearance("machines"),
    };
    expect(parsePrefs(JSON.parse(JSON.stringify(prefs)))).toEqual(prefs);

    expect(resolveMachineStyle({ prefs, items, hostId: "h1" })).toEqual({
      icon: "emoji:🏠",
      color: "teal",
      fill: "row",
    });
    expect(resolveMachineStyle({ prefs, items, hostId: "h2" })).toEqual({
      icon: "icon:Server",
      color: projectColor("h2"),
      fill: "row",
    });
    expect(
      resolveStyle({
        prefs,
        items,
        folders: [],
        projectId: "p1",
        folder: null,
        hostId: "h2",
      }).color,
    ).toBe(projectColor("h2"));
  });

  it("groups and orders machines by manual machineOrder first, then connected first", () => {
    const machines = [
      { id: "h_off", name: "OfflineBox", connected: false },
      { id: "h1", name: "homeserver", connected: true },
      { id: "h_empty", name: "EmptyBox", connected: true },
      { id: "h2", name: "Frankfurt", connected: true },
    ];
    const roots = [
      { id: "p1", projectId: "p1", hostId: "h1", name: "z1y1x1" },
      { id: "p1", projectId: "p1", hostId: "h2", name: "z1y1x1" },
      { id: "p2", projectId: "p2", hostId: "h_off", name: "Legacy" },
      { id: "p3", projectId: "p3", hostId: "h2", name: "Reels" },
      { id: "p4", projectId: "p4", hostId: "h_unknown", name: "Orphan" },
    ];

    expect(orderMachines(machines, ["h2", "h_off"]).map((m) => m.id)).toEqual([
      "h2",
      "h_off",
      "h1",
      "h_empty",
    ]);

    const groups = groupRootsByMachine(roots, machines, ["h2"]);
    expect(
      groups.map((g) => [g.id, g.name, g.connected, g.roots.map((r) => r.name)]),
    ).toEqual([
      ["h2", "Frankfurt", true, ["z1y1x1", "Reels"]],
      ["h1", "homeserver", true, ["z1y1x1"]],
      ["h_off", "OfflineBox", false, ["Legacy"]],
      ["h_unknown", "h_unknown", false, ["Orphan"]],
    ]);
  });

  it("partitions threads and sections of a multi-machine project with no duplicates or drops", () => {
    const projectRoots = [
      { id: "p1", projectId: "p1", hostId: "h1", name: "z1y1x1" },
      { id: "p1", projectId: "p1", hostId: "h2", name: "z1y1x1" },
    ];
    const folders = [
      { id: "g1", projectId: "p1", hostId: "h1", parentId: null, kind: "group" },
      { id: "f1", projectId: "p1", hostId: "h1", parentId: "g1" },
      { id: "f2", projectId: "p1", hostId: "h2", parentId: null },
      { id: "g_empty", projectId: "p1", hostId: "h2", parentId: null, kind: "group" },
    ];
    const bindings = { env_f1: "f1", env_f2: "f2" };
    const threads = [
      { id: "t_h1_root", projectId: "p1", host: { id: "h1" } },
      { id: "t_h2_root", projectId: "p1", host: { id: "h2" } },
      { id: "t_f1", projectId: "p1", host: { id: "h1" }, environment: { id: "env_f1" } },
      { id: "t_f2", projectId: "p1", host: { id: "h2" }, environment: { id: "env_f2" } },
      { id: "t_other_host", projectId: "p1", host: { id: "h_other" } },
    ];

    const scopes = projectMachineScopes({
      projectId: "p1", projectRoots, folders, bindings, threads,
    });
    expect(scopes.get("h1")?.folders.map((f) => f.id)).toEqual(["g1", "f1"]);
    expect(scopes.get("h2")?.folders.map((f) => f.id)).toEqual(["f2", "g_empty"]);
    expect(scopes.get("h1")?.threads.map((t) => t.id)).toEqual(["t_h1_root", "t_f1", "t_other_host"]);
    expect(scopes.get("h2")?.threads.map((t) => t.id)).toEqual(["t_h2_root", "t_f2"]);
  });

  it("keeps group-filed chats and empty nested groups in a rendered branch", () => {
    const shared = { projectId: "p1", name: "Project" };
    const projectRoots = [
      { ...shared, id: "p1", hostId: "h1" },
      { ...shared, id: "p1", hostId: "h2" },
    ];
    const folders = [
      { ...shared, id: "empty", hostId: "h1", parentId: null, kind: "group" },
      { ...shared, id: "real", hostId: "h1", parentId: null },
      { ...shared, id: "nested", hostId: "h2", parentId: "real" },
      { ...shared, id: "nested-empty", hostId: "h2", parentId: "nested", kind: "group" },
      { ...shared, id: "shared", hostId: "h1", parentId: null, kind: "group" },
      { ...shared, id: "left", hostId: "h1", parentId: "shared" },
      { ...shared, id: "right", hostId: "h2", parentId: "shared" },
    ];
    const threads = ["cross", "nested-chat", "shared-chat"].map((id) => ({
      ...shared, id, host: { id: "h2" },
    }));
    const scopes = projectMachineScopes({
      projectId: "p1", projectRoots, folders, bindings: {}, threads,
      places: { cross: "empty", "nested-chat": "nested-empty", "shared-chat": "shared" },
    });
    expect(scopes.get("h1")?.folders.map((f) => f.id)).toEqual([
      "empty", "real", "nested", "nested-empty", "shared", "left",
    ]);
    expect(scopes.get("h1")?.threads.map((t) => t.id)).toEqual(["cross", "nested-chat"]);
    expect(scopes.get("h2")?.folders.map((f) => f.id)).toEqual(["shared", "right"]);
    expect(scopes.get("h2")?.threads.map((t) => t.id)).toEqual(["shared-chat"]);
  });
});

describe("machine grouping UI", () => {
  const machines = [
    { id: "h1", name: "homeserver", connected: true },
    { id: "h2", name: "Frankfurt", connected: true },
    { id: "h3", name: "London", connected: true },
  ];
  const roots = [
    { id: "p1", projectId: "p1", hostId: "h1", parentId: null, path: "/home/iliya/code/z1y1x1", name: "z1y1x1" },
    { id: "p1", projectId: "p1", hostId: "h2", parentId: null, path: "/home/clicker/z1y1x1", name: "z1y1x1" },
    { id: "p2", projectId: "p2", hostId: "h2", parentId: null, path: "/home/clicker/reels", name: "reels_zavod" },
  ];
  const now = Date.now();
  const threads = [
    {
      id: "thr_h1",
      projectId: "p1",
      title: "Home chat",
      titleFallback: "Home chat",
      displayTitle: "Home chat",
      href: "/threads/thr_h1",
      host: { id: "h1", name: "homeserver" },
      providerId: "claude-code",
      status: "idle",
      indicator: "unread",
      indicatorLabel: "Unread",
      hasPendingInteraction: false,
      activity: baseActivity,
      isPinned: false,
      isArchived: false,
      isUnread: true,
      createdAt: now,
      updatedAt: now,
      latestAttentionAt: now,
    },
    {
      id: "thr_h2",
      projectId: "p1",
      title: "Frankfurt chat",
      titleFallback: "Frankfurt chat",
      displayTitle: "Frankfurt chat",
      href: "/threads/thr_h2",
      host: { id: "h2", name: "Frankfurt" },
      providerId: "claude-code",
      status: "idle",
      indicator: "none",
      indicatorLabel: "Idle",
      hasPendingInteraction: false,
      activity: baseActivity,
      isPinned: false,
      isArchived: false,
      isUnread: false,
      createdAt: now,
      updatedAt: now,
      latestAttentionAt: now,
    },
  ];

  it("creates a root group on the copy open in the project card", async () => {
    const panel = renderSlot(
      app.navPanels[0]!,
      { subPath: "select/p1/root:h1" },
      {
        rpc: {
          list: () => ({ folders: [], roots, bindings: {}, errors: [], machines }),
          prefs_get: () => ({
            prefs: defaultPrefs,
            items: {},
            stored: true,
          }),
          group_create: () => ({}),
        },
      },
    );
    const copyTab = await panel.findByRole("tab", { name: /Frankfurt/ });
    fireEvent.click(copyTab);
    expect(copyTab.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(panel.getByRole("button", { name: "More actions" }), {
      key: "Enter",
    });
    fireEvent.click(await panel.findByRole("menuitem", { name: "New group" }));
    const dialog = await panel.findByRole("dialog");
    const name = within(dialog).getByRole("textbox");
    fireEvent.change(name, { target: { value: "On the active copy" } });
    fireEvent.submit(name.closest("form")!);
    await waitFor(() => expect(panel.inspection.rpcCalls).toContainEqual(
      expect.objectContaining({
        method: "group_create",
        input: {
          projectId: "p1",
          folderId: null,
          hostId: "h2",
          name: "On the active copy",
        },
      }),
    ));
    panel.lifecycle.unmount();
  });

  it("toggles groupByMachine, shows machine appearance & management card, and renders indented machine groups", async () => {
    let prefs = structuredClone(defaultPrefs);
    const savedItems: Array<{ key: string; style: unknown }> = [];
    const addedCopies: Array<{ projectId: string; hostId: string; path: string }> = [];
    let resolveLondon: (value: { path: string; parent: null; directories: [] }) => void = () => {};
    const londonHome = new Promise<{ path: string; parent: null; directories: [] }>((resolve) => {
      resolveLondon = resolve;
    });
    const rpc = {
      list: () => ({ folders: [], roots, bindings: {}, errors: [], machines }),
      prefs_get: () => ({ prefs, items: {}, stored: true }),
      prefs_save: (input: { prefs: typeof prefs }) => {
        prefs = input.prefs;
        return { ok: true };
      },
      item_style_save: (input: { key: string; style: unknown }) => {
        savedItems.push(input);
        return { ok: true };
      },
      project_browse: ({ hostId }: { hostId: string }) =>
        hostId === "h3" ? londonHome : {
          path: hostId === "h1" ? "/home/iliya/code" : "/home/clicker",
          parent: null,
          directories: [],
        },
      group_create: () => ({}),
      copy_add: (input: { projectId: string; hostId: string; path: string }) => {
        addedCopies.push(input);
        return { ok: true };
      },
      session_policy_capability: () => ({ available: false }),
      working_folders_capability: () => ({ available: false }),
      project_moves: () => ({ moves: [] }),
      section_moves: () => ({ moves: [] }),
      execution_read: () => ({
        own: {},
        effective: {},
        inherited: {},
        hostId: "h2",
        hosts: [],
        knownHosts: machines.map((m) => ({ id: m.id, name: m.name })),
        fallback: null,
        bb: null,
        agents: { installed: false, supported: false, agents: [], error: null },
      }),
    };

    const settingsView = renderSlot(app.settingsSections[0]!, {}, { rpc });
    const toggle = await settingsView.findByRole("switch", {
      name: /Group projects by machine/,
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    await waitFor(() => expect(prefs.view.groupByMachine).toBe(true));

    // Switch to Appearance tab in settings and verify Machines tab + By machine preset appear.
    fireEvent.click(settingsView.getByRole("button", { name: /^Appearance$/ }));
    await settingsView.findByRole("tab", { name: /Machines/ });
    expect(settingsView.getByRole("radio", { name: /By machine/ })).toBeTruthy();
    expect(settingsView.getByRole("button", { name: /By machine/ })).toBeTruthy();
    settingsView.lifecycle.unmount();

    // Management panel shows Machines section on the left and 4-tab machine card on click.
    const panel = renderSlot(
      app.navPanels[0]!,
      { subPath: "machine/h2" },
      { sidebarThreads: { threads: threads as never, projects: [] }, rpc },
    );
    const card = await panel.findByTestId("pf-machine-card");
    expect(within(card).getByRole("tab", { name: /^Style$/ })).toBeTruthy();
    expect(within(card).getByRole("tab", { name: /^Projects$/ })).toBeTruthy();
    expect(within(card).getByRole("tab", { name: /^Starting folder$/ })).toBeTruthy();
    expect(within(card).getByRole("tab", { name: /^Provider$/ })).toBeTruthy();

    // Projects tab lists projects on Frankfurt.
    fireEvent.click(within(card).getByRole("tab", { name: /^Projects$/ }));
    expect(within(card).getByText("/home/clicker/z1y1x1")).toBeTruthy();
    expect(within(card).getByText("/home/clicker/reels")).toBeTruthy();

    // Starting folder tab saves per-machine starting folder into prefs.projects.startingFolders.
    fireEvent.click(within(card).getByRole("tab", { name: /^Starting folder$/ }));
    const sfInput = within(card).getByRole("textbox", {
      name: /New project starting folder/,
    });
    fireEvent.change(sfInput, { target: { value: "/home/clicker/code" } });
    fireEvent.click(within(card).getByRole("button", { name: /^Save$/ }));
    await waitFor(() =>
      expect(prefs.projects.startingFolders.h2).toBe("/home/clicker/code"),
    );

    // Switch to homeserver and connect reels_zavod from Frankfurt in one click.
    fireEvent.click(panel.getByRole("button", { name: /^homeserver$/ }));
    const homeCard = await panel.findByTestId("pf-machine-card");
    fireEvent.click(within(homeCard).getByRole("tab", { name: /^Projects$/ }));
    await within(homeCard).findByText("Connect projects from other machines");
    // Source machine group starts collapsed.
    expect(
      within(homeCard).queryByRole("textbox", {
        name: /Project folder: reels_zavod/,
      }),
    ).toBeNull();
    const srcGroup = homeCard.querySelector(
      '[data-source-machine-id="h2"]',
    ) as HTMLElement;
    const toggleSrc = within(srcGroup).getByRole("button", {
      name: /Frankfurt/,
    });
    expect(toggleSrc.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggleSrc);
    expect(toggleSrc.getAttribute("aria-expanded")).toBe("true");
    const pathInput = (await within(homeCard).findByRole("textbox", {
      name: /Project folder: reels_zavod/,
    })) as HTMLInputElement;
    await waitFor(() => expect(pathInput.value).toBe("/home/iliya/code/reels"));
    fireEvent.click(within(homeCard).getByRole("button", { name: /^Connect$/ }));
    await waitFor(() =>
      expect(addedCopies).toEqual([
        { projectId: "p2", hostId: "h1", path: "/home/iliya/code/reels" },
      ]),
    );
    fireEvent.click(panel.getByRole("button", { name: /^London$/ }));
    const londonCard = await panel.findByTestId("pf-machine-card");
    const londonGroup = londonCard.querySelector(
      '[data-source-machine-id="h2"]',
    ) as HTMLElement;
    fireEvent.click(within(londonGroup).getByRole("button", { name: /Frankfurt/ }));
    const londonPath = within(londonGroup).getByRole("textbox", {
      name: /Project folder: reels_zavod/,
    }) as HTMLInputElement;
    const londonRow = londonPath.closest("li")!;
    expect(londonPath.value).toBe("");
    expect((within(londonRow).getByRole("button", { name: /^Connect$/ }) as HTMLButtonElement).disabled).toBe(true);
    resolveLondon({ path: "/var/work", parent: null, directories: [] });
    await waitFor(() => expect(londonPath.value).toBe("/var/work/reels"));

    // The existing project context menu must switch away from a machine card.
    const projectRow = panel.getByRole("button", { name: /^z1y1x1$/ }).closest(".pf-side-row")!;
    fireEvent.contextMenu(projectRow);
    fireEvent.click(await panel.findByRole("menuitem", { name: /^Configure$/ }));
    await waitFor(() => expect(panel.queryByTestId("pf-machine-card")).toBeNull());
    panel.lifecycle.unmount();

    // Sidebar Tree renders indented machine groups with scoped chats & actions.
    const view = renderSlot(
      app.threadLists[0]!,
      { activeThreadId: null, onNavigate() {} },
      { sidebarThreads: { threads: threads as never, projects: [] }, rpc },
    );

    await view.findByText("homeserver");
    const homeGroup = view.container.querySelector('[data-machine-id="h1"]') as HTMLElement;
    const ffGroup = view.container.querySelector('[data-machine-id="h2"]') as HTMLElement;
    expect(homeGroup).toBeTruthy();
    expect(ffGroup).toBeTruthy();

    expect(homeGroup.querySelector(":scope > .pf-children")).toBeTruthy();
    expect(ffGroup.querySelector(":scope > .pf-children")).toBeTruthy();

    expect(within(homeGroup).getByText("z1y1x1")).toBeTruthy();
    expect(within(homeGroup).getByText("Home chat")).toBeTruthy();
    expect(within(homeGroup).queryByText("Frankfurt chat")).toBeNull();
    expect(within(homeGroup).queryByText("reels_zavod")).toBeNull();

    expect(within(ffGroup).getByText("z1y1x1")).toBeTruthy();
    expect(within(ffGroup).getByText("Frankfurt chat")).toBeTruthy();
    expect(within(ffGroup).queryByText("Home chat")).toBeNull();
    expect(within(ffGroup).getByText("reels_zavod")).toBeTruthy();

    const chat = within(homeGroup).getByText("Home chat").closest(".pf-thread")!;
    const otherRoot = within(ffGroup).getByText("z1y1x1").closest(".pf-heading")!;
    const originalElementFromPoint = document.elementFromPoint;
    (document as { elementFromPoint: typeof document.elementFromPoint }).elementFromPoint =
      () => otherRoot;
    try {
      fireEvent.pointerDown(chat, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
      fireEvent.pointerMove(window, { clientX: 20, clientY: 20, pointerId: 1 });
      fireEvent.pointerUp(window, { clientX: 20, clientY: 20, pointerId: 1 });
    } finally {
      (document as { elementFromPoint: typeof document.elementFromPoint }).elementFromPoint =
        originalElementFromPoint;
    }
    expect(await view.findByText("The chat stays on its current device.")).toBeTruthy();
    expect(view.inspection.rpcCalls.some(({ method }) => method === "thread_place" || method === "thread_move")).toBe(false);

    fireEvent.contextMenu(otherRoot);
    fireEvent.click(await view.findByRole("menuitem", { name: /^New group$/ }));
    const createGroup = await view.findByRole("dialog");
    fireEvent.change(within(createGroup).getByRole("textbox"), { target: { value: "On Frankfurt" } });
    fireEvent.submit(within(createGroup).getByRole("textbox").closest("form")!);
    await waitFor(() => expect(view.inspection.rpcCalls).toContainEqual(
      expect.objectContaining({ method: "group_create", input: {
        projectId: "p1", folderId: null, hostId: "h2", name: "On Frankfurt",
      } }),
    ));

    const homeBtn = within(homeGroup).getByRole("button", { name: /^homeserver$/ });
    const ffBtn = within(ffGroup).getByRole("button", { name: /^Frankfurt$/ });
    expect(homeBtn.classList.contains("pf-unread")).toBe(true);
    expect(ffBtn.classList.contains("pf-unread")).toBe(false);

    fireEvent.click(within(homeGroup).getByText("z1y1x1"));
    await waitFor(() =>
      expect(within(homeGroup).queryByText("Home chat")).toBeNull(),
    );
    expect(within(ffGroup).getByText("Frankfurt chat")).toBeTruthy();

    fireEvent.click(
      within(ffGroup).getByRole("button", { name: /New chat: z1y1x1/ }),
    );
    expect(view.inspection.navigateCalls).toContainEqual(
      expect.objectContaining({
        method: "toPluginPanel",
        path: "folders",
        options: { subPath: "chat/p1/root:h2" },
      }),
    );

    fireEvent.contextMenu(homeBtn);
    fireEvent.click(await view.findByRole("menuitem", { name: /Appearance/ }));
    const saveBtn = await view.findByRole("button", { name: /^Save$/ });
    fireEvent.click(saveBtn);
    await waitFor(() =>
      expect(savedItems).toContainEqual({ key: machineKey("h1"), style: null }),
    );

    fireEvent.click(ffBtn);
    await waitFor(() =>
      expect(within(ffGroup).queryByText("reels_zavod")).toBeNull(),
    );
    view.lifecycle.unmount();
  });
});
