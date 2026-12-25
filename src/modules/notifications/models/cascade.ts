import {
  folderKey,
  projectGroupKey,
  projectKey,
  type FolderNotificationChoice,
  type ItemStyles,
  type NotificationLevel,
} from "../../../../preferences";

export interface FolderNodeRef {
  readonly id: string;
  readonly projectId: string;
  readonly parentId: string | null;
}

export interface NotificationTarget {
  readonly projectId: string;
  readonly folderId: string | null;
}

export interface ResolvedFolderNotification {
  /** Explicit rule stored on this project/section/group, or `"inherit"`. */
  readonly own: FolderNotificationChoice;
  /** Rule inherited from the nearest ancestor above this node, or `null`. */
  readonly inheritedFrom: NotificationLevel | null;
  /** Effective rule for chats in this node (`null` = BB's global default). */
  readonly effective: NotificationLevel | null;
  readonly source: "self" | "ancestor" | "none";
}

export type ThreadNotificationDecision =
  | { readonly action: "set"; readonly level: FolderNotificationChoice }
  | { readonly action: "preserve" }
  | { readonly action: "noop" };

/**
 * Resolves the effective notification rule for a top-level project group.
 */
export function resolveProjectGroupNotification(
  groupId: string,
  items: ItemStyles,
  groups: readonly { id: string; parentId?: string }[] = [],
): ResolvedFolderNotification {
  const ownLevel = items[projectGroupKey(groupId)]?.notifications;
  const byId = new Map(groups.map((group) => [group.id, group]));
  const seen = new Set([groupId]);
  let inheritedFrom: NotificationLevel | null = null;
  let parentId = byId.get(groupId)?.parentId;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const level = items[projectGroupKey(parentId)]?.notifications;
    if (level !== undefined) {
      inheritedFrom = level;
      break;
    }
    parentId = byId.get(parentId)?.parentId;
  }

  if (ownLevel !== undefined) {
    return {
      own: ownLevel,
      inheritedFrom,
      effective: ownLevel,
      source: "self",
    };
  }
  if (inheritedFrom !== null) {
    return {
      own: "inherit",
      inheritedFrom,
      effective: inheritedFrom,
      source: "ancestor",
    };
  }
  return {
    own: "inherit",
    inheritedFrom: null,
    effective: null,
    source: "none",
  };
}

/**
 * Resolves the effective notification rule for a project root (`folderId: null`)
 * or a section/group (`folderId: string`) by walking up the folder hierarchy to
 * the project root and (when assigned) its top-level project group.
 */
export function resolveFolderNotification(
  target: NotificationTarget,
  folders: readonly FolderNodeRef[],
  items: ItemStyles,
  projectGroupMembers?: Readonly<Record<string, string>>,
): ResolvedFolderNotification {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const ownLevel =
    target.folderId === null
      ? items[projectKey(target.projectId)]?.notifications
      : items[folderKey(target.folderId)]?.notifications;
  const projectGroupId = projectGroupMembers?.[target.projectId];
  const projectGroupLevel = projectGroupId
    ? (items[projectGroupKey(projectGroupId)]?.notifications ?? null)
    : null;

  let inheritedFrom: NotificationLevel | null = null;
  if (target.folderId !== null) {
    const visited = new Set<string>([target.folderId]);
    let cursor = byId.get(target.folderId)?.parentId ?? null;
    while (cursor !== null && !visited.has(cursor)) {
      visited.add(cursor);
      const ancestorLevel = items[folderKey(cursor)]?.notifications;
      if (ancestorLevel !== undefined) {
        inheritedFrom = ancestorLevel;
        break;
      }
      cursor = byId.get(cursor)?.parentId ?? null;
    }
    if (inheritedFrom === null) {
      inheritedFrom =
        items[projectKey(target.projectId)]?.notifications ?? projectGroupLevel;
    }
  } else {
    inheritedFrom = projectGroupLevel;
  }

  if (ownLevel !== undefined) {
    return {
      own: ownLevel,
      inheritedFrom,
      effective: ownLevel,
      source: "self",
    };
  }
  if (inheritedFrom !== null) {
    return {
      own: "inherit",
      inheritedFrom,
      effective: inheritedFrom,
      source: "ancestor",
    };
  }
  return {
    own: "inherit",
    inheritedFrom: null,
    effective: null,
    source: "none",
  };
}

