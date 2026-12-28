import { expect, it, vi } from "vitest";
import { createSharedFilesModule } from "./index";

it("listens for tab changes only once the feature is used, until disposed", async () => {
  const unsubscribe = vi.fn();
  let changed!: (event: { id?: string; changes: readonly string[] }) => void;
  const subscribe = vi.fn((args: { callback: typeof changed }) => {
    changed = args.callback;
    return unsubscribe;
  });
  const row = {
    id: "here",
    projectId: "project",
    environmentId: "env",
    archivedAt: null,
  };
  const publish = vi.fn();
  const get = vi.fn(async () => ({ revision: 1, tabs: [] }));
  const module = createSharedFilesModule(
    {
      threads: {
        get: async () => row,
        list: async () => [row],
        tabs: { get, update: async () => ({ revision: 2, tabs: [] }) },
      },
      subscribe,
    },
    publish,
  );
  expect(subscribe).not.toHaveBeenCalled();
  const input = { projectId: "project", threadId: "here" };
  await module.handlers.project_file_tabs_watch(input);
  await module.handlers.project_file_tabs_pull(input);
  expect(subscribe).toHaveBeenCalledTimes(1);
  get.mockClear();
  changed({ id: "here", changes: ["title-changed"] });
  changed({ id: "never-shared", changes: ["tabs-changed"] });
  expect(get).not.toHaveBeenCalled();
  changed({ id: "here", changes: ["tabs-changed"] });
  expect(get).toHaveBeenCalledTimes(1);
  module.dispose();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

it("shares only bound storage previews in the source environment and preserves the original tabs", async () => {
  const rows = ["a", "b", "c"].map((id) => ({
    id,
    projectId: "p",
    environmentId: id === "c" ? "other" : "env",
    archivedAt: null,
  }));
  const storage = {
    kind: "thread-storage-file-preview",
    threadId: "a",
    environmentId: "env",
    lineRange: null,
    isPinned: false,
  };
  const paths = [
    "gallery/index.html",
    "../escape",
    "a\\..\\escape",
    "/absolute",
    "Attachments/private",
    "x:y",
  ];
  const pdf = {
    kind: "plugin-panel",
    id: "pdf",
    pluginId: "pdf-preview",
    actionId: "file-opener:pdf",
    title: "doc.pdf",
    fileOpenerOwner: { ...storage, tab: { path: "doc.pdf", lineRange: null } },
    paramsJson: JSON.stringify({
      path: "doc.pdf",
      source: { kind: "thread-storage", threadId: "a", environmentId: "env" },
    }),
  };
  const original = [
    ...paths.map((path) => ({ ...storage, path, id: path })),
    pdf,
    { ...storage, threadId: "foreign", id: "wrong", path: "other" },
  ];
  const tabs: Record<string, any[]> = { a: original, b: [], c: [] };
  const revisions: Record<string, number> = { a: 1, b: 1, c: 1 };
  let hostId = "wrong";
  const module = createSharedFilesModule(
    {
      environments: { get: async () => ({ hostId: "host" }) },
      threads: {
        get: async ({ threadId }) => rows.find((r) => r.id === threadId)!,
        list: async () => rows,
        storageLocation: async () => ({
          hostId,
          storageRootPath: "/bb/storage/a",
        }),
        tabs: {
          get: async ({ threadId }) => ({
            tabs: tabs[threadId]!,
            revision: revisions[threadId]!,
          }),
          update: async ({ threadId, tabs: next }) => ({
            tabs: (tabs[threadId] = next),
            revision: ++revisions[threadId]!,
          }),
        },
      },
    },
    vi.fn(),
  );
  const pull = (threadId: string) =>
    module.service.pull({ threadId, projectId: "p" });
  await pull("b");
  expect(tabs.b).toEqual([]);
  hostId = "host";
  await pull("c");
  expect(tabs.c).toEqual([]);
  await pull("b");
  await pull("b");
  expect(tabs.b).toHaveLength(2);
  expect(tabs.b![0]).toMatchObject({
    kind: "host-file-preview",
    path: "/bb/storage/a/gallery/index.html",
    hostId: "host",
    environmentId: "env",
    threadId: "a",
  });
  expect(JSON.parse(tabs.b![1].paramsJson)).toMatchObject({
    path: "/bb/storage/a/doc.pdf",
    source: { kind: "host", experimental_hostId: "host" },
  });
  await pull("a");
  expect(tabs.a).toBe(original);
  const [closed] = tabs.b!.splice(0, 1);
  revisions.b!++;
  await module.service.changed({
    threadId: "b",
    projectId: "p",
    base: Date.now() + 1000,
    paneId: "b",
    added: [],
    removed: [closed.id],
    visible: [],
  });
  expect(tabs.a).toEqual(original.slice(1));
});
