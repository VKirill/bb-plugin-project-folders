// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const panelState = vi.hoisted(() => ({
  open: true,
  tabs: [] as {
    key: string;
    title: string;
    status: string | null;
    closable: boolean;
    detail:
      | { kind: "file"; path: string }
      | {
          kind: "plugin";
          pluginId: string;
          tab: { kind: "action"; actionId: string };
          params: { path: string; source: { kind: "workspace" | "host" } };
        };
  }[],
}));
const threadState = vi.hoisted(() => ({ archivedAt: null as number | null }));
const link = vi.hoisted(() => ({
  state: "connected",
  signal: (_payload: unknown) => {},
}));
const rpcCalls = vi.hoisted(() => [] as { method: string; input: unknown }[]);

// One object across renders, like BB's own client.
const rpc = vi.hoisted(() => ({
  call: async (method: string, input: unknown) => {
    rpcCalls.push({ method, input });
    return { synced: true, version: 5 };
  },
}));

vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_usePanelTabs: () => ({
    open: panelState.open,
    selectedKey: null,
    tabs: panelState.tabs,
  }),
  experimental_useThread: () =>
    threadState.archivedAt === null
      ? { status: "ready", thread: { archivedAt: null } }
      : { status: "ready", thread: { archivedAt: threadState.archivedAt } },
  useRealtime: (_channel: string, handler: (payload: unknown) => void) => {
    link.signal = handler;
  },
  useRealtimeConnectionState: () => link.state,
  useRpc: () => rpc,
}));
vi.mock("../../../../prefs-store", () => ({
  usePrefs: () => ({
    prefs: { view: { sharedFiles: true } },
    loaded: true,
  }),
}));
vi.mock("../../../shared/ui/notify", () => ({
  showPluginError: vi.fn(),
}));

import {
  makeSharedFilesService,
  type SharedFilesChangedInput,
  type SharedFilesSyncInput,
  type SharedFilesTabSnapshot,
} from "../server/services/shared-files";
import { SharedFiles } from "./row";

const fileTab = (key: string) => ({
  key,
  title: `${key}.md`,
  status: null,
  closable: true,
  detail: { kind: "file" as const, path: `docs/${key}.md` },
});

function props() {
  return { threadId: "thread", projectId: "project", environment: null };
}

beforeEach(() => {
  (globalThis as { __bbPluginRuntime?: unknown }).__bbPluginRuntime = {
    pluginSdkApp: { experimental_usePanelTabs: true, experimental_useThread: true },
  };
});

afterEach(() => {
  cleanup();
  rpcCalls.length = 0;
  link.state = "connected";
  panelState.open = true;
  panelState.tabs = [];
  threadState.archivedAt = null;
  delete (globalThis as { __bbPluginRuntime?: unknown }).__bbPluginRuntime;
});

it("does not treat collapsing the panel as closing its files", async () => {
  panelState.tabs = [fileTab("a")];
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls.some((call) => call.method === "project_file_tabs_pull"))
      .toBe(true);
  });
  rpcCalls.length = 0;
  panelState.open = false;
  view.rerender(<SharedFiles {...props()} />);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(
    rpcCalls.some((call) => call.method === "project_file_tabs_changed"),
  ).toBe(false);
});

it("propagates the last file close even when bb hides the panel in the same update", async () => {
  panelState.tabs = [fileTab("a")];
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls.some((call) => call.method === "project_file_tabs_pull"))
      .toBe(true);
  });
  rpcCalls.length = 0;
  panelState.open = false;
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls).toContainEqual({
      method: "project_file_tabs_changed",
      input: {
        projectId: "project",
        threadId: "thread",
        added: [],
        removed: ["a"],
        visible: [],
        base: 5,
        paneId: expect.any(String),
      },
    });
  });
});

