import { expect, it, vi } from "vitest";
import type { SharedFileTab } from "../../models/file-tabs";
import {
  makeSharedFilesService,
  type SharedFilesRepository,
  type SharedFilesThreadRow,
} from "./shared-files";

const file = (id: string, environmentId = "env-one"): SharedFileTab => ({
  kind: "workspace-file-preview",
  id,
  environmentId,
  projectId: "project",
  path: `docs/${id}.md`,
  source: { kind: "working-tree" },
  lineRange: null,
  statusLabel: null,
});

const sameFileViewer = (id: string, pathFile: string): SharedFileTab => ({
  kind: "plugin-panel",
  id,
  pluginId: "viewer",
  actionId: "preview",
  title: `${pathFile}.md`,
  paramsJson: JSON.stringify({
    path: `docs/${pathFile}.md`,
    source: {
      kind: "workspace",
      environmentId: "env-one",
      projectId: "project",
    },
  }),
  fileOpenerOwner: {
    kind: "workspace-file-preview",
    threadId: "origin",
    environmentId: "env-one",
    projectId: "project",
    tab: {
      path: `docs/${pathFile}.md`,
      source: { kind: "working-tree" },
      lineRange: null,
      statusLabel: null,
    },
  },
});

const info: SharedFileTab = { kind: "thread-info", id: "info" };

function setup(input: {
  rows: SharedFilesThreadRow[];
  tabs: Record<string, SharedFileTab[]>;
  announce?: (projectId: string, version: number) => void;
}) {
  const tabs = structuredClone(input.tabs);
  const revisions = new Map<string, number>();
  const update = vi.fn(
    async ({
      threadId,
      tabs: next,
    }: {
      threadId: string;
      expectedRevision: number;
      tabs: SharedFileTab[];
    }) => {
      revisions.set(threadId, (revisions.get(threadId) ?? 1) + 1);
      tabs[threadId] = next;
      return { revision: revisions.get(threadId)!, tabs: next };
    },
  );
  const repository: SharedFilesRepository = {
    listThreads: async () => input.rows,
    getThread: async (threadId) =>
      input.rows.find((row) => row.id === threadId) ?? null,
    getTabs: async (threadId) => ({
      revision: revisions.get(threadId) ?? 1,
      tabs: tabs[threadId] ?? [],
    }),
    updateTabs: update,
  };
  return {
    repository,
    service: makeSharedFilesService(repository, {
      sleep: async () => {},
      ...(input.announce ? { announce: input.announce } : {}),
    }),
    tabs,
    update,
    /** A client saves its tabs: BB raises the revision by one. */
    save(threadId: string, next: SharedFileTab[]) {
      revisions.set(threadId, (revisions.get(threadId) ?? 1) + 1);
      tabs[threadId] = next;
    },
  };
}

const row = (
  id: string,
  overrides: Partial<SharedFilesThreadRow> = {},
): SharedFilesThreadRow => ({
  id,
  projectId: "project",
  environmentId: "env-one",
  archivedAt: null,
  ...overrides,
});

it("copies only tabs bb can reopen with their original source", async () => {
  const hostGood: SharedFileTab = {
    kind: "host-file-preview",
    id: "host-good",
    environmentId: "env-one",
    hostId: null,
    threadId: "other",
    path: "/tmp/a.txt",
    lineRange: null,
  };
  const hostBad: SharedFileTab = {
    ...hostGood,
    id: "host-bad",
    environmentId: null,
    hostId: "host",
    threadId: null,
  };
  const storageGood: SharedFileTab = {
    kind: "thread-storage-file-preview",
    id: "storage-good",
    environmentId: null,
    threadId: "other",
    isPinned: false,
    path: "notes.txt",
    lineRange: null,
  };
  const storageBad: SharedFileTab = { ...storageGood, id: "storage-bad", threadId: null };
  const attachment: SharedFileTab = {
    kind: "attachment-file-preview",
    id: "attachment",
    projectId: "project",
    name: "spec.pdf",
    path: "attachments/spec.pdf",
  };
  const { service, tabs } = setup({
    rows: [
      row("here"),
      row("other"),
      row("other-env", { environmentId: "env-two" }),
      row("foreign", { projectId: "foreign-project" }),
      row("archived", { archivedAt: 1 }),
    ],
    tabs: {
      here: [info],
      other: [file("shared"), hostGood, hostBad, storageGood, storageBad, attachment],
      "other-env": [file("wrong-env", "env-two")],
      foreign: [file("foreign")],
      archived: [file("archived-file")],
    },
  });
  await service.pull({ projectId: "project", threadId: "here" });
  expect(tabs.here?.map((tab) => tab.id)).toEqual([
    "info",
    "shared",
    "host-good",
  ]);
});