/**
 * Collects every folder ID inside `target`'s subtree whose effective rule comes
 * from `target` (stopping at any descendant folder that sets its own explicit
 * `notifications` rule).
 *
 * When `target.folderId` is `null` (project root), the project root itself is
 * included implicitly by callers checking `folderId === null`, and this set
 * contains every descendant folder in the project without an overriding ancestor.
 */
export function collectCascadeSubtreeFolderIds(
  folders: readonly FolderNodeRef[],
  target: NotificationTarget,
  items: ItemStyles,
): Set<string> {
  const projectFolders = folders.filter(
    (folder) => folder.projectId === target.projectId,
  );
  const childrenByParent = new Map<string | null, FolderNodeRef[]>();
  for (const folder of projectFolders) {
    const list = childrenByParent.get(folder.parentId);
    if (list) list.push(folder);
    else childrenByParent.set(folder.parentId, [folder]);
  }

  const included = new Set<string>();
  const queue: (string | null)[] = [];
  if (target.folderId !== null) {
    included.add(target.folderId);
    queue.push(target.folderId);
  } else {
    queue.push(null);
  }

  const visited = new Set<string | null>(queue);
  while (queue.length > 0) {
    const parentId = queue.shift()!;
    for (const child of childrenByParent.get(parentId) ?? []) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      // Stop descending at any section/group that explicitly sets its own rule.
      if (items[folderKey(child.id)]?.notifications !== undefined) continue;
      included.add(child.id);
      queue.push(child.id);
    }
  }
  return included;
}

/**
 * Decides how to update one thread's `push-notifications` level while strictly
 * preserving any manual per-thread override set by the user.
 */
export function decideThreadNotificationUpdate(input: {
  readonly currentOwn: FolderNotificationChoice;
  readonly managedLevel: NotificationLevel | null;
  readonly desiredLevel: NotificationLevel | null;
}): ThreadNotificationDecision {
  const { currentOwn, managedLevel, desiredLevel } = input;
  const isManaged = managedLevel !== null && currentOwn === managedLevel;
  const isFollowingCascade = currentOwn === "inherit" || isManaged;

  if (!isFollowingCascade) {
    return { action: "preserve" };
  }

  const target: FolderNotificationChoice = desiredLevel ?? "inherit";
  if (currentOwn === target) {
    return { action: "noop" };
  }
  return { action: "set", level: target };
}

export interface CascadeThreadCandidate {
  readonly id: string;
  readonly projectId: string;
  readonly parentThreadId?: string | null;
  readonly archivedAt?: number | null;
}

/**
 * Filters active (non-archived) threads that belong to `target`'s effective
 * cascade scope. Child subthreads whose parent is in the same cascade scope are
 * omitted because BB's `push-notifications` applies `ancestorCap` automatically
 * for quieter levels and keeps BB's `childLevel` default for `"all"`.
 */
export function selectCascadeTargetThreads<T extends CascadeThreadCandidate>(
  threads: readonly T[],
  resolveFolderId: (thread: T) => string | null,
  target: NotificationTarget,
  subtreeFolderIds: ReadonlySet<string>,
): T[] {
  const inScope = new Set<string>();
  const candidates: T[] = [];
  for (const thread of threads) {
    if (thread.archivedAt != null) continue;
    if (thread.projectId !== target.projectId) continue;
    const folderId = resolveFolderId(thread);
    const matches =
      target.folderId === null
        ? folderId === null || subtreeFolderIds.has(folderId)
        : folderId !== null && subtreeFolderIds.has(folderId);
    if (!matches) continue;
    inScope.add(thread.id);
    candidates.push(thread);
  }
  return candidates.filter(
    (thread) =>
      !thread.parentThreadId || !inScope.has(thread.parentThreadId),
  );
}
