import { expect, it } from "vitest";
import {
  fileIdentity,
  identityKey,
  isShareableInEnvironment,
  mergeFileTabs,
  removeFileTabs,
  type SharedFileTab,
} from "./file-tabs";

const workspace = (overrides: Partial<SharedFileTab> = {}): SharedFileTab => ({
  kind: "workspace-file-preview",
  id: "workspace",
  environmentId: "env-one",
  projectId: "project",
  path: "docs/a.md",
  source: { kind: "working-tree" },
  lineRange: null,
  statusLabel: null,
  ...overrides,
});

const viewer = (overrides: Partial<SharedFileTab> = {}): SharedFileTab => ({
  kind: "plugin-panel",
  id: "viewer",
  pluginId: "viewer",
  actionId: "preview",
  title: "a.md",
  paramsJson: JSON.stringify({
    path: "docs/a.md",
    source: {
      kind: "workspace",
      environmentId: "env-one",
      projectId: "project",
    },
  }),
  fileOpenerOwner: {
    kind: "workspace-file-preview",
    threadId: "source-thread",
    environmentId: "env-one",
    projectId: "project",
    tab: {
      path: "ignored.md",
      source: { kind: "working-tree" },
      lineRange: null,
      statusLabel: null,
    },
  },
  ...overrides,
});

const info: SharedFileTab = { kind: "thread-info", id: "info" };

it("uses the file opener's original workspace source, not the destination chat", () => {
  const direct = workspace();
  const openedByViewer = viewer();
  expect(identityKey(fileIdentity(direct, "project")!)).toBe(
    identityKey(fileIdentity(openedByViewer, "project")!),
  );
  expect(isShareableInEnvironment(fileIdentity(direct, "project")!, "env-one"))
    .toBe(true);
  expect(isShareableInEnvironment(fileIdentity(direct, "project")!, "env-two"))
    .toBe(false);
});

it("refuses files whose source bb does not preserve in every action", () => {
  expect(fileIdentity(workspace({ environmentId: null }), "project")).toBeNull();
  expect(fileIdentity(workspace({ projectId: "other-project" }), "project"))
    .toBeNull();
  expect(
    fileIdentity(
      {
        kind: "host-file-preview",
        id: "host-only",
        environmentId: null,
        hostId: "host",
        threadId: null,
        path: "/tmp/a.txt",
        lineRange: null,
      },
      "project",
    ),
  ).toBeNull();
  expect(
    fileIdentity(
      {
        kind: "thread-storage-file-preview",
        id: "storage-unbound",
        environmentId: null,
        threadId: null,
        isPinned: false,
        path: "notes.txt",
        lineRange: null,
      },
      "project",
    ),
  ).toBeNull();
});

it("keeps explicitly bound host files and leaves attachments to their chat", () => {
  const host = fileIdentity(
    {
      kind: "host-file-preview",
      id: "host",
      environmentId: "env-one",
      hostId: null,
      threadId: "source-thread",
      path: "/tmp/a.txt",
      lineRange: null,
    },
    "project",
  );
  const storage = fileIdentity(
    {
      kind: "thread-storage-file-preview",
      id: "storage",
      environmentId: null,
      threadId: "source-thread",
      isPinned: false,
      path: "notes.txt",
      lineRange: null,
    },
    "project",
  );
  const attachment = fileIdentity(
    {
      kind: "attachment-file-preview",
      id: "attachment",
      projectId: "project",
      name: "spec.pdf",
      path: "attachments/spec.pdf",
    },
    "project",
  );
  expect(host).not.toBeNull();
  expect(storage).toBeNull();
  expect(attachment).toBeNull();
  expect(isShareableInEnvironment(host!, "env-one")).toBe(true);
  expect(isShareableInEnvironment(host!, "env-two")).toBe(false);
});