it("does not read or write tabs when the current chat is archived", async () => {
  const { service, repository, update } = setup({
    rows: [row("here", { archivedAt: 1 }), row("other")],
    tabs: { here: [info], other: [file("shared")] },
  });
  const get = vi.spyOn(repository, "getTabs");
  await service.pull({ projectId: "project", threadId: "here" });
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: [],
    removed: ["shared"],
    visible: [],
    base: 0,
    paneId: "pane",
  });
  expect(get).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("copies a newly opened file only to visible active panes", async () => {
  const { service, tabs } = setup({
    rows: [
      row("here"),
      row("visible"),
      row("not-visible"),
      row("archived", { archivedAt: 1 }),
    ],
    tabs: {
      here: [file("new")],
      visible: [info],
      "not-visible": [info],
      archived: [info],
    },
  });
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: ["new"],
    removed: [],
    visible: ["visible", "archived"],
    base: 0,
    paneId: "pane",
  });
  expect(tabs.visible?.map((tab) => tab.id)).toEqual(["info", "new"]);
  expect(tabs["not-visible"]?.map((tab) => tab.id)).toEqual(["info"]);
  expect(tabs.archived?.map((tab) => tab.id)).toEqual(["info"]);
});

it("closes a shared file project-wide even when its pane is no longer visible", async () => {
  const { service, tabs, save } = setup({
    rows: [row("here"), row("other"), row("third")],
    tabs: {
      here: [info, file("shared")],
      other: [info, file("shared")],
      third: [info, file("shared")],
    },
  });
  await service.pull({ projectId: "project", threadId: "here" });
  save("here", [info]);
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: [],
    removed: ["shared"],
    visible: [],
    base: 0,
    paneId: "pane",
  });
  expect(tabs.other?.map((tab) => tab.id)).toEqual(["info"]);
  expect(tabs.third?.map((tab) => tab.id)).toEqual(["info"]);
});

it("closes the matching native file when a viewer representation is closed", async () => {
  const viewer = sameFileViewer("viewer", "shared");
  const native = file("native", "env-one");
  native.path = "docs/shared.md";
  const { service, tabs, save } = setup({
    rows: [row("here"), row("other")],
    tabs: {
      here: [info, viewer],
      other: [info, native],
    },
  });
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: ["viewer"],
    removed: [],
    visible: ["other"],
    base: 0,
    paneId: "pane",
  });
  expect(tabs.other?.map((tab) => tab.id)).toEqual(["info", "native"]);
  save("here", [info]);
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: [],
    removed: ["viewer"],
    visible: [],
    base: 0,
    paneId: "pane",
  });
  expect(tabs.other?.map((tab) => tab.id)).toEqual(["info"]);
});

it("serializes pulls and closes so a stale pull cannot resurrect a closed tab", async () => {
  const rows = [row("source"), row("target")];
  const state: Record<string, SharedFileTab[]> = {
    source: [file("shared")],
    target: [info],
  };
  let releaseSourceRead!: () => void;
  const sourceReadGate = new Promise<void>((resolve) => {
    releaseSourceRead = resolve;
  });
  const revisions = new Map<string, number>();
  const repository: SharedFilesRepository = {
    listThreads: async () => rows,
    getThread: async (threadId) => rows.find((row) => row.id === threadId) ?? null,
    getTabs: async (threadId) => {
      if (threadId === "source") await sourceReadGate;
      return {
        revision: revisions.get(threadId) ?? 1,
        tabs: state[threadId] ?? [],
      };
    },
    updateTabs: async ({ threadId, tabs: next }) => {
      revisions.set(threadId, (revisions.get(threadId) ?? 1) + 1);
      state[threadId] = next;
      return { revision: revisions.get(threadId)!, tabs: next };
    },
  };
  const service = makeSharedFilesService(repository, { sleep: async () => {} });
  const pulling = service.pull({ projectId: "project", threadId: "target" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  state.source = [info];
  const closing = service.changed({
    projectId: "project",
    threadId: "source",
    added: [],
    removed: ["shared"],
    visible: [],
    base: 0,
    paneId: "pane",
  });
  releaseSourceRead();
  await Promise.all([pulling, closing]);
  expect(state.target?.map((tab) => tab.id)).toEqual(["info"]);
});

it("rechecks an archived destination immediately before writing", async () => {
  const rows = [row("here"), row("target")];
  const state: Record<string, SharedFileTab[]> = {
    here: [file("new")],
    target: [info],
  };
  let targetChecks = 0;
  const update = vi.fn(
    async ({ threadId, tabs: next }: { threadId: string; expectedRevision: number; tabs: SharedFileTab[] }) => {
      state[threadId] = next;
      return { revision: 2, tabs: next };
    },
  );
  const repository: SharedFilesRepository = {
    listThreads: async () => rows,
    getThread: async (threadId) => {
      const found = rows.find((item) => item.id === threadId) ?? null;
      if (!found) return null;
      if (threadId !== "target") return found;
      targetChecks += 1;
      return { ...found, archivedAt: targetChecks === 1 ? null : 1 };
    },
    getTabs: async (threadId) => ({ revision: 1, tabs: state[threadId] ?? [] }),
    updateTabs: update,
  };
  const service = makeSharedFilesService(repository, { sleep: async () => {} });
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: ["new"],
    removed: [],
    visible: ["target"],
    base: 0,
    paneId: "pane",
  });
  expect(update).not.toHaveBeenCalled();
  expect(state.target?.map((tab) => tab.id)).toEqual(["info"]);
});

