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
    service: makeSharedFilesService(repository, { sleep: async () => {} }),
    tabs,
    update,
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
    "attachment",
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
  });
  expect(tabs.visible?.map((tab) => tab.id)).toEqual(["info", "new"]);
  expect(tabs["not-visible"]?.map((tab) => tab.id)).toEqual(["info"]);
  expect(tabs.archived?.map((tab) => tab.id)).toEqual(["info"]);
});

it("closes a shared file project-wide even when its pane is no longer visible", async () => {
  const { service, tabs } = setup({
    rows: [row("here"), row("other"), row("third")],
    tabs: {
      here: [info],
      other: [info, file("shared")],
      third: [info, file("shared")],
    },
  });
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: [],
    removed: ["shared"],
    visible: [],
  });
  expect(tabs.other?.map((tab) => tab.id)).toEqual(["info"]);
  expect(tabs.third?.map((tab) => tab.id)).toEqual(["info"]);
});

it("closes the matching native file when a viewer representation is closed", async () => {
  const viewer = sameFileViewer("viewer", "shared");
  const native = file("native", "env-one");
  native.path = "docs/shared.md";
  const { service, tabs } = setup({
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
  });
  expect(tabs.other?.map((tab) => tab.id)).toEqual(["info", "native"]);
  tabs.here = [info];
  await service.changed({
    projectId: "project",
    threadId: "here",
    added: [],
    removed: ["viewer"],
    visible: [],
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
  });
  expect(update).toHaveBeenCalledTimes(2);
  expect(state.target?.map((tab) => tab.id)).toEqual(["info", "new"]);
});
