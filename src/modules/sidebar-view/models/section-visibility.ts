import {
  collectFolderThreads,
  collectSubtreeFolderIds,
  displayProjectOf,
  getThreadActivity,
  isThreadBusy,
  placeOf,
  type ChatThread,
} from "../../../../chat-list";
import {
  folderKey,
  projectGroupKey,
  projectKey,
  type ItemStyles,
  type Prefs,
} from "../../../../preferences";

const DAY_MS = 24 * 60 * 60 * 1000;

export const RECENT_CHATS_LIMIT = 30;
export const RECENT_CHATS_GROUP_KEY = "__pf_recent_chats__";

export type SidebarViewMode = "tree" | "machines" | "chats";

export function resolveSidebarViewMode(
  view: Pick<Prefs["view"], "groupByMachine" | "showViewSwitcher" | "sidebarMode">,
): SidebarViewMode {
  if (view.showViewSwitcher && view.sidebarMode === "chats") return "chats";
  return view.groupByMachine ? "machines" : "tree";
}

export function viewPatchForMode(
  mode: SidebarViewMode,
): Partial<Pick<Prefs["view"], "groupByMachine" | "sidebarMode">> {
  if (mode === "chats") return { sidebarMode: "chats" };
  if (mode === "machines") return { sidebarMode: "tree", groupByMachine: true };
  return { sidebarMode: "tree", groupByMachine: false };
}

export interface SectionFolderRef {
  id: string;
  projectId: string;
  parentId: string | null;
}

export interface PartitionSectionsResult<TFolder extends SectionFolderRef> {
  visible: TFolder[];
  hidden: TFolder[];
  /** Number of sibling sections that fold away when collapsed. */
  hiddenCount: number;
}

/**
 * Splits sibling sections of one project or parent folder into visible and
 * folded inactive groups according to the inactivity-days, minimum-visible,
 * and visible-count settings.
 *
 * A section stays visible whenever its subtree contains the open chat, a
 * pinned/unread/waiting/working chat, or a folder explicitly kept visible.
 * When `minVisibleSections > 0`, inactivity never hides every sibling down to
 * zero: the most recently active sections/groups fill the floor up to that
 * count (capped by `sectionLimit` when set), while preserving sibling order.
 */
export function partitionVisibleSections<
  TFolder extends SectionFolderRef,
  TThread extends ChatThread,