it("retries bb revision conflicts reported by thread_tabs_conflict", async () => {
  const rows = [row("here"), row("target")];
  const state: Record<string, SharedFileTab[]> = {
    here: [file("new")],
    target: [info],
  };
  let failed = false;
  const update = vi.fn(
    async ({ threadId, tabs: next }: { threadId: string; expectedRevision: number; tabs: SharedFileTab[] }) => {
      if (!failed) {
        failed = true;
        throw Object.assign(new Error("conflict"), {
          code: "thread_tabs_conflict",
        });
      }
      state[threadId] = next;
      return { revision: 2, tabs: next };
    },
  );
  const repository: SharedFilesRepository = {
    listThreads: async () => rows,
    getThread: async (threadId) => rows.find((row) => row.id === threadId) ?? null,
    getTabs: async (threadId) => ({ revision: 1, tabs: state[threadId] ?? [] }),
    updateTabs: update,
  };
  const service = makeSharedFilesService(repository, { sleep: async () => {} });
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: ["new"],
    removed: [],
    visible: ["target"],
    base: 0,
    paneId: "pane",
  });
  expect(update).toHaveBeenCalledTimes(2);
  expect(state.target?.map((tab) => tab.id)).toEqual(["info", "new"]);
});

const report = (
  threadId: string,
  change: {
    added?: string[];
    removed?: string[];
    visible?: string[];
    base?: number;
  },
) => ({
  projectId: "project",
  threadId,
  added: [],
  removed: [],
  visible: [],
  base: 0,
  paneId: `pane-${threadId}`,
  ...change,
});
const at = (threadId: string) => ({ projectId: "project", threadId });
const ids = (tabs: SharedFileTab[] | undefined) => tabs?.map((tab) => tab.id);
const head = { ...file("shared"), source: { kind: "head" } };

/** Runs `action` once, right before the matching read of a chat's tabs. */
function beforeRead(
  repository: SharedFilesRepository,
  threadId: string,
  count: number,
  action: () => void,
) {
  const read = repository.getTabs;
  let reads = 0;
  repository.getTabs = async (id) => {
    if (id === threadId && ++reads === count) action();
    return read(id);
  };
}

it("keeps a file closed in the receiving chat while a pull is running", async () => {
  const { service, tabs, save, repository, update } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  // A's first read starts the pull; B is read next, then A again to merge.
  beforeRead(repository, "a", 2, () => save("a", [info]));
  await service.pull(at("a"));
  expect(ids(tabs.a)).toEqual(["info"]);
  expect(update).not.toHaveBeenCalled();
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info"]);
  expect(ids(tabs.b)).toEqual(["info"]);
});

it("keeps a file closed in the receiving chat when the pull retries its write", async () => {
  const { service, tabs, save, repository, update } = setup({
    rows: [row("a"), row("b")],
    tabs: {
      a: [info, file("shared")],
      b: [info, file("shared"), file("other")],
    },
  });
  const { version: base } = await service.watch(at("a"));
  const write = update.getMockImplementation()!;
  update.mockImplementationOnce(async () => {
    save("a", [info]);
    throw Object.assign(new Error("conflict"), { code: "thread_tabs_conflict" });
  });
  update.mockImplementation(write);
  await service.pull(at("a"));
  expect(repository.updateTabs).toHaveBeenCalledTimes(2);
  expect(ids(tabs.a)).toEqual(["info", "other"]);
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info", "other"]);
  expect(ids(tabs.b)).toEqual(["info", "other"]);
});