it("propagates the first file opened together with the panel", async () => {
  panelState.open = false;
  panelState.tabs = [];
  const view = render(<SharedFiles {...props()} />);
  panelState.open = true;
  panelState.tabs = [fileTab("first")];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls.map((call) => call.method)).toEqual([
      "project_file_tabs_watch",
      "project_file_tabs_pull",
      "project_file_tabs_changed",
    ]);
  });
  expect(rpcCalls[2]?.input).toMatchObject({
    added: ["first"],
    removed: [],
  });
});

it("excludes a file opened and closed while the first watch is still pending", async () => {
  panelState.open = false;
  panelState.tabs = [];
  const view = render(<SharedFiles {...props()} />);
  panelState.open = true;
  panelState.tabs = [fileTab("first")];
  view.rerender(<SharedFiles {...props()} />);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls.map((call) => call.method)).toEqual([
      "project_file_tabs_watch",
      "project_file_tabs_pull",
      "project_file_tabs_changed",
      "project_file_tabs_changed",
    ]);
  });
  expect(rpcCalls[1]).toMatchObject({
    method: "project_file_tabs_pull",
    input: {
      removed: ["first"],
      removedPaths: { first: "docs/first.md" },
    },
  });
});

it("cancels a pending removal when the file is reopened before the initial pull runs", async () => {
  panelState.open = false;
  panelState.tabs = [];
  const view = render(<SharedFiles {...props()} />);
  panelState.open = true;
  panelState.tabs = [fileTab("first")];
  view.rerender(<SharedFiles {...props()} />);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  panelState.tabs = [fileTab("first")];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls.some((call) => call.method === "project_file_tabs_pull"))
      .toBe(true);
  });
  expect(rpcCalls[1]).toEqual({
    method: "project_file_tabs_pull",
    input: { projectId: "project", threadId: "thread" },
  });
});

it("preserves a pending removal when another viewer ID opens the same path before pull runs", async () => {
  panelState.open = true;
  panelState.tabs = [fileTab("shared")];
  const view = render(<SharedFiles {...props()} />);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  panelState.tabs = [
    {
      key: "viewer",
      title: "shared.md",
      status: null,
      closable: true,
      detail: {
        kind: "plugin",
        pluginId: "viewer",
        tab: { kind: "action", actionId: "preview" },
        params: {
          path: "docs/shared.md",
          source: { kind: "workspace" },
        },
      },
    },
  ];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(rpcCalls.some((call) => call.method === "project_file_tabs_pull"))
      .toBe(true);
  });
  expect(rpcCalls[1]).toMatchObject({
    method: "project_file_tabs_pull",
    input: {
      removed: ["shared"],
      removedPaths: { shared: "docs/shared.md" },
    },
  });
});

it("does not leak earlier removals into a later pull after watch has completed", async () => {
  panelState.tabs = [fileTab("shared")];
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => expect(rpcCalls).toHaveLength(2));
  panelState.open = false;
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => expect(rpcCalls).toHaveLength(3));
  panelState.open = true;
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => expect(rpcCalls).toHaveLength(4));
  expect(rpcCalls[3]).toEqual({
    method: "project_file_tabs_pull",
    input: { projectId: "project", threadId: "thread" },
  });
});

it("does not emit pull or close events from an archived chat", async () => {
  threadState.archivedAt = 1;
  panelState.tabs = [fileTab("a")];
  const view = render(<SharedFiles {...props()} />);
  panelState.open = false;
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(rpcCalls).toEqual([]);
});

it("pulls again when a closed panel is reopened", async () => {
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(
      rpcCalls.filter((call) => call.method === "project_file_tabs_pull"),
    ).toHaveLength(1);
  });
  panelState.open = false;
  view.rerender(<SharedFiles {...props()} />);
  panelState.open = true;
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => {
    expect(
      rpcCalls.filter((call) => call.method === "project_file_tabs_pull"),
    ).toHaveLength(2);
  });
});

