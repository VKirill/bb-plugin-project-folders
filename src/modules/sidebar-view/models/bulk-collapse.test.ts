import { describe, expect, it } from "vitest";
import {
  applyBulkCollapse,
  applyBulkRestoreOrExpand,
  folderCollapseKey,
  parseBulkSnapshots,
  pruneSnapshotsAfterChatEdit,
  pruneSnapshotsAfterFolderEdit,
  serializeBulkSnapshots,
  type BulkSnapshots,
} from "./bulk-collapse";

describe("bulk-collapse diff snapshots", () => {
  it("parses valid diff snapshots and ignores malformed JSON", () => {
    expect(parseBulkSnapshots("not-json")).toEqual({});
    expect(parseBulkSnapshots("[]")).toEqual({});

    const raw = JSON.stringify({
      tree: {
        prevFolders: { f1: null, f2: { collapsed: false, at: 123 } },
        collapsedChatIds: ["c1", 42],
        clearedExpandedBranchIds: ["b1"],
        clearedExpandedGroups: ["g1"],
      },
      chats: {
        prevFolders: {},
        collapsedChatIds: [],
        clearedExpandedBranchIds: [],
        clearedExpandedGroups: [],
      },
    });
    const parsed = parseBulkSnapshots(raw);
    expect(parsed.tree).toEqual({
      prevFolders: { f1: null, f2: { collapsed: false, at: 123 } },
      collapsedChatIds: ["c1"],
      clearedExpandedBranchIds: ["b1"],
      clearedExpandedGroups: ["g1"],
    });
    // Empty snapshot is dropped.
    expect(parsed.chats).toBeUndefined();
  });

  it("restores only entries changed by bulk collapse and preserves later cross-view edits", () => {
    // Initially: branchA is open, branchB was manually folded, f1 is open, f2 is already closed.
    const collapsed = applyBulkCollapse({
      mode: "tree",
      folderTargets: [
        { id: "f1", closed: false, rendered: true },
        { id: "f2", closed: true, rendered: true },
      ],
      chatBranchIds: ["branchA", "branchB"],
      collapseRecords: { f2: { collapsed: true, at: 10 } },
      collapsedChats: new Set(["branchB"]),
      expandedBranches: new Set(["branchA"]),
      expanded: { f1: true },
      bulkSnapshots: {},
      now: 100,
    });

    // Only f1 and branchA were changed by bulk collapse.
    expect(collapsed.bulkSnapshots.tree).toEqual({
      prevFolders: { f1: null },
      collapsedChatIds: ["branchA"],
      clearedExpandedBranchIds: ["branchA"],
      clearedExpandedGroups: ["f1"],
    });
    expect(collapsed.collapsedChats.has("branchA")).toBe(true);
    expect(collapsed.collapsedChats.has("branchB")).toBe(true);

    // User switches to Chats mode and manually reopens branchB (and later manually folds branchA again? No, reopens branchB).
    const afterChatsEdit = pruneSnapshotsAfterChatEdit(
      collapsed.bulkSnapshots,
      "chats",
      ["branchB"],
    );
    const chatsWithReopenedB = new Set(collapsed.collapsedChats);
    chatsWithReopenedB.delete("branchB");

    // Restoring Tree reopens branchA & f1 while keeping branchB open and f2 closed!
    const restored = applyBulkRestoreOrExpand({
      mode: "tree",
      folderTargets: [
        { id: "f1", closed: true, rendered: true },
        { id: "f2", closed: true, rendered: true },
      ],
      expandChatBranchIds: ["branchA", "branchB"],
      collapseRecords: collapsed.collapseRecords,
      collapsedChats: chatsWithReopenedB,
      expandedBranches: collapsed.expandedBranches,
      expanded: collapsed.expanded,
      bulkSnapshots: afterChatsEdit,
      now: 200,
    });

    expect(restored.collapsedChats.has("branchA")).toBe(false);
    expect(restored.collapsedChats.has("branchB")).toBe(false);
    expect(restored.collapseRecords.f1).toBeUndefined();
    expect(restored.collapseRecords.f2).toEqual({ collapsed: true, at: 10 });
    expect(restored.expanded.f1).toBe(true);
    expect(restored.bulkSnapshots.tree).toBeUndefined();
  });

  it("prunes manually edited entries from other views' snapshots and clears active view snapshot", () => {
    const initial: BulkSnapshots = {
      tree: {
        prevFolders: { f1: null, f2: null },
        collapsedChatIds: ["c1", "c2"],
        clearedExpandedBranchIds: [],
        clearedExpandedGroups: [],
      },
      machines: {
        prevFolders: { f1: null },
        collapsedChatIds: ["c1"],
        clearedExpandedBranchIds: [],
        clearedExpandedGroups: [],
      },
    };

    const afterFolderEdit = pruneSnapshotsAfterFolderEdit(initial, "machines", [
      "f1",
    ]);
    expect(afterFolderEdit.machines).toBeUndefined();
    expect(afterFolderEdit.tree?.prevFolders).toEqual({ f2: null });

    const afterChatEdit = pruneSnapshotsAfterChatEdit(
      afterFolderEdit,
      "chats",
      ["c1"],
    );
    expect(afterChatEdit.tree?.collapsedChatIds).toEqual(["c2"]);
  });

  it("reconciles overlapping saved entries across bulk actions (Tree collapse -> Threads expand/collapse -> Tree restore)", () => {
    // 1. Tree Collapse all folds f1 and branch1.
    const step1 = applyBulkCollapse({
      mode: "tree",
      folderTargets: [{ id: "f1", closed: false, rendered: true }],
      chatBranchIds: ["branch1"],
      collapseRecords: {},
      collapsedChats: new Set(),
      expandedBranches: new Set(),
      expanded: {},
      bulkSnapshots: {},
      now: 100,
    });
    expect(step1.collapsedChats.has("branch1")).toBe(true);
    expect(step1.bulkSnapshots.tree?.collapsedChatIds).toEqual(["branch1"]);

    // 2. Threads Expand all reopens branch1 and reconciles Tree's snapshot.
    const step2 = applyBulkRestoreOrExpand({
      mode: "chats",
      folderTargets: [],
      expandChatBranchIds: ["branch1"],
      collapseRecords: step1.collapseRecords,
      collapsedChats: step1.collapsedChats,
      expandedBranches: step1.expandedBranches,
      expanded: step1.expanded,
      bulkSnapshots: step1.bulkSnapshots,
      now: 200,
    });
    expect(step2.collapsedChats.has("branch1")).toBe(false);
    expect(step2.bulkSnapshots.tree?.collapsedChatIds).toEqual([]);
    expect(step2.bulkSnapshots.tree?.prevFolders).toEqual({ f1: null });

    // 3. Threads Collapse all folds branch1 again.
    const step3 = applyBulkCollapse({
      mode: "chats",
      folderTargets: [],
      chatBranchIds: ["branch1"],
      collapseRecords: step2.collapseRecords,
      collapsedChats: step2.collapsedChats,
      expandedBranches: step2.expandedBranches,
      expanded: step2.expanded,
      bulkSnapshots: step2.bulkSnapshots,
      now: 300,
    });
    expect(step3.collapsedChats.has("branch1")).toBe(true);
    expect(step3.bulkSnapshots.chats?.collapsedChatIds).toEqual(["branch1"]);

    // 4. Tree Restore reopens f1 while keeping branch1 folded by the later Threads action.
    const step4 = applyBulkRestoreOrExpand({
      mode: "tree",
      folderTargets: [{ id: "f1", closed: true, rendered: true }],
      expandChatBranchIds: ["branch1"],
      collapseRecords: step3.collapseRecords,
      collapsedChats: step3.collapsedChats,
      expandedBranches: step3.expandedBranches,
      expanded: step3.expanded,
      bulkSnapshots: step3.bulkSnapshots,
      now: 400,
    });
    expect(step4.collapseRecords.f1).toBeUndefined();
    expect(step4.collapsedChats.has("branch1")).toBe(true);
    expect(step4.bulkSnapshots.tree).toBeUndefined();
    expect(step4.bulkSnapshots.chats?.collapsedChatIds).toEqual(["branch1"]);
  });

  it("keys project roots and shared group folders by machine in Machines mode and serializes snapshots purely", () => {
    expect(folderCollapseKey({ id: "r1" }, true, "h1")).toBe("r1@h1");
    expect(folderCollapseKey({ id: "g1", kind: "group" }, false, "h1")).toBe(
      "g1@h1",
    );
    expect(folderCollapseKey({ id: "g1", kind: "group" }, false)).toBe("g1");
    expect(folderCollapseKey({ id: "s1", kind: "folder" }, false, "h1")).toBe(
      "s1",
    );
    expect(serializeBulkSnapshots({})).toBeNull();
    expect(
      serializeBulkSnapshots({
        chats: {
          prevFolders: {},
          collapsedChatIds: ["c1"],
          clearedExpandedBranchIds: [],
          clearedExpandedGroups: [],
        },
      }),
    ).toContain('"collapsedChatIds":["c1"]');
  });
});