it("lets a close stand when a pull that began after it copied the file back", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  // The close is saved, but its report waits behind the pull in A's pane.
  save("a", [info]);
  await service.pull(at("a"));
  expect(ids(tabs.a)).toEqual(["info", "shared"]);
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info"]);
  expect(ids(tabs.b)).toEqual(["info"]);
  await service.changed(report("a", { added: ["shared"], base }));
  expect(ids(tabs.b)).toEqual(["info"]);
});

it("rejects an add made before a close, however late it is saved and sent", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b"), row("c")],
    tabs: { a: [info, file("shared")], b: [info], c: [info] },
  });
  const a = await service.watch(at("a"));
  const b = await service.watch(at("b"));
  // B opens the file now, knowing version b; its save and report hang.
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"], base: a.version }));
  save("b", [info, file("shared")]);
  await service.changed(
    report("b", { added: ["shared"], visible: ["a", "c"], base: b.version }),
  );
  expect(ids(tabs.a)).toEqual(["info"]);
  expect(ids(tabs.b)).toEqual(["info"]);
  expect(ids(tabs.c)).toEqual(["info"]);
});

it("does not pull a closed file back from a chat that still saves it", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("stale"), row("c")],
    tabs: { a: [info, file("shared")], stale: [info], c: [info] },
  });
  await service.watch(at("a"));
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"] }));
  save("stale", [info, file("shared")]);
  await service.pull(at("c"));
  expect(ids(tabs.c)).toEqual(["info"]);
});

it("lets a chat that knows about the close reopen the file", async () => {
  const announce = vi.fn();
  const { service, tabs, save } = setup({
    announce,
    rows: [row("a"), row("b"), row("c")],
    tabs: {
      a: [info, file("shared")],
      b: [info, file("shared")],
      c: [info],
    },
  });
  await service.watch(at("a"));
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"] }));
  expect(ids(tabs.b)).toEqual(["info"]);
  const base = announce.mock.lastCall![1] as number;
  save("b", [info, file("shared")]);
  await service.changed(
    report("b", { added: ["shared"], visible: ["c"], base }),
  );
  expect(ids(tabs.b)).toEqual(["info", "shared"]);
  expect(ids(tabs.c)).toEqual(["info", "shared"]);
  await service.pull(at("a"));
  expect(ids(tabs.a)).toEqual(["info", "shared"]);
});

it("lets one pane close and reopen a file before it hears back", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"], base }));
  save("a", [info, file("shared")]);
  await service.changed(
    report("a", { added: ["shared"], visible: ["b"], base }),
  );
  expect(ids(tabs.a)).toEqual(["info", "shared"]);
  expect(ids(tabs.b)).toEqual(["info", "shared"]);
});

it("does not take the echo of its own close for a user's close", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  await service.watch(at("a"));
  await service.watch(at("b"));
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"] }));
  save("a", [info, file("shared")]);
  const { version: base } = await service.changed(
    report("a", { added: ["shared"] }),
  );
  await service.changed(report("b", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info", "shared"]);
});

it("closes the revision a tab held right before the close", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b"), row("c")],
    tabs: {
      a: [info, file("shared")],
      b: [info, file("shared")],
      c: [info, head],
    },
  });
  await service.watch(at("a"));
  save("a", [info, head]);
  await service.refresh("a");
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"] }));
  expect(tabs.b).toEqual([info, file("shared")]);
  expect(tabs.c).toEqual([info]);
});

it("keeps a close local when the revision before it was never seen", async () => {
  const { service, tabs, save, repository } = setup({
    rows: [row("a"), row("b"), row("c")],
    tabs: {
      a: [info, file("shared")],
      b: [info, file("shared")],
      c: [info, head],
    },
  });
  await service.watch(at("a"));
  // The refresh for the switch to HEAD reads only after the close is saved.
  save("a", [info, head]);
  beforeRead(repository, "a", 1, () => save("a", [info]));
  const refreshing = service.refresh("a");
  await service.changed(report("a", { removed: ["shared"] }));
  await refreshing;
  expect(tabs.a).toEqual([info]);
  expect(tabs.b).toEqual([info, file("shared")]);
  expect(tabs.c).toEqual([info, head]);
});

it("ignores a refresh that answers with an older tab list", async () => {
  const { service, tabs, save, repository } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  await service.watch(at("a"));
  save("a", [info, head]);
  await service.refresh("a");
  const read = repository.getTabs;
  repository.getTabs = async () => ({
    revision: 1,
    tabs: [info, file("shared")],
  });
  await service.refresh("a");
  repository.getTabs = read;
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"] }));
  expect(tabs.b).toEqual([info, file("shared")]);
});