it("sends the version it knew when it saw the change", async () => {
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => expect(rpcCalls).toHaveLength(2));
  await new Promise((resolve) => setTimeout(resolve, 0));
  link.signal({ projectId: "other", version: 90 });
  link.signal({ projectId: "project", version: 9 });
  panelState.tabs = [fileTab("a")];
  view.rerender(<SharedFiles {...props()} />);
  // Heard after the change, so it must not count as known.
  link.signal({ projectId: "project", version: 12 });
  await waitFor(() => expect(rpcCalls).toHaveLength(3));
  expect(rpcCalls[2]?.input).toMatchObject({ added: ["a"], base: 9 });
});

it("asks for the version again after a reconnect", async () => {
  panelState.open = false;
  const watches = () =>
    rpcCalls.filter((call) => call.method === "project_file_tabs_watch");
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => expect(watches()).toHaveLength(1));
  link.state = "reconnecting";
  view.rerender(<SharedFiles {...props()} />);
  link.state = "connected";
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() => expect(watches()).toHaveLength(2));
});

it("excludes a local close while the initial watch is pending", async () => {
  panelState.tabs = [fileTab("shared")];
  const view = render(<SharedFiles {...props()} />);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() =>
    expect(rpcCalls[1]).toMatchObject({
      method: "project_file_tabs_pull",
      input: {
        removed: ["shared"],
        removedPaths: { shared: "docs/shared.md" },
      },
    }),
  );
});

it("sends the removed file path for a plugin viewer closed before initial watch", async () => {
  panelState.tabs = [
    {
      key: "viewer",
      title: "shared.md",
      status: null,
      closable: true,
      detail: {
        kind: "plugin",
        pluginId: "viewer",
        tab: { kind: "action", actionId: "preview" },
        params: {
          path: "docs/shared.md",
          source: { kind: "workspace" },
        },
      },
    },
  ];
  const view = render(<SharedFiles {...props()} />);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} />);
  await waitFor(() =>
    expect(rpcCalls[1]).toMatchObject({
      method: "project_file_tabs_pull",
      input: {
        removed: ["viewer"],
        removedPaths: { viewer: "docs/shared.md" },
      },
    }),
  );
});

it("does not treat the previous chat's panel snapshot as a local close", async () => {
  panelState.tabs = [fileTab("tsconfig.node.json")];
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => expect(rpcCalls).toHaveLength(2));
  rpcCalls.length = 0;
  const next = <SharedFiles {...props()} threadId="next" />;
  view.rerender(next);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} threadId="next" />);
  await waitFor(() => expect(rpcCalls[1]).toEqual({
    method: "project_file_tabs_pull",
    input: {projectId:"project", threadId:"next"},
  }));
  expect(rpcCalls).toHaveLength(2);
});

it("waits for the new panel even if watch and pull finish first", async () => {
  panelState.tabs = [fileTab("old")];
  const view = render(<SharedFiles {...props()} />);
  await waitFor(() => expect(rpcCalls).toHaveLength(2));
  rpcCalls.length = 0;
  view.rerender(<SharedFiles {...props()} threadId="next" />);
  await waitFor(() => expect(rpcCalls).toHaveLength(2));
  expect(rpcCalls[0]?.input).toMatchObject({ inheritedIds: ["old"] });
  panelState.tabs = [fileTab("new")];
  view.rerender(<SharedFiles {...props()} threadId="next" />);
  panelState.tabs = [];
  view.rerender(<SharedFiles {...props()} threadId="next" />);
  await waitFor(() => expect(rpcCalls[2]?.input).toMatchObject({
    removed: ["new"], added: [],
  }));
  expect(rpcCalls).toHaveLength(3);
});

