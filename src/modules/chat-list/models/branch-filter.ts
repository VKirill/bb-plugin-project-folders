import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { TreeChat } from "../../../../chat-tree";
import { threadStatus } from "../../../../thread-status";

/** Active running chats shown under the «Working» sidebar chip. */
export function isWorkingChat(
  thread: Pick<
    PluginSidebarThread,
    "isArchived" | "indicator" | "hasPendingInteraction" | "isUnread" | "activity"
  >,
): boolean {
  return !thread.isArchived && threadStatus(thread) === "working";
}

/**
 * Unread chats shown under the «Unread» sidebar chip (including unread-error
 * and waiting-for-input with `isUnread`), excluding active running chats so the
 * two chips never overlap.
 */
export function isUnreadChat(
  thread: Pick<
    PluginSidebarThread,
    "isArchived" | "indicator" | "hasPendingInteraction" | "isUnread" | "activity"
  >,
): boolean {
  return (
    !thread.isArchived &&
    Boolean(thread.isUnread) &&
    threadStatus(thread) !== "working"
  );
}

/** IDs of non-archived chats that have at least one non-archived child in the same group. */
export function branchParentIds<T extends TreeChat>(
  threads: readonly T[],
): string[] {
  const live = new Set<string>();
  for (const thread of threads) if (!thread.isArchived) live.add(thread.id);
  const parents = new Set<string>();
  for (const thread of threads) {
    if (thread.isArchived) continue;
    const parent = thread.parentThreadId;
    if (parent && parent !== thread.id && live.has(parent)) parents.add(parent);
  }
  return [...parents];
}

/**
 * Returns every non-archived chat belonging to a tree branch where at least
 * one chat (root or any descendant) satisfies `matches`. When `sameGroup` is
 * provided, parent links only connect chats in the same group.
 */
export function includeMatchedBranches<T extends TreeChat>(
  threads: readonly T[],
  matches: (thread: T) => boolean,
  sameGroup?: (a: T, b: T) => boolean,
): T[] {
  const live = new Map<string, T>();
  for (const thread of threads) if (!thread.isArchived) live.set(thread.id, thread);
  const parentOf = (thread: T): string | null => {
    const parentId = thread.parentThreadId;
    if (!parentId || parentId === thread.id) return null;
    const parent = live.get(parentId);
    if (!parent) return null;
    if (sameGroup && !sameGroup(thread, parent)) return null;
    return parentId;
  };
  const rootMemo = new Map<string, string>();
  const rootOf = (id: string): string => {
    const cached = rootMemo.get(id);
    if (cached !== undefined) return cached;
    const path: string[] = [];
    const index = new Map<string, number>();
    let cur: string | null = id;
    let rep = id;
    while (cur) {
      const hit = rootMemo.get(cur);
      if (hit !== undefined) {
        rep = hit;
        break;
      }
      const cycleAt = index.get(cur);
      if (cycleAt !== undefined) {
        rep = path[cycleAt]!;
        for (let i = cycleAt + 1; i < path.length; i++)
          if (path[i]! < rep) rep = path[i]!;
        break;
      }
      index.set(cur, path.length);
      path.push(cur);
      const next = parentOf(live.get(cur)!);
      if (!next) {
        rep = cur;
        break;
      }
      cur = next;
    }
    for (const nodeId of path) rootMemo.set(nodeId, rep);
    return rep;
  };
  const matchedRoots = new Set<string>();
  for (const thread of live.values()) {
    if (matches(thread)) matchedRoots.add(rootOf(thread.id));
  }
  if (!matchedRoots.size) return [];
  return threads.filter(
    (thread) => !thread.isArchived && matchedRoots.has(rootOf(thread.id)),
  );
}

/**
 * Filters branch parent IDs down to those whose ancestor chain within
 * `groupIds` has no collapsed parent, in O(N) time with memoization.
 */
export function filterVisibleBranches<T extends TreeChat>(
  parents: readonly string[],
  groupIds: ReadonlySet<string>,
  threadsById: ReadonlyMap<string, T>,
  collapsedChats: ReadonlySet<string>,
): string[] {
  if (!parents.length || !collapsedChats.size) return [...parents];
  const memo = new Map<string, boolean>();
  const isVisible = (id: string): boolean => {
    const path: string[] = [];
    const seen = new Set<string>();
    let cur: string | null = id;
    let visible = true;
    while (cur && groupIds.has(cur) && !seen.has(cur)) {
      if (memo.has(cur)) {
        visible = memo.get(cur)!;
        break;
      }
      seen.add(cur);
      path.push(cur);
      const parent: string | null = threadsById.get(cur)?.parentThreadId ?? null;
      if (parent && groupIds.has(parent) && collapsedChats.has(parent)) {
        visible = false;
        break;
      }
      cur = parent;
    }
    for (const nodeId of path) memo.set(nodeId, visible);
    return visible;
  };
  return parents.filter(isVisible);
}