it("keeps other chats' tabs when a chat switches viewers", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  await service.watch(at("a"));
  save("a", [info, sameFileViewer("viewer", "shared")]);
  await service.changed(
    report("a", { added: ["viewer"], removed: ["shared"], visible: ["b"] }),
  );
  expect(ids(tabs.b)).toEqual(["info", "shared"]);
});

it("leaves attachments alone when they are opened or closed", async () => {
  const attachment: SharedFileTab = {
    kind: "attachment-file-preview",
    id: "attachment",
    projectId: "project",
    name: "spec.pdf",
    path: "attachments/spec.pdf",
  };
  const { service, tabs, save, update } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info], b: [info] },
  });
  await service.watch(at("a"));
  save("a", [info, attachment]);
  await service.changed(
    report("a", { added: ["attachment"], visible: ["b"] }),
  );
  expect(ids(tabs.b)).toEqual(["info"]);
  save("b", [info, attachment]);
  save("a", [info]);
  await service.changed(report("a", { removed: ["attachment"] }));
  expect(ids(tabs.b)).toEqual(["info", "attachment"]);
  expect(update).not.toHaveBeenCalled();
});

it("forgets a chat that was archived, even when another chat notices", async () => {
  const rows = [row("a"), row("b")];
  const { service, tabs, save } = setup({
    rows,
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  await service.watch(at("a"));
  rows[0] = row("a", { archivedAt: 1 });
  await service.pull(at("b"));
  rows[0] = row("a");
  // Nothing is followed until the chat asks again, so this close stays local.
  save("a", [info]);
  await service.changed(report("a", { removed: ["shared"] }));
  expect(tabs.b).toEqual([info, file("shared")]);
});

it("keeps a close saved before the first watch local and pulls other files", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared"), file("other")] },
  });
  save("a", [info]);
  await service.watch(at("a"));
  await service.pull({
    ...at("a"),
    removed: ["shared"],
    removedPaths: { shared: "docs/shared.md" },
  });
  await service.changed(report("a", { removed: ["shared"] }));
  expect(ids(tabs.a)).toEqual(["info", "other"]);
  expect(ids(tabs.b)).toEqual(["info", "shared", "other"]);
});

it("excludes equivalent file views during initial pull when the removed path is known", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: {
      a: [info, file("shared")],
      b: [info, sameFileViewer("viewer", "shared"), file("other")],
    },
  });
  save("a", [info]);
  await service.watch(at("a"));
  await service.pull({
    ...at("a"),
    removed: ["shared"],
    removedPaths: { shared: "docs/shared.md" },
  });
  await service.changed(report("a", { removed: ["shared"] }));
  expect(ids(tabs.a)).toEqual(["info", "other"]);
  expect(ids(tabs.b)).toEqual(["info", "viewer", "other"]);
});

it("does not restore a closed HEAD revision when a working-copy viewer opens before the first watch", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: {
      a: [info, head],
      b: [info, head, file("other")],
    },
  });
  save("a", [info]);
  save("a", [info, sameFileViewer("viewer", "shared")]);
  await service.watch(at("a"));
  await service.pull({
    ...at("a"),
    removed: ["shared"],
    removedPaths: { shared: "docs/shared.md" },
  });
  await service.changed(report("a", { removed: ["shared"] }));
  await service.changed(report("a", { added: ["viewer"], visible: ["b"] }));
  expect(ids(tabs.a)).toEqual(["info", "viewer", "other"]);
  expect(tabs.b).toEqual([
    info,
    head,
    file("other"),
    sameFileViewer("viewer", "shared"),
  ]);
});

it("does not reuse a viewer switch as proof of a delayed HEAD close", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  await service.watch(at("a"));
  save("a", [info, sameFileViewer("viewer", "shared")]);
  await service.changed(report("a", { added: ["viewer"], removed: ["shared"] }));
  save("a", [info, file("shared")]);
  await service.changed(report("a", { added: ["shared"], removed: ["viewer"] }));
  save("a", [info, { ...file("shared"), source: { kind: "head" } }]);
  await service.changed(report("a", { removed: ["shared"] }));
  save("a", [info]);
  expect(tabs.b).toEqual([info, file("shared")]);
});