it("merges only files that are safe in the destination environment", () => {
  const direct = workspace();
  const sameViewer = viewer();
  const otherEnvironment = workspace({ id: "other", environmentId: "env-two" });
  const merged = mergeFileTabs(
    [info, direct],
    [sameViewer, otherEnvironment],
    "project",
    "env-one",
  );
  expect(merged).toEqual([info, direct]);
  const empty = mergeFileTabs([info], [direct, sameViewer], "project", "env-one");
  expect(empty).toEqual([info, direct]);
});

it("closes only the same revision even though bb reuses the tab id", () => {
  const working = workspace({ id: "same-id" });
  const head = workspace({ id: "same-id", source: { kind: "head" } });
  const keys = new Set([identityKey(fileIdentity(head, "project")!)]);
  expect(removeFileTabs([info, working], keys, "project", "env-one")).toEqual([
    info,
    working,
  ]);
  expect(removeFileTabs([info, head], keys, "project", "env-one")).toEqual([
    info,
  ]);
});

function markdown(threadId: string, kind = "working-tree") {
  const path = "docs/moderation/guide.md";
  const source = {
    kind: "workspace",
    environmentId: "env-one",
    projectId: null,
    threadId,
  };
  const paramsJson = JSON.stringify({ path, source });
  return viewer({
    pluginId: "inline-comments",
    actionId: "file-opener:markdown-comments",
    id:
      "plugin-panel:" +
      encodeURIComponent(
        "inline-comments:file-opener:markdown-comments:" + paramsJson,
      ) +
      ":none",
    paramsJson,
    fileOpenerOwner: {
      ...source,
      kind: "workspace-file-preview",
      tab: { path, source: { kind }, lineRange: null },
    },
  });
}

it("uses the same tab ID as opening the shared workspace file locally", () => {
  const from = markdown("a");
  const local = markdown("b");
  const copied = mergeFileTabs([], [from], "project", "env-one", {
    threadId: "b",
  });
  expect(copied).toEqual([local]);
  expect(from).toEqual(markdown("a"));
  expect(
    mergeFileTabs(copied, [from], "project", "env-one", { threadId: "b" }),
  ).toBe(copied);
});

it("repairs old shared copies while keeping local viewer state and distinct revisions", () => {
  const local = { ...markdown("b"), title: "Local title" };
  const repair = (tabs: SharedFileTab[]) =>
    mergeFileTabs(tabs, [], "project", "env-one", { threadId: "b" });
  expect(repair([markdown("a"), info, local, markdown("c")])).toEqual([
    info,
    local,
  ]);
  expect(repair([markdown("a"), markdown("c")])).toEqual([markdown("b")]);
  const head = markdown("b", "head");
  expect(repair([markdown("a"), head])).toEqual([markdown("a"), head]);
  expect(repair([markdown("a", "head"), local])).toEqual([
    markdown("a", "head"),
    local,
  ]);
  const foreign = [markdown("a")];
  expect(
    mergeFileTabs(foreign, [], "project", "env-two", { threadId: "b" }),
  ).toBe(foreign);
});

it("defers rekeying while the local ID has a pending close for another revision", () => {
  const from = markdown("a");
  const local = markdown("b");
  const headKey = identityKey(fileIdentity(markdown("b", "head"), "project")!);
  const workingKey = identityKey(fileIdentity(from, "project")!);
  const closedHead = (id: string) => (id === local.id ? headKey : undefined);
  const closedWorking = (id: string) =>
    id === local.id ? workingKey : undefined;

  expect(
    mergeFileTabs([], [from], "project", "env-one", {
      threadId: "b",
      closedKeyOf: closedHead,
    }),
  ).toEqual([from]);

  const saved = [from];
  expect(
    mergeFileTabs(saved, [], "project", "env-one", {
      threadId: "b",
      closedKeyOf: closedHead,
    }),
  ).toBe(saved);

  expect(
    mergeFileTabs([], [from], "project", "env-one", {
      threadId: "b",
      closedKeyOf: closedWorking,
    }),
  ).toEqual([local]);
});
