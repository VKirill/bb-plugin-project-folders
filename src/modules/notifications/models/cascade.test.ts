import { describe, expect, it } from "vitest";
import { folderKey, projectKey, type ItemStyles } from "../../../../preferences";
import {
  collectCascadeSubtreeFolderIds,
  decideThreadNotificationUpdate,
  resolveFolderNotification,
  selectCascadeTargetThreads,
  type FolderNodeRef,
} from "./cascade";

const folders: readonly FolderNodeRef[] = [
  { id: "grp", projectId: "p1", parentId: null },
  { id: "sec", projectId: "p1", parentId: "grp" },
  { id: "sub", projectId: "p1", parentId: "sec" },
  { id: "other-sec", projectId: "p1", parentId: null },
  { id: "p2-sec", projectId: "p2", parentId: null },
];

describe("resolveFolderNotification", () => {
  it("returns none/inherit when nothing in the ancestor chain is configured", () => {
    expect(
      resolveFolderNotification({ projectId: "p1", folderId: "sub" }, folders, {}),
    ).toEqual({
      own: "inherit",
      inheritedFrom: null,
      effective: null,
      source: "none",
    });
  });

  it("inherits down project -> group -> section -> subsection", () => {
    const items: ItemStyles = {
      [projectKey("p1")]: { notifications: "muted" },
    };
    expect(
      resolveFolderNotification({ projectId: "p1", folderId: null }, folders, items),
    ).toEqual({
      own: "muted",
      inheritedFrom: null,
      effective: "muted",
      source: "self",
    });
    expect(
      resolveFolderNotification({ projectId: "p1", folderId: "sub" }, folders, items),
    ).toEqual({
      own: "inherit",
      inheritedFrom: "muted",
      effective: "muted",
      source: "ancestor",
    });
  });

  it("respects explicit lower-level override while preserving inheritedFrom", () => {
    const items: ItemStyles = {
      [projectKey("p1")]: { notifications: "muted" },
      [folderKey("sec")]: { notifications: "all" },
    };
    expect(
      resolveFolderNotification({ projectId: "p1", folderId: "sec" }, folders, items),
    ).toEqual({
      own: "all",
      inheritedFrom: "muted",
      effective: "all",
      source: "self",
    });
    expect(
      resolveFolderNotification({ projectId: "p1", folderId: "sub" }, folders, items),
    ).toEqual({
      own: "inherit",
      inheritedFrom: "all",
      effective: "all",
      source: "ancestor",
    });
  });
});

describe("collectCascadeSubtreeFolderIds", () => {
  it("collects inheriting descendants and stops at explicit overrides", () => {
    const items: ItemStyles = {
      [folderKey("sec")]: { notifications: "all" },
    };
    const fromProject = collectCascadeSubtreeFolderIds(
      folders,
      { projectId: "p1", folderId: null },
      items,
    );
    expect([...fromProject].sort()).toEqual(["grp", "other-sec"]);

    const fromSec = collectCascadeSubtreeFolderIds(
      folders,
      { projectId: "p1", folderId: "sec" },
      items,
    );
    expect([...fromSec].sort()).toEqual(["sec", "sub"]);
  });
});

describe("decideThreadNotificationUpdate", () => {
  it("sets managed level on an inheriting thread", () => {
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "inherit",
        managedLevel: null,
        desiredLevel: "muted",
      }),
    ).toEqual({ action: "set", level: "muted" });
  });

  it("updates a previously managed thread when folder rule changes", () => {
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "muted",
        managedLevel: "muted",
        desiredLevel: "input-only",
      }),
    ).toEqual({ action: "set", level: "input-only" });
  });

  it("resets a managed thread back to inherit when folder rule is cleared", () => {
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "muted",
        managedLevel: "muted",
        desiredLevel: null,
      }),
    ).toEqual({ action: "set", level: "inherit" });
  });

  it("preserves manual per-thread override set before cascade", () => {
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "all",
        managedLevel: null,
        desiredLevel: "muted",
      }),
    ).toEqual({ action: "preserve" });
  });

  it("preserves manual per-thread override changed after cascade", () => {
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "all",
        managedLevel: "muted",
        desiredLevel: "input-only",
      }),
    ).toEqual({ action: "preserve" });
  });

  it("noops when thread is already at desired level", () => {
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "inherit",
        managedLevel: "muted",
        desiredLevel: null,
      }),
    ).toEqual({ action: "noop" });
    expect(
      decideThreadNotificationUpdate({
        currentOwn: "muted",
        managedLevel: "muted",
        desiredLevel: "muted",
      }),
    ).toEqual({ action: "noop" });
  });
});

describe("selectCascadeTargetThreads", () => {
  it("skips archived threads, other projects, and in-scope subthreads while keeping cross-folder subthreads", () => {
    const places: Record<string, string | null> = {
      root1: null,
      childSameScope: "grp",
      archived: null,
      otherProj: null,
      parentOutside: "sec",
      childFiledInScope: "other-sec",
    };
    const threads = [
      { id: "root1", projectId: "p1", parentThreadId: null, archivedAt: null },
      { id: "childSameScope", projectId: "p1", parentThreadId: "root1", archivedAt: null },
      { id: "archived", projectId: "p1", parentThreadId: null, archivedAt: 1234 },
      { id: "otherProj", projectId: "p2", parentThreadId: null, archivedAt: null },
      { id: "parentOutside", projectId: "p1", parentThreadId: null, archivedAt: null },
      { id: "childFiledInScope", projectId: "p1", parentThreadId: "parentOutside", archivedAt: null },
    ];
    const selected = selectCascadeTargetThreads(
      threads,
      (thread) => places[thread.id] ?? null,
      { projectId: "p1", folderId: null },
      new Set(["grp", "other-sec"]),
    );
    expect(selected.map((thread) => thread.id)).toEqual([
      "root1",
      "childFiledInScope",
    ]);
  });
});