it("does not restore a closed file via an equivalent viewer when initial pull cannot identify it", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: {
      a: [info, file("shared")],
      b: [info, sameFileViewer("viewer", "shared"), file("other")],
    },
  });
  save("a", [info]);
  await service.watch(at("a"));
  const pulled = await service.pull({ ...at("a"), removed: ["shared"] });
  await service.changed(report("a", { removed: ["shared"] }));
  expect(pulled.synced).toBe(false);
  expect(ids(tabs.a)).toEqual(["info"]);
  expect(ids(tabs.b)).toEqual(["info", "viewer", "other"]);
});

it("preserves a pending close across an unrelated save after a pull copies the file back", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  await service.pull(at("a"));
  expect(ids(tabs.a)).toEqual(["info", "shared"]);
  save("a", [...tabs.a!, file("other")]);
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info", "other"]);
  expect(ids(tabs.b)).toEqual(["info"]);
});

it("preserves a pending close when refresh sees the copied revision before updateTabs returns", async () => {
  const { service, tabs, save, update } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  const write = update.getMockImplementation()!;
  update.mockImplementationOnce(async (args) => {
    const updated = await write(args);
    await service.refresh("a");
    return updated;
  });
  await service.pull(at("a"));
  expect(ids(tabs.a)).toEqual(["info", "shared"]);
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info"]);
  expect(ids(tabs.b)).toEqual(["info"]);
});

it("preserves a pending close when refresh observes an unrelated save before updateTabs returns", async () => {
  const { service, tabs, save, update } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  const write = update.getMockImplementation()!;
  update.mockImplementationOnce(async (args) => {
    const updated = await write(args);
    save("a", [...tabs.a!, file("other")]);
    await service.refresh("a");
    return updated;
  });
  await service.pull(at("a"));
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(ids(tabs.a)).toEqual(["info", "other"]);
  expect(ids(tabs.b)).toEqual(["info"]);
});

it("still invalidates a pending close when the restored tab switches revision", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  await service.pull(at("a"));
  save("a", [info, head]);
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(tabs.a).toEqual([info, head]);
  expect(tabs.b).toEqual([info, file("shared")]);
});

it("still invalidates a pending close when the user reuses the closed tab id", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  await service.refresh("a");
  save("a", [info, file("shared")]);
  await service.refresh("a");
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(tabs.a).toEqual([info, file("shared")]);
  expect(tabs.b).toEqual([info, file("shared")]);
});

it("invalidates a pending close when the restored tab is closed and reopened by the user", async () => {
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info, file("shared")], b: [info, file("shared")] },
  });
  const { version: base } = await service.watch(at("a"));
  save("a", [info]);
  await service.pull(at("a"));
  save("a", [info]);
  await service.refresh("a");
  save("a", [info, file("shared")]);
  await service.refresh("a");
  await service.changed(report("a", { removed: ["shared"], base }));
  expect(tabs.a).toEqual([info, file("shared")]);
  expect(tabs.b).toEqual([info, file("shared")]);
});

it("only accepts inherited keys actually saved in this chat", async () => {
  const { service } = setup({rows: [row("b")], tabs: { b: [info, file("same")] }});
  expect(await service.watch({...at("b"), inheritedIds:["same", "old"]})).toMatchObject({ inheritedSaved: false });
  expect(await service.watch({...at("b"), inheritedIds:["same"]})).toMatchObject({ inheritedSaved: true });
});

function markdownViewer(
  threadId: string,
  kind: "working-tree" | "head" = "working-tree",
): SharedFileTab {
  const path = "docs/guide.md";
  const source = { kind: "workspace", environmentId: "env-one", projectId: null, threadId };
  const paramsJson = JSON.stringify({ path, source });
  return {
    kind: "plugin-panel",
    pluginId: "viewer",
    actionId: "file-opener:markdown",
    paramsJson,
    id: "plugin-panel:" + encodeURIComponent("viewer:file-opener:markdown:" + paramsJson) + ":none",
    fileOpenerOwner: {
      ...source,
      kind: "workspace-file-preview",
      tab: { path, source: { kind } },
    },
  };
}

it("does not propagate a close when BB reports a shared viewer ID repair", async () => {
  const tab = markdownViewer("a");
  const { service, tabs } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tab], b: [tab] },
  });
  const target = { projectId: "project", threadId: "b" };
  const { version } = await service.watch(target);
  await service.pull(target);
  const local = tabs.b![0]!;
  expect(local.id).not.toBe(tab.id);
  await service.changed({
    ...target, paneId: "b", base: version,
    added: [local.id], removed: [tab.id], visible: ["a"],
  });
  expect(tabs.a).toEqual([tab]);
  expect(tabs.b).toEqual([local]);
});

