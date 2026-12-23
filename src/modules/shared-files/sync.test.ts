import { expect, it, vi } from "vitest";
import {
  collectFiles,
  fileKey,
  mergeFiles,
  pull,
  changed,
  type Tab,
} from "./sync";
const file = (id: string, environmentId: string): Tab => ({
  kind: "workspace-file-preview",
  id,
  environmentId,
  projectId: "p",
  path: "docs/test.md",
  source: { kind: "working-tree" },
  lineRange: null,
  statusLabel: null,
});
const a = file("a", "one"),
  b = file("b", "two");
const info: Tab = { kind: "thread-info", id: "info" };
const plugin: Tab = {
  kind: "plugin-panel",
  id: "viewer",
  pluginId: "viewer",
  actionId: "preview",
  title: "test.md",
  paramsJson: null,
  fileOpenerOwner: {
    kind: "workspace-file-preview",
    threadId: "other",
    environmentId: "one",
    projectId: "p",
    tab: {
      path: "docs/test.md",
      source: { kind: "working-tree" },
      lineRange: null,
      statusLabel: null,
    },
  },
};
it("recognizes viewer owners, preserves destinations and skips foreign projects", () => {
  expect(fileKey(a, "p")).toEqual(fileKey(plugin, "p"));
  expect(mergeFiles([info, a], [plugin, b, info], "p")).toEqual([info, a, b]);
  expect(mergeFiles([], [a, b, plugin], "different")).toEqual([]);
});
function setup() {
  const rows: Record<string, Tab[]> = {
    here: [info],
    other: [info, plugin, b],
    foreign: [a],
    archived: [a],
  };
  const update = vi.fn(
    async ({ threadId, tabs }: { threadId: string; tabs: Tab[] }) => {
      rows[threadId] = tabs;
      return { revision: 2, tabs };
    },
  );
  const sdk = {
    list: async () =>
      Object.keys(rows).map((id) => ({
        id,
        projectId: id === "foreign" ? "x" : "p",
        archivedAt: id === "archived" ? 1 : null,
      })),
    tabs: {
      get: async ({ threadId }: { threadId: string }) => ({
        revision: 1,
        tabs: rows[threadId],
      }),
      update,
    },
  };
  return {
    rows,
    update,
    threads: sdk as unknown as Parameters<typeof pull>[0],
    known: new Map<string, Tab>(),
  };
}
it("pulls only into current thread and closes only a confirmed removal everywhere", async () => {
  const { threads, known, rows, update } = setup();
  await pull(
    threads,
    "p",
    "here",
    () => true,
    known,
    () => collectFiles(threads, "p", "here"),
  );
  expect(update).toHaveBeenCalledTimes(1);
  expect(rows.here).toEqual([info, plugin, b]);
  rows.here = [info, b];
  await changed(threads, "p", "here", known, [], ["viewer"]);
  expect(rows.other).toEqual([info, b]);
  expect(rows.foreign).toEqual([a]);
  expect(rows.archived).toEqual([a]);
});
it("does not delete when switching viewers and retries revision conflicts", async () => {
  const { threads, known, rows, update } = setup();
  update.mockRejectedValueOnce({ status: 409 });
  await pull(
    threads,
    "p",
    "here",
    () => true,
    known,
    () => collectFiles(threads, "p", "here"),
  );
  expect(update).toHaveBeenCalledTimes(2);
  rows.here = [a, info, b];
  await changed(threads, "p", "here", known, ["a"], ["viewer"]);
  expect(rows.other).toEqual([info, plugin, b]);
});
it("keeps implicit host targets bound to the original environment and thread", () => {
  const tab: Tab = {
    kind: "host-file-preview",
    id: "h",
    environmentId: "e1",
    threadId: "t",
    hostId: null,
    path: "/docs/a.md",
    lineRange: null,
  };
  expect(fileKey(tab, "p")).not.toBeNull();
  expect(fileKey({ ...tab, environmentId: "e2" }, "p")).not.toEqual(
    fileKey(tab, "p"),
  );
  expect(fileKey({ ...tab, threadId: null }, "p")).toBeNull();
});

it("fetches unique remote files once without listing chats on the client", async () => {
  const { threads, known, rows, update } = setup();
  const readFiles = vi.fn(async () => [plugin, b]);
  const list = vi.spyOn(threads, "list");
  const get = vi.spyOn(threads.tabs, "get");
  await pull(threads, "p", "here", () => true, known, readFiles);
  expect(readFiles).toHaveBeenCalledTimes(1);
  expect(list).not.toHaveBeenCalled();
  expect(get.mock.calls.every(([arg]) => arg.threadId === "here")).toBe(true);
  expect(rows.here).toEqual([info, plugin, b]);
  get.mockClear();
  await pull(threads, "p", "here", () => true, known, readFiles);
  expect(update).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledTimes(1);
});

it("does not update a dismissed pane or reopen a tab closed during collection", async () => {
  const { threads, known, rows, update } = setup();
  await pull(
    threads,
    "p",
    "here",
    () => false,
    known,
    async () => [plugin],
  );
  expect(update).not.toHaveBeenCalled();
  rows.here = [info, a];
  await pull(
    threads,
    "p",
    "here",
    () => true,
    known,
    async () => {
      rows.here = [info];
      return [plugin, b];
    },
  );
  expect(rows.here).toEqual([info, b]);
});

it("keeps the viewer payload, skips archived chats and deduplicates on the server", async () => {
  const { threads, rows, update } = setup();
  rows.copy = [a, b, info];
  rows.archived = [file("hidden", "hidden")];
  rows.foreign = [file("foreign", "foreign")];
  const { sharedFilesHandlers, sharedFilesRpc } = await import("./read");
  const result = await sharedFilesHandlers(threads).project_file_tabs({
    projectId: "p",
    threadId: "here",
  });
  expect(sharedFilesRpc.project_file_tabs.output.parse(result)).toEqual([
    plugin,
    b,
  ]);
  expect(update).not.toHaveBeenCalled();
});