it.each([true, false])(
  "checks the first panel change before pulling when inheritedSaved is %s",
  async (inheritedSaved) => {
    panelState.tabs = [fileTab("x")];
    const view = render(<SharedFiles {...props()} />);
    await waitFor(() => expect(rpcCalls).toHaveLength(2));
    rpcCalls.length = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const watch = vi
      .spyOn(rpc, "call")
      .mockImplementationOnce(async (method, input) => {
        rpcCalls.push({ method, input });
        await gate;
        return { synced: true, version: 5, inheritedSaved };
      });
    view.rerender(<SharedFiles {...props()} threadId="next" />);
    await waitFor(() =>
      expect(rpcCalls[0]?.input).toMatchObject({ inheritedIds: ["x"] }),
    );
    panelState.tabs = [];
    view.rerender(<SharedFiles {...props()} threadId="next" />);
    release();
    await waitFor(() =>
      expect(rpcCalls.at(-1)?.method).toBe("project_file_tabs_pull"),
    );
    watch.mockRestore();
    if (inheritedSaved) {
      expect(rpcCalls[1]).toMatchObject({
        method: "project_file_tabs_changed",
        input: { threadId: "next", removed: ["x"] },
      });
      expect(rpcCalls[2]?.input).toMatchObject({ removed: ["x"] });
    } else {
      expect(rpcCalls).toHaveLength(2);
      expect(rpcCalls[1]?.input).not.toHaveProperty("removed");
    }
  },
);

it("keeps C's newer open when B confirms an inherited close late", async () => {
  panelState.tabs = [fileTab("x")];
  const view = render(<SharedFiles {...props()} threadId="a" />);
  await waitFor(() => expect(rpcCalls).toHaveLength(2));

  const projectId = "project";
  const rows = ["a", "b", "c"].map((id) => ({
    id,
    projectId,
    environmentId: "env",
    archivedAt: null,
  }));
  const x = {
    id: "x",
    kind: "workspace-file-preview",
    projectId,
    environmentId: "env",
    path: "docs/x.md",
    source: { kind: "working-tree" },
  };
  const saved: Record<string, SharedFilesTabSnapshot> = {
    a: { revision: 1, tabs: [x] },
    b: { revision: 1, tabs: [x] },
    c: { revision: 1, tabs: [] },
  };
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let captured = false;
  const service = makeSharedFilesService(
    {
      listThreads: async () => rows,
      getThread: async (id) => rows.find((row) => row.id === id) ?? null,
      getTabs: async (id) => {
        const snapshot = saved[id]!;
        if (id === "b" && !captured) {
          captured = true;
          await gate;
        }
        return snapshot;
      },
      updateTabs: async ({ threadId, expectedRevision, tabs }) =>
        (saved[threadId] = { revision: expectedRevision + 1, tabs }),
    },
    { now: () => 10 },
  );
  let pulled = false;
  const calls = vi
    .spyOn(rpc, "call")
    .mockImplementation(async (method, input) => {
      if (method === "project_file_tabs_watch")
        return service.watch(input as SharedFilesSyncInput);
      if (method === "project_file_tabs_changed")
        return service.changed(input as SharedFilesChangedInput);
      const result = await service.pull(input as SharedFilesSyncInput);
      pulled = true;
      return result;
    });
  try {
    view.rerender(<SharedFiles {...props()} threadId="b" />);
    await waitFor(() => expect(captured).toBe(true));
    link.signal({ projectId, version: 10 });
    saved.b = { revision: 2, tabs: [] };
    panelState.tabs = [];
    view.rerender(<SharedFiles {...props()} threadId="b" />);
    saved.c = { revision: 2, tabs: [x] };
    const opened = await service.changed({
      projectId,
      threadId: "c",
      paneId: "other",
      base: 10,
      added: ["x"],
      removed: [],
      visible: [],
    });
    expect(opened.version).toBeGreaterThan(10);
    link.signal({ projectId, version: opened.version });
    release();
    await waitFor(() => expect(pulled).toBe(true));
    expect(saved.c.tabs).toEqual([x]);
    expect(saved.b.tabs).toEqual([]);
    expect(calls).toHaveBeenCalledWith(
      "project_file_tabs_changed",
      expect.objectContaining({ base: 10, removed: ["x"] }),
    );
    expect(calls).toHaveBeenCalledWith(
      "project_file_tabs_pull",
      expect.objectContaining({ removed: ["x"] }),
    );
  } finally {
    release();
    calls.mockRestore();
  }
});
