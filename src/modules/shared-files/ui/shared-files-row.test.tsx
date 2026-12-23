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
    detail: { kind: "file"; path: string };
  }[],
}));
const threadState = vi.hoisted(() => ({ archivedAt: null as number | null }));
const rpcCalls = vi.hoisted(() => [] as { method: string; input: unknown }[]);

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
  useRpc: () => ({
    call: async (method: string, input: unknown) => {
      rpcCalls.push({ method, input });
      return { synced: true };
    },
  }),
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
      "project_file_tabs_pull",
      "project_file_tabs_changed",
    ]);
  });
  expect(rpcCalls[1]?.input).toMatchObject({
    added: ["first"],
    removed: [],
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