it("does not close another chat's working copy when a delayed repair echo arrives after switching to HEAD", async () => {
  const tab = markdownViewer("a");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tab], b: [tab] },
  });
  const target = { projectId: "project", threadId: "b" };
  const { version } = await service.watch(target);
  await service.pull(target);
  const local = tabs.b![0]!;
  const localHead = markdownViewer("b", "head");
  expect(localHead.id).toBe(local.id);
  save("b", [localHead]);
  await service.changed({
    ...target, paneId: "b", base: version,
    added: [local.id], removed: [tab.id], visible: ["a"],
  });
  expect(tabs.a).toEqual([tab]);
  expect(tabs.b).toEqual([localHead]);
});

it("preserves a pending HEAD close when a pull copies another chat's working-tree viewer", async () => {
  const workingA = markdownViewer("a", "working-tree");
  const headB = markdownViewer("b", "head");
  const headC = markdownViewer("c", "head");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b"), row("c")],
    tabs: { a: [workingA], b: [headB], c: [headC] },
  });
  const { version: base } = await service.watch(at("b"));
  save("b", []);
  await service.pull(at("b"));
  await service.changed(report("b", { removed: [headB.id], base }));
  expect(tabs.a).toEqual([workingA]);
  expect(tabs.b).toEqual([workingA]);
  expect(tabs.c).toEqual([]);
  // Once the pending close resolves, a subsequent pull can safely rekey locally.
  await service.pull(at("b"));
  expect(tabs.b).toEqual([markdownViewer("b", "working-tree")]);
});

it("preserves a pending HEAD close when another chat pushes a working-tree viewer", async () => {
  const workingA = markdownViewer("a", "working-tree");
  const headB = markdownViewer("b", "head");
  const headC = markdownViewer("c", "head");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b"), row("c")],
    tabs: { a: [], b: [headB], c: [headC] },
  });
  const { version: base } = await service.watch(at("b"));
  save("b", []);
  save("a", [workingA]);
  await service.changed(
    report("a", { added: [workingA.id], visible: ["b"] }),
  );
  await service.changed(report("b", { removed: [headB.id], base }));
  expect(tabs.a).toEqual([workingA]);
  expect(tabs.b).toEqual([workingA]);
  expect(tabs.c).toEqual([]);
});

it("suppresses a repair addition echo even when another tab for the same file comes first", async () => {
  const tabA = markdownViewer("a");
  const nativeGuide: SharedFileTab = {
    kind: "workspace-file-preview",
    id: "native-guide",
    environmentId: "env-one",
    projectId: null,
    path: "docs/guide.md",
    source: { kind: "working-tree" },
    lineRange: null,
    statusLabel: null,
  };
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tabA], b: [nativeGuide, tabA] },
  });
  const aWatch = await service.watch(at("a"));
  const bWatch = await service.watch(at("b"));
  save("a", []);
  await service.pull(at("b"));
  const localB = tabs.b![1]!;
  expect(localB.id).toBe(markdownViewer("b").id);
  await service.changed(
    report("b", {
      added: [localB.id],
      removed: [tabA.id],
      visible: ["a"],
      base: bWatch.version,
    }),
  );
  await service.changed(
    report("a", { removed: [tabA.id], base: aWatch.version }),
  );
  expect(tabs.a).toEqual([]);
  expect(tabs.b).toEqual([]);
});

it("does not suppress a queued local open when repair removes an older duplicate before it", async () => {
  const tabA = markdownViewer("a");
  const localB = markdownViewer("b");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [info], b: [info, tabA] },
  });
  const { version: base } = await service.watch(at("b"));
  save("b", [info, tabA, localB]);
  await service.pull(at("b"));
  expect(tabs.b).toEqual([info, localB]);
  await service.changed(
    report("b", { added: [localB.id], visible: ["a"], base }),
  );
  expect(tabs.a).toEqual([info, tabA]);
  await service.changed(
    report("b", { removed: [tabA.id], visible: ["a"], base }),
  );
  expect(tabs.a).toEqual([info, tabA]);
  expect(tabs.b).toEqual([info, localB]);
});

