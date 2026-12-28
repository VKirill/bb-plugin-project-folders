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

it.each([
  "copy close",
  "original close",
  "cold close",
  "lookup outage",
  "cold outage",
  "cold outage after close",
])(
  "shares bound storage previews across chats – %s",
  async (scenario) => {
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
      fileOpenerOwner: {
        ...storage,
        tab: { path: "doc.pdf", lineRange: null },
      },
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
    let unavailable = false;
    const start = () =>
      createSharedFilesModule(
        {
          environments: { get: async () => ({ hostId: "host" }) },
          threads: {
            get: async ({ threadId }) => rows.find((r) => r.id === threadId)!,
            list: async () => rows,
            storageLocation: async () => {
              if (unavailable) throw new Error("storage unavailable");
              return { hostId, storageRootPath: "/bb/storage/a" };
            },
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
    const module = start();
    const pull = (threadId: string) =>
      module.service.pull({ threadId, projectId: "p" });
    if (scenario.startsWith("cold outage")) {
      // Pre-existing host tabs from another session. No lookup has succeeded.
      const hostTab = (path: string) => ({
        kind: "host-file-preview",
        id: path,
        path,
        environmentId: "env",
        hostId: "host",
        threadId: "a",
      });
      const unrelated = hostTab("/bb/storage/a/reports/doc.pdf");
      const outside = hostTab("/work/doc.pdf");
      const root = scenario === "cold outage" ? "/bb/storage/a/" : "C:\\bb\\thread-storage\\a\\";
      tabs.b = [hostTab(root + "doc.pdf"), unrelated, outside];
      const closed = scenario === "cold outage after close";
      tabs.a = closed ? [] : [pdf];
      unavailable = true;
      await module.service.pull({
        threadId: "a",
        projectId: "p",
        ...(closed ? { removed: ["pdf"], removedPaths: { pdf: "doc.pdf" } } : {}),
      });
      expect(tabs.a).toEqual(closed ? [unrelated, outside] : [pdf, unrelated, outside]);
      expect(tabs.b).toHaveLength(3);
      return;
    }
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
    if (scenario === "cold close") {
      tabs.a = original.filter((tab) => tab !== pdf);
      revisions.a!++;
      await start().service.pull({
        projectId: "p",
        threadId: "a",
        removed: ["pdf"],
        removedPaths: { pdf: "doc.pdf" },
      });
      expect(tabs.a).toEqual(original.filter((tab) => tab !== pdf));
      expect(tabs.b).toHaveLength(2);
      return;
    }
    if (scenario === "lookup outage") {
      const unrelated = { ...tabs.b![0], path: "/bb/storage/a/reports/doc.pdf", id: "other" };
      tabs.b!.push(unrelated);
      revisions.b!++;
      hostId = "wrong";
      await pull("a");
      expect(tabs.a).toEqual([...original, unrelated]);
      hostId = "host";
      await pull("a");
      expect(tabs.a).toEqual([...original, unrelated]);
      return;
    }
    const threadId = scenario === "original close" ? "a" : "b";
    const closed = tabs[threadId]![0];
    tabs[threadId] = tabs[threadId]!.slice(1);
    revisions[threadId]!++;
    await module.service.changed({
      threadId,
      projectId: "p",
      base: Date.now() + 1000,
      paneId: threadId,
      added: [],
      removed: [closed.id],
      visible: [],
    });
    expect(tabs.a).toEqual(original.slice(1));
    expect(tabs.b).toHaveLength(1);
  },
);
