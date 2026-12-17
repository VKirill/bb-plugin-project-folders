import { describe, expect, it } from "vitest";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import {
  branchParentIds,
  filterVisibleBranches,
  includeMatchedBranches,
  isUnreadChat,
  isWorkingChat,
} from "./branch-filter";

function makeThread(
  id: string,
  opts: {
    parentThreadId?: string | null;
    isArchived?: boolean;
    isUnread?: boolean;
    indicator?: string;
    group?: string;
  } = {},
) {
  return {
    id,
    projectId: opts.group ?? "p1",
    parentThreadId: opts.parentThreadId ?? null,
    isArchived: opts.isArchived ?? false,
    isUnread: opts.isUnread ?? false,
    indicator: opts.indicator ?? "none",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
      goals: 0,
    },
  } as unknown as PluginSidebarThread & { group?: string };
}

describe("branch-filter", () => {
  it("separates isWorkingChat and isUnreadChat cleanly", () => {
    const working = makeThread("w", { isUnread: true, indicator: "runtime" });
    const unread = makeThread("u", { isUnread: true, indicator: "unread-success" });
    const failed = makeThread("f", { isUnread: true, indicator: "unread-error" });
    const waiting = makeThread("wt", { isUnread: true, indicator: "waiting-for-input" });
    const archived = makeThread("a", { isArchived: true, isUnread: true, indicator: "runtime" });

    expect(isWorkingChat(working)).toBe(true);
    expect(isUnreadChat(working)).toBe(false);

    expect(isUnreadChat(unread)).toBe(true);
    expect(isUnreadChat(failed)).toBe(true);
    expect(isUnreadChat(waiting)).toBe(true);

    expect(isWorkingChat(archived)).toBe(false);
    expect(isUnreadChat(archived)).toBe(false);
  });

  it("finds branch parent IDs only for non-archived parents with active children", () => {
    const list = [
      makeThread("p1"),
      makeThread("c1", { parentThreadId: "p1" }),
      makeThread("g1", { parentThreadId: "c1" }),
      makeThread("p2"),
      makeThread("c2", { parentThreadId: "p2", isArchived: true }),
      makeThread("arch", { isArchived: true }),
      makeThread("orphan", { parentThreadId: "arch" }),
      makeThread("self", { parentThreadId: "self" }),
    ];
    expect(branchParentIds(list).sort()).toEqual(["c1", "p1"]);
  });

  it("includes whole branches while respecting sameGroup, archived breaks, and cycles", () => {
    const list = [
      makeThread("root", { group: "g1" }),
      makeThread("child", { parentThreadId: "root", group: "g1" }),
      makeThread("other-group-child", { parentThreadId: "root", group: "g2" }),
      makeThread("grand", { group: "g1" }),
      makeThread("mid-arch", { parentThreadId: "grand", isArchived: true, group: "g1" }),
      makeThread("leaf", { parentThreadId: "mid-arch", group: "g1" }),
      makeThread("cycA", { parentThreadId: "cycB", group: "g1" }),
      makeThread("cycB", { parentThreadId: "cycA", group: "g1" }),
      makeThread("cycTail", { parentThreadId: "cycB", group: "g1" }),
    ];

    const sameGroup = (a: PluginSidebarThread, b: PluginSidebarThread) =>
      a.projectId === b.projectId;

    // Matching child pulls root, not child in another group.
    expect(
      includeMatchedBranches(list, (t) => t.id === "child", sameGroup).map(
        (t) => t.id,
      ),
    ).toEqual(["root", "child"]);

    // Archived middle parent breaks the chain between grand and leaf.
    expect(
      includeMatchedBranches(list, (t) => t.id === "leaf", sameGroup).map(
        (t) => t.id,
      ),
    ).toEqual(["leaf"]);

    // Cycles terminate cleanly and include connected tail.
    expect(
      includeMatchedBranches(list, (t) => t.id === "cycTail", sameGroup).map(
        (t) => t.id,
      ),
    ).toEqual(["cycA", "cycB", "cycTail"]);

    // No match returns empty array.
    expect(includeMatchedBranches(list, () => false, sameGroup)).toEqual([]);
  });

  it("filters out branches hidden behind a collapsed ancestor", () => {
    const threads = [
      makeThread("p1"),
      makeThread("c1", { parentThreadId: "p1" }),
      makeThread("g1", { parentThreadId: "c1" }),
      makeThread("p2"),
      makeThread("c2", { parentThreadId: "p2" }),
    ];
    const byId = new Map(threads.map((t) => [t.id, t]));
    const groupIds = new Set(threads.map((t) => t.id));

    expect(
      filterVisibleBranches(["p1", "c1", "p2"], groupIds, byId, new Set(["p1"])),
    ).toEqual(["p1", "p2"]);
  });
});