it("suppresses repair addition echoes from two panes without overriding a concurrent close", async () => {
  const tabA = markdownViewer("a");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tabA], b: [tabA] },
  });
  const aWatch = await service.watch(at("a"));
  const bWatch = await service.watch(at("b"));
  save("a", []);
  await service.pull(at("b"));
  const localB = tabs.b![0]!;
  expect(localB.id).toBe(markdownViewer("b").id);
  await service.changed({
    ...at("b"),
    paneId: "pane-b1",
    base: bWatch.version,
    added: [localB.id],
    removed: [tabA.id],
    visible: ["a"],
  });
  await service.changed({
    ...at("b"),
    paneId: "pane-b2",
    base: bWatch.version,
    added: [localB.id],
    removed: [tabA.id],
    visible: ["a"],
  });
  const closed = await service.changed(
    report("a", { removed: [tabA.id], base: aWatch.version }),
  );
  expect(tabs.a).toEqual([]);
  expect(tabs.b).toEqual([]);
  // After the repaired tab's lifetime ends, reopening it behaves as a real user open.
  save("b", [localB]);
  await service.changed({
    ...at("b"),
    paneId: "pane-b1",
    base: closed.version,
    added: [localB.id],
    removed: [],
    visible: ["a"],
  });
  expect(tabs.a).toEqual([tabA]);
  expect(tabs.b).toEqual([localB]);
});

it("propagates a genuine close after a retired ID is pulled back without a prior repair echo", async () => {
  const tabA = markdownViewer("a");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tabA], b: [tabA] },
  });
  await service.watch(at("b"));
  await service.pull(at("b"));
  const localHead = markdownViewer("b", "head");
  // Original repair echo never arrives; B switches to HEAD and pulls working copy back.
  save("b", [localHead]);
  const pulled = await service.pull(at("b"));
  expect(tabs.b).toEqual([localHead, tabA]);
  // User genuinely closes the pulled working-tree tab.
  save("b", [localHead]);
  await service.changed(
    report("b", { removed: [tabA.id], base: pulled.version }),
  );
  expect(tabs.a).toEqual([]);
  expect(tabs.b).toEqual([localHead]);
});

it("still ignores a delayed repair echo after a retired ID is pulled back while open", async () => {
  const tabA = markdownViewer("a");
  const { service, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tabA], b: [tabA] },
  });
  const { version: base } = await service.watch(at("b"));
  await service.pull(at("b"));
  const localB = tabs.b![0]!;
  const localHead = markdownViewer("b", "head");
  save("b", [localHead]);
  await service.pull(at("b"));
  expect(tabs.b).toEqual([localHead, tabA]);
  await service.changed({
    ...at("b"),
    paneId: "pane-b1",
    base,
    added: [localB.id],
    removed: [tabA.id],
    visible: ["a"],
  });
  expect(tabs.a).toEqual([tabA]);
  expect(tabs.b).toEqual([localHead, tabA]);
});

it("keeps repair suppression for an in-flight echo when refresh observes a close before changed resumes", async () => {
  const tabA = markdownViewer("a");
  const { service, repository, tabs, save } = setup({
    rows: [row("a"), row("b")],
    tabs: { a: [tabA], b: [tabA] },
  });
  const aWatch = await service.watch(at("a"));
  const bWatch = await service.watch(at("b"));
  save("a", []);
  await service.pull(at("b"));
  const localB = tabs.b![0]!;
  expect(localB.id).toBe(markdownViewer("b").id);

  // Pause the final active-thread lookup inside changed() after the snapshot is read.
  const getThread = repository.getThread;
  let bLookups = 0;
  let releaseFinalLookup!: () => void;
  let reachedFinalLookup!: () => void;
  const finalLookupReached = new Promise<void>((resolve) => {
    reachedFinalLookup = resolve;
  });
  const finalLookupGate = new Promise<void>((resolve) => {
    releaseFinalLookup = resolve;
  });
  repository.getThread = async (threadId) => {
    if (threadId === "b") {
      bLookups += 1;
      if (bLookups === 2) {
        reachedFinalLookup();
        await finalLookupGate;
      }
    }
    return getThread(threadId);
  };

  const echo = service.changed({
    ...at("b"),
    paneId: "pane-b1",
    base: bWatch.version,
    added: [localB.id],
    removed: [tabA.id],
    visible: ["a"],
  });
  await finalLookupReached;
  // Close the repaired tab and run refresh() while changed() is paused.
  save("b", []);
  await service.refresh("b");
  releaseFinalLookup();
  await echo;
  repository.getThread = getThread;

  const closed = await service.changed(
    report("a", { removed: [tabA.id], base: aWatch.version }),
  );
  expect(tabs.a).toEqual([]);
  expect(tabs.b).toEqual([]);

  // A subsequent genuine reopen at a newer revision is not suppressed.
  save("b", [localB]);
  await service.changed({
    ...at("b"),
    paneId: "pane-b1",
    base: closed.version,
    added: [localB.id],
    removed: [],
    visible: ["a"],
  });
  expect(tabs.a).toEqual([tabA]);
  expect(tabs.b).toEqual([localB]);
});