>(
  children: readonly TFolder[],
  params: {
    allFolders: readonly SectionFolderRef[];
    bindings: Record<string, string>;
    places?: Record<string, string>;
    threads: readonly TThread[];
    activeThreadId?: string | null;
    expanded: boolean;
    sectionLimit: number;
    hideInactiveDays: number;
    minVisibleSections?: number;
    now?: number;
    forceVisibleIds?: ReadonlySet<string>;
  },
): PartitionSectionsResult<TFolder> {
  const {
    allFolders,
    bindings,
    places,
    threads,
    activeThreadId,
    expanded,
    sectionLimit,
    hideInactiveDays,
    minVisibleSections = 0,
    now = Date.now(),
    forceVisibleIds,
  } = params;

  const limit = sectionLimit > 0 ? sectionLimit : 0;
  const maxAgeMs = hideInactiveDays > 0 ? hideInactiveDays * DAY_MS : 0;
  const requestedMin = minVisibleSections > 0 ? minVisibleSections : 0;
  const minVisible = limit > 0 ? Math.min(requestedMin, limit) : requestedMin;

  if (children.length === 0 || (limit === 0 && maxAgeMs === 0)) {
    return { visible: [...children], hidden: [], hiddenCount: 0 };
  }

  type EvaluatedSection = {
    child: TFolder;
    index: number;
    latestActivity: number;
    visible: boolean;
  };

  const evaluated: EvaluatedSection[] = [];
  let used = 0;

  for (let index = 0; index < children.length; index += 1) {
    const child = children[index]!;
    const subtreeIds =
      forceVisibleIds && forceVisibleIds.size > 0
        ? collectSubtreeFolderIds(child.id, child.projectId, allFolders)
        : null;
    const forced =
      subtreeIds !== null &&
      Array.from(subtreeIds).some((id) => forceVisibleIds!.has(id));

    const subtreeThreads = collectFolderThreads(
      child.id,
      child.projectId,
      allFolders,
      bindings,
      threads,
      places,
    ).filter((thread) => !thread.isArchived);

    const mustKeep =
      forced ||
      (Boolean(activeThreadId) &&
        subtreeThreads.some((thread) => thread.id === activeThreadId)) ||
      subtreeThreads.some(
        (thread) =>
          Boolean(thread.isPinned) ||
          Boolean(thread.isUnread) ||
          Boolean(thread.hasPendingInteraction) ||
          isThreadBusy(thread),
      );

    const latestActivity =
      subtreeThreads.length > 0
        ? Math.max(...subtreeThreads.map((thread) => getThreadActivity(thread)))
        : 0;

    const staleByAge =
      maxAgeMs > 0 && (latestActivity <= 0 || now - latestActivity > maxAgeMs);

    let visible = false;
    if (mustKeep) {
      used += 1;
      visible = true;
    } else if (!staleByAge && (limit === 0 || used < limit)) {
      used += 1;
      visible = true;
    }

    evaluated.push({ child, index, latestActivity, visible });
  }

  if (minVisible > 0 && used < minVisible) {
    const deficit = minVisible - used;
    const candidates = evaluated
      .filter((entry) => !entry.visible)
      .sort(
        (a, b) => b.latestActivity - a.latestActivity || a.index - b.index,
      );
    for (const candidate of candidates.slice(0, deficit)) {
      candidate.visible = true;
    }
  }

  const collapsedVisible: TFolder[] = [];
  const collapsedHidden: TFolder[] = [];
  for (const entry of evaluated) {
    if (entry.visible) {
      collapsedVisible.push(entry.child);
    } else {
      collapsedHidden.push(entry.child);
    }
  }

  if (expanded) {
    return {
      visible: [...children],
      hidden: [],
      hiddenCount: collapsedHidden.length,
    };
  }

  return {
    visible: collapsedVisible,
    hidden: collapsedHidden,
    hiddenCount: collapsedHidden.length,
  };
}

/**
 * Filters threads for the flat «Chats» view, excluding archived/internal-hidden
 * chats and respecting manually hidden projects, sections, and ancestor groups
 * unless «Show hidden» is turned on.
 */
export function filterVisibleRecentThreads<
  TThread extends ChatThread & { isHidden?: boolean },
>(
  threads: readonly TThread[],
  params: {
    folders: readonly SectionFolderRef[];
    bindings: Record<string, string>;
    places?: Record<string, string>;
    items: ItemStyles;
    showHidden: boolean;
    projectGroupMembers?: Readonly<Record<string, string>>;
  },
): TThread[] {
  const { folders, bindings, places, items, showHidden, projectGroupMembers } =
    params;
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));

  const isFolderChainHidden = (folderId: string | null): boolean => {
    const visited = new Set<string>();
    let current = folderId;
    while (current && !visited.has(current)) {
      visited.add(current);
      if (items[folderKey(current)]?.hidden === true) return true;
      current = folderById.get(current)?.parentId ?? null;
    }
    return false;
  };

  return threads.filter((thread) => {
    if (thread.isArchived || thread.isHidden) return false;
    if (showHidden) return true;
    const projectId = displayProjectOf(thread, folders, bindings, places);
    if (projectId && items[projectKey(projectId)]?.hidden === true) return false;
    const groupId = projectId ? projectGroupMembers?.[projectId] : undefined;
    if (groupId && items[projectGroupKey(groupId)]?.hidden === true) return false;
    const placed = placeOf(thread, bindings, places);
    if (isFolderChainHidden(placed)) return false;
    return true;
  });
}
