import { describe, expect, it } from "vitest";
import type { ChatThread } from "../../../../chat-list";
import {
  filterVisibleRecentThreads,
  partitionVisibleSections,
  resolveSidebarViewMode,
  viewPatchForMode,
  type SectionFolderRef,
} from "./section-visibility";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

const folder = (
  id: string,
  parentId: string | null = null,
  projectId = "p1",
): SectionFolderRef => ({ id, parentId, projectId });

const thread = (
  id: string,
  envId: string | null,
  over: Partial<ChatThread & { isHidden?: boolean }> = {},
): ChatThread & { isHidden?: boolean } => ({
  id,
  projectId: "p1",
  environment: envId ? { id: envId } : null,
  createdAt: NOW - 40 * DAY,
  updatedAt: NOW - 30 * DAY,
  latestAttentionAt: NOW - 30 * DAY,
  isUnread: false,
  isPinned: false,
  isArchived: false,
  hasPendingInteraction: false,
  indicator: "none",
  status: "idle",
  ...over,
});

describe("partitionVisibleSections", () => {
  const folders = [
    folder("recent"),
    folder("old"),
    folder("empty"),
    folder("parent"),
    folder("child", "parent"),
  ];
  const bindings = {
    "e-recent": "recent",
    "e-old": "old",
    "e-child": "child",
  };
  const topLevel = folders.filter((f) => f.parentId === null);

  it("keeps all sections when both days and limit are 0 (off)", () => {
    const result = partitionVisibleSections(topLevel, {
      allFolders: folders,
      bindings,
      threads: [
        thread("t-recent", "e-recent", { updatedAt: NOW - DAY, latestAttentionAt: NOW - DAY }),
        thread("t-old", "e-old"),
      ],
      expanded: false,
      sectionLimit: 0,
      hideInactiveDays: 0,
      now: NOW,
    });
    expect(result.visible.map((f) => f.id)).toEqual([
      "recent",
      "old",
      "empty",
      "parent",
    ]);
    expect(result.hidden).toEqual([]);
    expect(result.hiddenCount).toBe(0);
  });

  it("hides sections inactive for more than N days (including empty ones)", () => {
    const result = partitionVisibleSections(topLevel, {
      allFolders: folders,
      bindings,
      threads: [
        thread("t-recent", "e-recent", {
          updatedAt: NOW - 2 * DAY,
          latestAttentionAt: NOW - 2 * DAY,
        }),
        thread("t-old", "e-old", {
          updatedAt: NOW - 20 * DAY,
          latestAttentionAt: NOW - 20 * DAY,
        }),
        thread("t-child-old", "e-child", {
          updatedAt: NOW - 25 * DAY,
          latestAttentionAt: NOW - 25 * DAY,
        }),
      ],
      expanded: false,
      sectionLimit: 0,
      hideInactiveDays: 14,
      now: NOW,
    });
    expect(result.visible.map((f) => f.id)).toEqual(["recent"]);
    expect(result.hidden.map((f) => f.id)).toEqual(["old", "empty", "parent"]);
    expect(result.hiddenCount).toBe(3);
  });

  it("always keeps sections with open, unread, pinned, waiting, or busy chats — including inside descendants", () => {
    const threads = [
      thread("t-old-active", "e-old", {
        updatedAt: NOW - 60 * DAY,
        latestAttentionAt: NOW - 60 * DAY,
      }),
      thread("t-child-unread", "e-child", {
        updatedAt: NOW - 60 * DAY,
        latestAttentionAt: NOW - 60 * DAY,
        isUnread: true,
      }),
    ];
    const result = partitionVisibleSections(topLevel, {
      allFolders: folders,
      bindings,
      threads,
      activeThreadId: "t-old-active",
      expanded: false,
      sectionLimit: 1,
      hideInactiveDays: 7,
      now: NOW,
    });
    expect(result.visible.map((f) => f.id)).toEqual(["old", "parent"]);
    expect(result.hidden.map((f) => f.id)).toEqual(["recent", "empty"]);
    expect(result.hiddenCount).toBe(2);
  });

  it("applies section count limit and combines both days and count limit", () => {
    const many = [
      folder("s1"),
      folder("s2"),
      folder("s3"),
      folder("s4"),
      folder("s5"),
    ];
    const manyBindings = {
      e1: "s1",
      e2: "s2",
      e3: "s3",
      e4: "s4",
      e5: "s5",
    };
    const threads = [
      thread("t1", "e1", { updatedAt: NOW - DAY, latestAttentionAt: NOW - DAY }),
      thread("t2", "e2", { updatedAt: NOW - 2 * DAY, latestAttentionAt: NOW - 2 * DAY }),
      thread("t3", "e3", { updatedAt: NOW - 3 * DAY, latestAttentionAt: NOW - 3 * DAY }),
      thread("t4", "e4", { updatedAt: NOW - 30 * DAY, latestAttentionAt: NOW - 30 * DAY }),
      thread("t5", "e5", { updatedAt: NOW - 4 * DAY, latestAttentionAt: NOW - 4 * DAY, isPinned: true }),
    ];
    const result = partitionVisibleSections(many, {
      allFolders: many,
      bindings: manyBindings,
      threads,
      expanded: false,
      sectionLimit: 2,
      hideInactiveDays: 14,
      now: NOW,
    });
    expect(result.visible.map((f) => f.id)).toEqual(["s1", "s2", "s5"]);
    expect(result.hidden.map((f) => f.id)).toEqual(["s3", "s4"]);
    expect(result.hiddenCount).toBe(2);

    // Expanding shows all sections while preserving hiddenCount for the collapse button.
    const expanded = partitionVisibleSections(many, {
      allFolders: many,
      bindings: manyBindings,
      threads,
      expanded: true,
      sectionLimit: 2,
      hideInactiveDays: 14,
      now: NOW,
    });
    expect(expanded.visible.map((f) => f.id)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
    expect(expanded.hidden).toEqual([]);
    expect(expanded.hiddenCount).toBe(2);
  });

  it("does not count read-only updatedAt bumps as section activity", () => {
    const result = partitionVisibleSections([folder("old")], {
      allFolders: [folder("old")],
      bindings: { "e-old": "old" },
      threads: [
        thread("t-read", "e-old", {
          createdAt: NOW - 40 * DAY,
          latestAttentionAt: NOW - 25 * DAY,
          updatedAt: NOW - 10_000,
          lastReadAt: NOW - 10_000,
        }),
      ],
      expanded: false,
      sectionLimit: 0,
      hideInactiveDays: 14,
      now: NOW,
    });
    expect(result.visible).toEqual([]);
    expect(result.hiddenCount).toBe(1);
  });

  it("never hides all inactive sections when minVisibleSections is set, keeping the N most recently used in sibling order", () => {
    const manualOrder = [
      folder("oldest"),
      folder("empty"),
      folder("mid"),
      folder("newest-stale"),
      folder("second-stale"),
    ];
    const manualBindings = {
      e1: "oldest",
      e2: "mid",
      e3: "newest-stale",
      e4: "second-stale",
    };
    const threads = [
      thread("t1", "e1", { updatedAt: NOW - 60 * DAY, latestAttentionAt: NOW - 60 * DAY }),
      thread("t2", "e2", { updatedAt: NOW - 35 * DAY, latestAttentionAt: NOW - 35 * DAY }),
      thread("t3", "e3", { updatedAt: NOW - 16 * DAY, latestAttentionAt: NOW - 16 * DAY }),
      thread("t4", "e4", { updatedAt: NOW - 20 * DAY, latestAttentionAt: NOW - 20 * DAY }),
    ];
    const result = partitionVisibleSections(manualOrder, {
      allFolders: manualOrder,
      bindings: manualBindings,
      threads,
      expanded: false,
      sectionLimit: 0,
      hideInactiveDays: 14,
      minVisibleSections: 3,
      now: NOW,
    });
    // Picks newest-stale (16d), second-stale (20d), mid (35d), preserving manual sibling order.
    expect(result.visible.map((f) => f.id)).toEqual([
      "mid",
      "newest-stale",
      "second-stale",
    ]);
    expect(result.hidden.map((f) => f.id)).toEqual(["oldest", "empty"]);
    expect(result.hiddenCount).toBe(2);
  });

  it("keeps all siblings visible without folding when total count is <= minVisibleSections", () => {
    const small = [folder("g1"), folder("g2"), folder("g3"), folder("g4")];
    const result = partitionVisibleSections(small, {
      allFolders: small,
      bindings: {},
      threads: [],
      expanded: false,
      sectionLimit: 0,
      hideInactiveDays: 7,
      minVisibleSections: 4,
      now: NOW,
    });
    expect(result.visible.map((f) => f.id)).toEqual(["g1", "g2", "g3", "g4"]);
    expect(result.hidden).toEqual([]);
    expect(result.hiddenCount).toBe(0);
  });

  it("tops up active sections with the most recent stale ones up to minVisibleSections and respects sectionLimit", () => {
    const list = [folder("active"), folder("s1"), folder("s2"), folder("s3"), folder("s4")];
    const listBindings = {
      ea: "active",
      e1: "s1",
      e2: "s2",
      e3: "s3",
      e4: "s4",
    };
    const threads = [
      thread("ta", "ea", { updatedAt: NOW - DAY, latestAttentionAt: NOW - DAY }),
      thread("t1", "e1", { updatedAt: NOW - 50 * DAY, latestAttentionAt: NOW - 50 * DAY }),
      thread("t2", "e2", { updatedAt: NOW - 20 * DAY, latestAttentionAt: NOW - 20 * DAY }),
      thread("t3", "e3", { updatedAt: NOW - 25 * DAY, latestAttentionAt: NOW - 25 * DAY }),
      thread("t4", "e4", { updatedAt: NOW - 40 * DAY, latestAttentionAt: NOW - 40 * DAY }),
    ];

    const toppedUp = partitionVisibleSections(list, {
      allFolders: list,
      bindings: listBindings,
      threads,
      expanded: false,
      sectionLimit: 0,
      hideInactiveDays: 14,
      minVisibleSections: 3,
      now: NOW,
    });
    expect(toppedUp.visible.map((f) => f.id)).toEqual(["active", "s2", "s3"]);
    expect(toppedUp.hidden.map((f) => f.id)).toEqual(["s1", "s4"]);
    expect(toppedUp.hiddenCount).toBe(2);

    // When sectionLimit is tighter than minVisibleSections, sectionLimit wins.
    const capped = partitionVisibleSections(list, {
      allFolders: list,
      bindings: listBindings,
      threads,
      expanded: false,
      sectionLimit: 2,
      hideInactiveDays: 14,
      minVisibleSections: 4,
      now: NOW,
    });
    expect(capped.visible.map((f) => f.id)).toEqual(["active", "s2"]);
    expect(capped.hidden.map((f) => f.id)).toEqual(["s1", "s3", "s4"]);
    expect(capped.hiddenCount).toBe(3);
  });
});

describe("filterVisibleRecentThreads", () => {
  const folders = [
    folder("sec-vis", null, "p1"),
    folder("sec-hid", null, "p1"),
    folder("child-of-hid", "sec-hid", "p1"),
    folder("other-sec", null, "p2"),
  ];
  const bindings = {
    e1: "sec-vis",
    e2: "sec-hid",
    e3: "child-of-hid",
    e4: "other-sec",
  };
  const items = {
    "p:p2": { hidden: true },
    "f:sec-hid": { hidden: true },
  };
  const threads = [
    thread("ok", "e1"),
    thread("in-hidden-sec", "e2"),
    thread("in-hidden-child", "e3"),
    thread("in-hidden-proj", "e4", { projectId: "p2" }),
    thread("archived", "e1", { isArchived: true }),
    thread("internal-hidden", "e1", { isHidden: true }),
  ];

  it("filters hidden projects, hidden sections, hidden ancestors, archived, and internal hidden threads", () => {
    const visible = filterVisibleRecentThreads(threads, {
      folders,
      bindings,
      items,
      showHidden: false,
    });
    expect(visible.map((t) => t.id)).toEqual(["ok"]);
  });

  it("includes manually hidden projects/sections when showHidden is on, while still dropping archived and internal hidden chats", () => {
    const visible = filterVisibleRecentThreads(threads, {
      folders,
      bindings,
      items,
      showHidden: true,
    });
    expect(visible.map((t) => t.id)).toEqual([
      "ok",
      "in-hidden-sec",
      "in-hidden-child",
      "in-hidden-proj",
    ]);
  });
});

describe("sidebar view mode helpers", () => {
  it("resolves mode safely and falls back to tree/machines when switcher is disabled", () => {
    expect(
      resolveSidebarViewMode({
        groupByMachine: false,
        showViewSwitcher: false,
        sidebarMode: "chats",
      }),
    ).toBe("tree");
    expect(
      resolveSidebarViewMode({
        groupByMachine: true,
        showViewSwitcher: false,
        sidebarMode: "chats",
      }),
    ).toBe("machines");
    expect(
      resolveSidebarViewMode({
        groupByMachine: true,
        showViewSwitcher: true,
        sidebarMode: "chats",
      }),
    ).toBe("chats");
    expect(viewPatchForMode("tree")).toEqual({
      sidebarMode: "tree",
      groupByMachine: false,
    });
    expect(viewPatchForMode("machines")).toEqual({
      sidebarMode: "tree",
      groupByMachine: true,
    });
    expect(viewPatchForMode("chats")).toEqual({ sidebarMode: "chats" });
  });
});
