import { ancestors } from "../../project-groups/models/hierarchy";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import {
  collectSubtreeFolderIds,
  parseCollapseState,
  sortChats,
  type CollapseRecord,
} from "../../../../chat-list";
import { buildChatTree, visibleChatRows } from "../../../../chat-tree";
import { machineKey, type ItemStyles } from "../../../../preferences";
import type { Folder } from "../../../../server";
import { branchParentIds, filterVisibleBranches } from "../../chat-list";
import {
  groupRootsByMachine,
  projectMachineScopes,
  type MachineInfo,
  type MachineProjectScope,
} from "../../machine-groups";
import { isProjectGroupHidden, type ProjectGroup } from "../../project-groups";
import { isGroupFolder } from "../../tree-data";
import {
  RECENT_CHATS_GROUP_KEY,
  RECENT_CHATS_LIMIT,
  type SidebarViewMode,
} from "./section-visibility";

export const BULK_SNAPSHOT_KEY = "project-folders:bulk-collapse-snapshot";

/**
 * Collapse-record key for a folder node in the sidebar tree.
 *
 * In «Machines» mode (`hostScope` present), project roots and shared group
 * folders (`kind === "group"`) can appear under multiple machines, so their
 * collapse state is keyed by both folder ID and machine ID.
 */
export function folderCollapseKey(
  folder: Pick<Folder, "id" | "kind">,
  root: boolean,
  hostScope?: string,
): string {
  return hostScope && (root || isGroupFolder(folder))
    ? `${folder.id}@${hostScope}`
    : folder.id;
}

/**
 * Diff-based snapshot capturing only the entries changed by a bulk Collapse All
 * action in one view mode, so restoring it preserves any later edits made in
 * other views.
 */
export type BulkCollapseSnapshot = {
  /** Previous record (or null when unset) for each folder key folded by Collapse all. */
  prevFolders: Record<string, CollapseRecord | null>;
  /** Chat branch IDs that were open before Collapse all and folded by it. */
  collapsedChatIds: string[];
  /** Chat branch IDs removed from expandedBranches by Collapse all. */
  clearedExpandedBranchIds: string[];
  /** Group keys whose "Show all" flag was cleared by Collapse all. */
  clearedExpandedGroups: string[];
};

export type BulkSnapshots = Partial<
  Record<SidebarViewMode, BulkCollapseSnapshot>
>;

export function parseBulkSnapshots(raw: string | null): BulkSnapshots {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    const out: BulkSnapshots = {};
    for (const key of ["tree", "machines", "chats"] as const) {
      const item = parsed[key];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const prevFolders: Record<string, CollapseRecord | null> = {};
      if (
        obj.prevFolders &&
        typeof obj.prevFolders === "object" &&
        !Array.isArray(obj.prevFolders)
      ) {
        const rawEntries = obj.prevFolders as Record<string, unknown>;
        const nonNullEntries: Record<string, unknown> = {};
        for (const [id, val] of Object.entries(rawEntries)) {
          if (val === null) prevFolders[id] = null;
          else nonNullEntries[id] = val;
        }
        const parsedRecords = parseCollapseState(
          JSON.stringify(nonNullEntries),
        );
        for (const [id, rec] of Object.entries(parsedRecords)) {
          prevFolders[id] = rec;
        }
      }
      const collapsedChatIds = Array.isArray(obj.collapsedChatIds)
        ? obj.collapsedChatIds.filter((v): v is string => typeof v === "string")
        : [];
      const clearedExpandedBranchIds = Array.isArray(
        obj.clearedExpandedBranchIds,
      )
        ? obj.clearedExpandedBranchIds.filter(
            (v): v is string => typeof v === "string",
          )
        : [];
      const clearedExpandedGroups = Array.isArray(obj.clearedExpandedGroups)
        ? obj.clearedExpandedGroups.filter(
            (v): v is string => typeof v === "string",
          )
        : [];
      if (
        Object.keys(prevFolders).length > 0 ||
        collapsedChatIds.length > 0 ||
        clearedExpandedBranchIds.length > 0 ||
        clearedExpandedGroups.length > 0
      ) {
        out[key] = {
          prevFolders,
          collapsedChatIds,
          clearedExpandedBranchIds,
          clearedExpandedGroups,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeBulkSnapshots(snapshots: BulkSnapshots): string | null {
  return Object.keys(snapshots).length > 0 ? JSON.stringify(snapshots) : null;
}

function snapshotIsEmpty(snap: BulkCollapseSnapshot): boolean {
  return (
    Object.keys(snap.prevFolders).length === 0 &&
    snap.collapsedChatIds.length === 0 &&
    snap.clearedExpandedBranchIds.length === 0 &&
    snap.clearedExpandedGroups.length === 0
  );
}

/**
 * Reconciles saved snapshots in other view modes whenever folders, chat
 * branches, or expanded-group flags are modified by manual or bulk actions.
 * Optionally drops the active mode's snapshot as well.
 */
function reconcileSnapshots(
  snapshots: BulkSnapshots,
  activeMode: SidebarViewMode,
  opts: {
    clearActive?: boolean;
    folderIds?: ReadonlySet<string>;
    chatIds?: ReadonlySet<string>;
    expandedGroupKeys?: ReadonlySet<string>;
  },
): BulkSnapshots {
  const { clearActive = false, folderIds, chatIds, expandedGroupKeys } = opts;
  const hasFolders = Boolean(folderIds && folderIds.size > 0);
  const hasChats = Boolean(chatIds && chatIds.size > 0);
  const hasExpanded = Boolean(expandedGroupKeys && expandedGroupKeys.size > 0);

  let changed = false;
  const next: BulkSnapshots = {};
  for (const [mode, snap] of Object.entries(snapshots) as [
    SidebarViewMode,
    BulkCollapseSnapshot | undefined,
  ][]) {
    if (!snap) continue;
    if (mode === activeMode) {
      if (clearActive) {
        changed = true;
      } else {
        next[mode] = snap;
      }
      continue;
    }

    let snapChanged = false;
    let prevFolders = snap.prevFolders;
    if (hasFolders && Object.keys(snap.prevFolders).length > 0) {
      const filtered: Record<string, CollapseRecord | null> = {};
      for (const [id, rec] of Object.entries(snap.prevFolders)) {
        if (folderIds!.has(id)) snapChanged = true;
        else filtered[id] = rec;
      }
      if (snapChanged) prevFolders = filtered;
    }

    let collapsedChatIds = snap.collapsedChatIds;
    let clearedExpandedBranchIds = snap.clearedExpandedBranchIds;
    if (hasChats) {
      const nextCollapsed = snap.collapsedChatIds.filter(
        (id) => !chatIds!.has(id),
      );
      const nextClearedBranches = snap.clearedExpandedBranchIds.filter(
        (id) => !chatIds!.has(id),
      );
      if (nextCollapsed.length !== snap.collapsedChatIds.length) {
        collapsedChatIds = nextCollapsed;
        snapChanged = true;
      }
      if (nextClearedBranches.length !== snap.clearedExpandedBranchIds.length) {
        clearedExpandedBranchIds = nextClearedBranches;
        snapChanged = true;
      }
    }

    let clearedExpandedGroups = snap.clearedExpandedGroups;
    if (hasExpanded && snap.clearedExpandedGroups.length > 0) {
      const nextClearedGroups = snap.clearedExpandedGroups.filter(
        (key) => !expandedGroupKeys!.has(key),
      );
      if (nextClearedGroups.length !== snap.clearedExpandedGroups.length) {
        clearedExpandedGroups = nextClearedGroups;
        snapChanged = true;
      }
    }

    const updated: BulkCollapseSnapshot = snapChanged
      ? {
          prevFolders,
          collapsedChatIds,
          clearedExpandedBranchIds,
          clearedExpandedGroups,
        }
      : snap;
    if (snapChanged) changed = true;
    if (!snapshotIsEmpty(updated)) next[mode] = updated;
    else changed = true;
  }
  return changed ? next : snapshots;
}

/**
 * Removes manually edited folder keys from snapshots in other views and clears
 * the active mode's snapshot so later manual edits are never overwritten.
 */
export function pruneSnapshotsAfterFolderEdit(
  snapshots: BulkSnapshots,
  activeMode: SidebarViewMode,
  folderIds: readonly string[],
): BulkSnapshots {
  return reconcileSnapshots(snapshots, activeMode, {
    clearActive: true,
    folderIds: new Set(folderIds),
  });
}

/**
 * Removes manually edited chat branch IDs from snapshots in other views and
 * clears the active mode's snapshot so later manual edits are preserved.
 */
export function pruneSnapshotsAfterChatEdit(
  snapshots: BulkSnapshots,
  activeMode: SidebarViewMode,
  chatIds: readonly string[],
): BulkSnapshots {
  return reconcileSnapshots(snapshots, activeMode, {
    clearActive: true,
    chatIds: new Set(chatIds),
  });
}

export type BulkFolderTarget = {
  id: string;
  closed: boolean;
  rendered: boolean;
};

export function applyBulkCollapse(params: {
  mode: SidebarViewMode;
  folderTargets: readonly BulkFolderTarget[];
  chatBranchIds: readonly string[];
  collapseRecords: Readonly<Record<string, CollapseRecord>>;
  collapsedChats: ReadonlySet<string>;
  expandedBranches: ReadonlySet<string>;
  expanded: Readonly<Record<string, boolean>>;
  bulkSnapshots: BulkSnapshots;
  now?: number;
}): {
  collapseRecords: Record<string, CollapseRecord>;
  collapsedChats: Set<string>;
  expandedBranches: Set<string>;
  expanded: Record<string, boolean>;
  bulkSnapshots: BulkSnapshots;
} {
  const {
    mode,
    folderTargets,
    chatBranchIds,
    collapseRecords,
    collapsedChats,
    expandedBranches,
    expanded,
    bulkSnapshots,
    now = Date.now(),
  } = params;

  const prevFolders: Record<string, CollapseRecord | null> = {};
  const nextCollapseRecords: Record<string, CollapseRecord> = {
    ...collapseRecords,
  };
  const dropExpanded = new Set<string>();
  for (const target of folderTargets) {
    if (!target.closed) {
      prevFolders[target.id] = collapseRecords[target.id] ?? null;
      nextCollapseRecords[target.id] = { collapsed: true, at: now };
    }
    dropExpanded.add(target.id);
  }

  const clearedExpandedGroups: string[] = [];
  const nextExpanded: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(expanded)) {
    if (dropExpanded.has(k) && v) {
      clearedExpandedGroups.push(k);
    } else {
      nextExpanded[k] = v;
    }
  }

  const collapsedChatIds: string[] = [];
  const nextCollapsedChats = new Set(collapsedChats);
  for (const id of chatBranchIds) {
    if (!nextCollapsedChats.has(id)) {
      collapsedChatIds.push(id);
      nextCollapsedChats.add(id);
    }
  }

  const clearedExpandedBranchIds: string[] = [];
  const nextExpandedBranches = new Set(expandedBranches);
  for (const id of chatBranchIds) {
    if (nextExpandedBranches.delete(id)) {
      clearedExpandedBranchIds.push(id);
    }
  }

  const reconciled = reconcileSnapshots(bulkSnapshots, mode, {
    clearActive: true,
    // A later collapse owns already-folded targets too; only undo is diff-based.
    folderIds: dropExpanded,
    chatIds: new Set(chatBranchIds),
    expandedGroupKeys: dropExpanded,
  });

  const snapshot: BulkCollapseSnapshot = {
    prevFolders,
    collapsedChatIds,
    clearedExpandedBranchIds,
    clearedExpandedGroups,
  };
  const nextSnapshots: BulkSnapshots = { ...reconciled };
  if (!snapshotIsEmpty(snapshot)) nextSnapshots[mode] = snapshot;
  else delete nextSnapshots[mode];

  return {
    collapseRecords: nextCollapseRecords,
    collapsedChats: nextCollapsedChats,
    expandedBranches: nextExpandedBranches,
    expanded: nextExpanded,
    bulkSnapshots: nextSnapshots,
  };
}

export function applyBulkRestoreOrExpand(params: {
  mode: SidebarViewMode;
  folderTargets: readonly BulkFolderTarget[];
  /** Full chat branch IDs in the active view's tree (including nested folded branches). */
  expandChatBranchIds: readonly string[];
  collapseRecords: Readonly<Record<string, CollapseRecord>>;
  collapsedChats: ReadonlySet<string>;
  expandedBranches: ReadonlySet<string>;
  expanded: Readonly<Record<string, boolean>>;
  bulkSnapshots: BulkSnapshots;
  now?: number;
}): {
  collapseRecords: Record<string, CollapseRecord>;
  collapsedChats: Set<string>;
  expandedBranches: Set<string>;
  expanded: Record<string, boolean>;
  bulkSnapshots: BulkSnapshots;
} {
  const {
    mode,
    folderTargets,
    expandChatBranchIds,
    collapseRecords,
    collapsedChats,
    expandedBranches,
    expanded,
    bulkSnapshots,
    now = Date.now(),
  } = params;

  const snapshot = bulkSnapshots[mode];
  if (snapshot) {
    const nextCollapseRecords: Record<string, CollapseRecord> = {
      ...collapseRecords,
    };
    for (const [id, prev] of Object.entries(snapshot.prevFolders)) {
      if (prev === null) {
        delete nextCollapseRecords[id];
      } else if (!prev.collapsed) {
        nextCollapseRecords[id] = { collapsed: false, at: now };
      } else {
        nextCollapseRecords[id] = prev;
      }
    }

    const nextCollapsedChats = new Set(collapsedChats);
    for (const id of snapshot.collapsedChatIds) {
      nextCollapsedChats.delete(id);
    }

    const nextExpandedBranches = new Set(expandedBranches);
    for (const id of snapshot.clearedExpandedBranchIds) {
      nextExpandedBranches.add(id);
    }

    const nextExpanded: Record<string, boolean> = { ...expanded };
    for (const groupKey of snapshot.clearedExpandedGroups) {
      nextExpanded[groupKey] = true;
    }

    const nextSnapshots = reconcileSnapshots(bulkSnapshots, mode, {
      clearActive: true,
      folderIds: new Set(Object.keys(snapshot.prevFolders)),
      chatIds: new Set([
        ...snapshot.collapsedChatIds,
        ...snapshot.clearedExpandedBranchIds,
      ]),
      expandedGroupKeys: new Set(snapshot.clearedExpandedGroups),
    });

    return {
      collapseRecords: nextCollapseRecords,
      collapsedChats: nextCollapsedChats,
      expandedBranches: nextExpandedBranches,
      expanded: nextExpanded,
      bulkSnapshots: nextSnapshots,
    };
  }

  const changedFolderIds = new Set<string>();
  const nextCollapseRecords: Record<string, CollapseRecord> = {
    ...collapseRecords,
  };
  for (const target of folderTargets) {
    if (target.closed || collapseRecords[target.id]?.collapsed) {
      changedFolderIds.add(target.id);
    }
    nextCollapseRecords[target.id] = { collapsed: false, at: now };
  }

  const nextCollapsedChats = new Set(collapsedChats);
  const nextExpandedBranches = new Set(expandedBranches);
  for (const id of expandChatBranchIds) {
    nextCollapsedChats.delete(id);
    nextExpandedBranches.add(id);
  }

  const nextSnapshots = reconcileSnapshots(bulkSnapshots, mode, {
    clearActive: false,
    folderIds: changedFolderIds,
    chatIds: new Set(expandChatBranchIds),
  });

  return {
    collapseRecords: nextCollapseRecords,
    collapsedChats: nextCollapsedChats,
    expandedBranches: nextExpandedBranches,
    expanded: { ...expanded },
    bulkSnapshots: nextSnapshots,
  };
}

/**
 * Computes the folder keys and chat branch IDs controlled by the context-menu
 * «Expand branch» / «Collapse branch» actions for one folder or project copy.
 *
 * When `hostScope` is active (Machines view), strictly uses that machine copy's
 * scoped folders and threads and keys shared group folders by machine so
 * folding one copy never affects another copy.
 */
export function computeSubtreeCollapseTargets(params: {
  folder: Folder;
  root: boolean;
  hostScope?: string;
  nodeKey: string;
  folderClosed: boolean;
  filtering: boolean;
  scopedFolders: readonly Folder[];
  scopedThreads: readonly PluginSidebarThread[];
  visibleFolders: readonly Folder[];
  isFolderVisible: (f: Folder) => boolean;
  closedById: ReadonlyMap<string, boolean>;
  branchParentsByGroup: ReadonlyMap<string, readonly string[]>;
  expandedBranches: ReadonlySet<string>;
  displayProject: (t: PluginSidebarThread) => string | null;
  place: (t: PluginSidebarThread) => string | null;
}): {
  folderIds: string[];
  chatBranchIds: string[];
  canCollapseBranch: boolean;
  canExpandBranch: boolean;
} {
  const {
    folder: f,
    root,
    hostScope,
    nodeKey,
    folderClosed,
    filtering,
    scopedFolders,
    scopedThreads,
    visibleFolders,
    isFolderVisible,
    closedById,
    branchParentsByGroup,
    expandedBranches,
    displayProject,
    place,
  } = params;

  if (filtering) {
    return {
      folderIds: [],
      chatBranchIds: [],
      canCollapseBranch: false,
      canExpandBranch: false,
    };
  }

  const sourceFolders = hostScope
    ? scopedFolders.filter(isFolderVisible)
    : visibleFolders;

  const subtreeFolders = root
    ? [f, ...sourceFolders.filter((c) => c.projectId === f.projectId)]
    : (() => {
        const subIds = collectSubtreeFolderIds(
          f.id,
          f.projectId,
          sourceFolders,
        );
        return sourceFolders.filter(
          (c) => c.projectId === f.projectId && subIds.has(c.id),
        );
      })();

  const folderStates = subtreeFolders.map((c) => {
    const isRootNode = root && c.id === f.id;
    const id = isRootNode
      ? nodeKey
      : folderCollapseKey(c, false, hostScope);
    return { id, closed: !!closedById.get(id) };
  });

  const chatBranchIds = (() => {
    const ids = new Set<string>();
    if (hostScope) {
      // Strictly use this machine copy's scoped threads, grouped by folder.
      for (const c of subtreeFolders) {
        const isRootCopy = root && c.id === f.id;
        const groupThreads = scopedThreads.filter(
          (t) =>
            displayProject(t) === f.projectId &&
            (isRootCopy ? !place(t) : place(t) === c.id),
        );
        for (const id of branchParentIds(groupThreads)) ids.add(id);
      }
    } else {
      for (const c of subtreeFolders) {
        const key =
          root && c.id === f.id ? `root:${f.projectId}` : `folder:${c.id}`;
        for (const id of branchParentsByGroup.get(key) ?? []) ids.add(id);
      }
    }
    return [...ids];
  })();

  const hasSubtreeBulk = subtreeFolders.length > 1 || chatBranchIds.length > 0;
  return {
    folderIds: folderStates.map((x) => x.id),
    chatBranchIds,
    // Do not offer "Collapse branch" on an already-collapsed folder.
    canCollapseBranch: hasSubtreeBulk && !folderClosed,
    canExpandBranch:
      hasSubtreeBulk &&
      (folderStates.some((x) => x.closed) ||
        chatBranchIds.some((id) => !expandedBranches.has(id))),
  };
}

/**
 * Computes all folder/thread bulk-collapse targets and button state for the
 * active sidebar view mode (`tree`, `machines`, or `chats`).
 */
export function computeSidebarBulkState(params: {
  mode: SidebarViewMode;
  filtering: boolean;
  showHidden: boolean;
  language: string;
  activeThreadId: string | null;
  threads: readonly PluginSidebarThread[];
  threadsById: ReadonlyMap<string, PluginSidebarThread>;
  viewListed: readonly PluginSidebarThread[];
  allVisibleRoots: readonly Folder[];
  visibleRoots: readonly Folder[];
  visibleFolders: readonly Folder[];
  folders: readonly Folder[];
  bindings: Record<string, string>;
  places?: Record<string, string>;
  folderById: ReadonlyMap<string, Folder>;
  rootByProject: ReadonlyMap<string, Folder>;
  otherProjects: readonly { id: string; isPersonal?: boolean }[];
  otherProjectIds: ReadonlySet<string>;
  unplacedBucketThreads: readonly PluginSidebarThread[];
  partitionedGroups: {
    grouped: readonly { group: ProjectGroup; roots: readonly Folder[] }[];
    ungrouped: readonly Folder[];
  } | null;
  projectGroupMembers: Readonly<Record<string, string>>;
  machines: readonly MachineInfo[];
  machineOrder: readonly string[];
  items: ItemStyles;
  collapsedChats: ReadonlySet<string>;
  expandedBranches: ReadonlySet<string>;
  expanded: Readonly<Record<string, boolean>>;
  isClosed: (
    f: Folder,
    root: boolean,
    recordKey?: string,
    scopedFolders?: Folder[],
    scopedThreads?: PluginSidebarThread[],
  ) => boolean;
  isProjectClosed: (id: string) => boolean;
  displayProject: (t: PluginSidebarThread) => string | null;
  place: (t: PluginSidebarThread) => string | null;
}): {
  closedById: Map<string, boolean>;
  branchParentsByGroup: Map<string, string[]>;
  folderTargets: BulkFolderTarget[];
  chatBranchIds: string[];
  hasBulkTargets: boolean;
  canCollapseAll: boolean;
} {
  const {
    mode,
    filtering,
    showHidden,
    language,
    activeThreadId,
    threads,
    threadsById,
    viewListed,
    allVisibleRoots,
    visibleRoots,
    visibleFolders,
    folders,
    bindings,
    places,
    folderById,
    rootByProject,
    otherProjects,
    otherProjectIds,
    unplacedBucketThreads,
    partitionedGroups,
    projectGroupMembers,
    machines,
    machineOrder,
    items,
    collapsedChats,
    expandedBranches,
    expanded,
    isClosed,
    isProjectClosed,
    displayProject,
    place,
  } = params;

  const chatsView = mode === "chats";
  const machinesView = mode === "machines";

  const visibleMachineGroups = machinesView
    ? groupRootsByMachine(allVisibleRoots, machines, machineOrder).filter(
        (m) => showHidden || items[machineKey(m.id)]?.hidden !== true,
      )
    : [];
  const visibleMachineIds = new Set(visibleMachineGroups.map((m) => m.id));
  const visibleMachineRoots = machinesView
    ? allVisibleRoots.filter((r) => visibleMachineIds.has(r.hostId))
    : [];
  const machineScopesByProjectHost = new Map<
    string,
    MachineProjectScope<Folder, PluginSidebarThread>
  >();
  const machineFolderOwners = new Map<string, string[]>();
  const machineVisibleFolderIds = new Set<string>();
  const machineVisibleThreadIds = new Set<string>();
  if (machinesView) {
    const rootsByProject = new Map<string, Folder[]>();
    for (const r of allVisibleRoots) {
      const list = rootsByProject.get(r.projectId);
      if (list) list.push(r);
      else rootsByProject.set(r.projectId, [r]);
    }
    for (const [projectId, projectRoots] of rootsByProject) {
      const scopes = projectMachineScopes({
        projectId,
        projectRoots,
        folders,
        bindings,
        places,
        threads,
      });
      for (const [hostId, scope] of scopes) {
        if (!visibleMachineIds.has(hostId)) continue;
        machineScopesByProjectHost.set(`${projectId}@${hostId}`, scope);
        for (const f of scope.folders) {
          machineVisibleFolderIds.add(f.id);
          const hosts = machineFolderOwners.get(f.id);
          if (hosts) hosts.push(hostId);
          else machineFolderOwners.set(f.id, [hostId]);
        }
        for (const t of scope.threads) {
          machineVisibleThreadIds.add(t.id);
        }
      }
    }
  }

  // In Machines mode, both machine-scoped project folders and folders under
  // rendered rootless projects (`otherProjects`) participate in bulk actions.
  const machineVisibleFolders = machinesView
    ? visibleFolders.filter((f) => machineVisibleFolderIds.has(f.id))
    : [];
  const rootlessVisibleFolders = machinesView
    ? visibleFolders.filter((f) => otherProjectIds.has(f.projectId))
    : [];
  const activeVisibleFolders = machinesView
    ? [...machineVisibleFolders, ...rootlessVisibleFolders]
    : visibleFolders;

  const closedById = new Map<string, boolean>();
  if (!chatsView && !filtering) {
    if (machinesView) {
      for (const m of visibleMachineGroups) {
        const mKey = `machine:${m.id}`;
        closedById.set(mKey, isProjectClosed(mKey));
      }
      for (const r of visibleMachineRoots) {
        const rKey = folderCollapseKey(r, true, r.hostId);
        const scope = machineScopesByProjectHost.get(
          `${r.projectId}@${r.hostId}`,
        );
        closedById.set(
          rKey,
          isClosed(r, true, rKey, scope?.folders, scope?.threads),
        );
      }
      for (const f of machineVisibleFolders) {
        const owners = machineFolderOwners.get(f.id) ?? [];
        if (isGroupFolder(f)) {
          for (const hostId of owners) {
            const fKey = folderCollapseKey(f, false, hostId);
            const scope = machineScopesByProjectHost.get(
              `${f.projectId}@${hostId}`,
            );
            closedById.set(
              fKey,
              isClosed(f, false, fKey, scope?.folders, scope?.threads),
            );
          }
        } else {
          const hostId = owners[0];
          const scope = hostId
            ? machineScopesByProjectHost.get(`${f.projectId}@${hostId}`)
            : undefined;
          closedById.set(
            f.id,
            isClosed(f, false, f.id, scope?.folders, scope?.threads),
          );
        }
      }
      for (const f of rootlessVisibleFolders) {
        closedById.set(f.id, isClosed(f, false));
      }
    } else {
      for (const { group } of partitionedGroups?.grouped ?? []) {
        if (!showHidden && isProjectGroupHidden(group.id, items)) continue;
        const gKey = `pg:${group.id}`;
        closedById.set(gKey, isProjectClosed(gKey));
      }
      for (const r of visibleRoots) closedById.set(r.id, isClosed(r, true));
      for (const f of visibleFolders) closedById.set(f.id, isClosed(f, false));
    }
    for (const p of otherProjects) closedById.set(p.id, isProjectClosed(p.id));
  }

  const groups = partitionedGroups?.grouped.map(b=>b.group) ?? [];
  const closedAncestor = (id:string) => ancestors(groups,id).find(g=>closedById.get(`pg:${g.id}`));
  const groupKeyForProject = (projectId: string): string | null => {
    if (machinesView) return null;
    const gId = projectGroupMembers[projectId];
    return gId ? `pg:${closedAncestor(gId)?.id ?? gId}` : null;
  };

  const isFolderChainOpen = (f: Folder, hostScope?: string): boolean => {
    const seen = new Set<string>();
    let cur = f.parentId ? folderById.get(f.parentId) : undefined;
    while (cur && !seen.has(cur.id)) {
      const curKey = folderCollapseKey(cur, false, hostScope);
      if (closedById.get(curKey)) return false;
      seen.add(cur.id);
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return true;
  };

  const isAncestorsOpenOnHost = (f: Folder, hostId: string): boolean => {
    if (closedById.get(`machine:${hostId}`)) return false;
    const root = visibleMachineRoots.find(
      (r) => r.projectId === f.projectId && r.hostId === hostId,
    );
    if (root && closedById.get(folderCollapseKey(root, true, hostId)))
      return false;
    return isFolderChainOpen(f, hostId);
  };

  const isRootlessAncestorsOpen = (f: Folder): boolean => {
    if (closedById.get(f.projectId)) return false;
    return isFolderChainOpen(f);
  };

  const isTreeAncestorsOpen = (f: Folder): boolean => {
    const gKey = groupKeyForProject(f.projectId);
    if (gKey && closedById.get(gKey)) return false;
    const root = rootByProject.get(f.projectId);
    if (root && closedById.get(root.id)) return false;
    if (
      !root &&
      otherProjectIds.has(f.projectId) &&
      closedById.get(f.projectId)
    )
      return false;
    return isFolderChainOpen(f);
  };

  const threadsByGroup = new Map<string, PluginSidebarThread[]>();
  if (!chatsView) {
    for (const c of threads) {
      const proj = displayProject(c) || "";
      if (
        machinesView &&
        !otherProjectIds.has(proj) &&
        proj !== "" &&
        !machineVisibleThreadIds.has(c.id)
      ) {
        continue;
      }
      const p = place(c);
      const validFolder = Boolean(p) && folderById.has(p!);
      const key = validFolder
        ? `folder:${p}`
        : otherProjectIds.has(proj)
          ? `other:${proj}`
          : `root:${proj}`;
      const list = threadsByGroup.get(key);
      if (list) list.push(c);
      else threadsByGroup.set(key, [c]);
    }
  }
  const branchParentsByGroup = new Map<string, string[]>();
  for (const [key, list] of threadsByGroup) {
    const ids = branchParentIds(list);
    if (ids.length) branchParentsByGroup.set(key, ids);
  }

  const recentChatsShown = chatsView
    ? visibleChatRows(
        buildChatTree(
          sortChats(viewListed, "activity", language),
          "activity",
          "recent-first",
        ),
        {
          limit: RECENT_CHATS_LIMIT,
          hideIdleMs: 0,
          activeThreadId,
          collapsed: collapsedChats,
          expandedBranches,
          expanded: !!expanded[RECENT_CHATS_GROUP_KEY],
        },
      )
    : null;

  const machineFolderTargets: BulkFolderTarget[] = machinesView
    ? [
        ...machineVisibleFolders.flatMap((f): BulkFolderTarget[] => {
          const owners = machineFolderOwners.get(f.id) ?? [];
          if (isGroupFolder(f)) {
            return owners.map((hostId) => {
              const id = folderCollapseKey(f, false, hostId);
              return {
                id,
                closed: !!closedById.get(id),
                rendered: isAncestorsOpenOnHost(f, hostId),
              };
            });
          }
          const rendered = owners.some((hostId) =>
            isAncestorsOpenOnHost(f, hostId),
          );
          return [{ id: f.id, closed: !!closedById.get(f.id), rendered }];
        }),
        ...rootlessVisibleFolders.map((f) => ({
          id: f.id,
          closed: !!closedById.get(f.id),
          rendered: isRootlessAncestorsOpen(f),
        })),
      ]
    : visibleFolders.map((f) => ({
        id: f.id,
        closed: !!closedById.get(f.id),
        rendered: isTreeAncestorsOpen(f),
      }));

  const folderTargets: BulkFolderTarget[] =
    chatsView || filtering
      ? []
      : [
          ...(machinesView
            ? [
                ...visibleMachineGroups.map((m) => {
                  const id = `machine:${m.id}`;
                  return { id, closed: !!closedById.get(id), rendered: true };
                }),
                ...visibleMachineRoots.map((r) => {
                  const id = folderCollapseKey(r, true, r.hostId);
                  return {
                    id,
                    closed: !!closedById.get(id),
                    rendered: !closedById.get(`machine:${r.hostId}`),
                  };
                }),
              ]
            : [
                ...(partitionedGroups?.grouped ?? [])
                  .filter(
                    ({ group }) =>
                      showHidden || !isProjectGroupHidden(group.id, items),
                  )
                  .map(({ group }) => {
                    const id = `pg:${group.id}`;
                    return { id, closed: !!closedById.get(id), rendered: !group.parentId || !closedAncestor(group.parentId) };
                  }),
                ...visibleRoots.map((f) => {
                  const gKey = groupKeyForProject(f.projectId);
                  return {
                    id: f.id,
                    closed: !!closedById.get(f.id),
                    rendered: !gKey || !closedById.get(gKey),
                  };
                }),
              ]),
          ...machineFolderTargets,
          ...otherProjects.map((p) => ({
            id: p.id,
            closed: !!closedById.get(p.id),
            rendered: true,
          })),
          ...(unplacedBucketThreads.length > 0
            ? [
                {
                  id: "__pf_unplaced__",
                  closed: isProjectClosed("__pf_unplaced__"),
                  rendered: true,
                },
              ]
            : []),
        ];

  // Full tree branch parents for bulk collapse/expand actions (including nested
  // child branches currently hidden under a folded parent).
  const chatBranchIds = (() => {
    if (chatsView) return branchParentIds(viewListed);
    const ids = new Set<string>();
    const activeRoots = machinesView ? visibleMachineRoots : visibleRoots;
    for (const r of activeRoots) {
      for (const id of branchParentsByGroup.get(`root:${r.projectId}`) ?? [])
        ids.add(id);
    }
    for (const f of activeVisibleFolders) {
      for (const id of branchParentsByGroup.get(`folder:${f.id}`) ?? [])
        ids.add(id);
    }
    for (const p of otherProjects) {
      for (const id of branchParentsByGroup.get(`other:${p.id}`) ?? [])
        ids.add(id);
    }
    for (const id of branchParentIds(unplacedBucketThreads)) ids.add(id);
    return [...ids];
  })();

  const foldedBranchIds = new Set(
    chatBranchIds.filter((id) => !expandedBranches.has(id) || collapsedChats.has(id)),
  );

  const visibleThreadBranchIds = (() => {
    if (chatsView || filtering) return [];
    const ids = new Set<string>();
    const addVisibleFromThreads = (list: readonly PluginSidebarThread[]) => {
      const parents = branchParentIds(list);
      if (!parents.length) return;
      const groupIds = new Set(
        list.filter((c) => !c.isArchived).map((c) => c.id),
      );
      for (const id of filterVisibleBranches(
        parents,
        groupIds,
        threadsById,
        foldedBranchIds,
      ))
        ids.add(id);
    };
    const addVisibleFromGroup = (key: string) => {
      const parents = branchParentsByGroup.get(key);
      if (!parents?.length) return;
      const groupIds = new Set(
        (threadsByGroup.get(key) ?? [])
          .filter((c) => !c.isArchived)
          .map((c) => c.id),
      );
      for (const id of filterVisibleBranches(
        parents,
        groupIds,
        threadsById,
        foldedBranchIds,
      ))
        ids.add(id);
    };
    if (machinesView) {
      for (const r of visibleMachineRoots) {
        const rClosed =
          Boolean(closedById.get(`machine:${r.hostId}`)) ||
          Boolean(closedById.get(folderCollapseKey(r, true, r.hostId)));
        if (!rClosed) {
          const scope = machineScopesByProjectHost.get(
            `${r.projectId}@${r.hostId}`,
          );
          if (scope) {
            addVisibleFromThreads(
              scope.threads.filter(
                (t) => displayProject(t) === r.projectId && !place(t),
              ),
            );
          }
        }
      }
      for (const f of machineVisibleFolders) {
        const owners = machineFolderOwners.get(f.id) ?? [];
        for (const hostId of owners) {
          const fKey = folderCollapseKey(f, false, hostId);
          if (!closedById.get(fKey) && isAncestorsOpenOnHost(f, hostId)) {
            const scope = machineScopesByProjectHost.get(
              `${f.projectId}@${hostId}`,
            );
            if (scope) {
              addVisibleFromThreads(
                scope.threads.filter(
                  (t) =>
                    displayProject(t) === f.projectId && place(t) === f.id,
                ),
              );
            }
          }
        }
      }
      for (const f of rootlessVisibleFolders) {
        if (!closedById.get(f.id) && isRootlessAncestorsOpen(f)) {
          addVisibleFromGroup(`folder:${f.id}`);
        }
      }
    } else {
      for (const r of visibleRoots) {
        const gKey = groupKeyForProject(r.projectId);
        const rClosed =
          (Boolean(gKey) && Boolean(closedById.get(gKey!))) ||
          Boolean(closedById.get(r.id));
        if (!rClosed) addVisibleFromGroup(`root:${r.projectId}`);
      }
      for (const f of visibleFolders) {
        if (!closedById.get(f.id) && isTreeAncestorsOpen(f))
          addVisibleFromGroup(`folder:${f.id}`);
      }
    }
    for (const p of otherProjects) {
      if (!closedById.get(p.id)) addVisibleFromGroup(`other:${p.id}`);
    }
    if (
      unplacedBucketThreads.length > 0 &&
      !isProjectClosed("__pf_unplaced__")
    ) {
      addVisibleFromThreads(unplacedBucketThreads);
    }
    return [...ids];
  })();

  const hasBulkTargets = chatsView
    ? chatBranchIds.length > 0
    : (machinesView ? visibleMachineRoots.length : visibleRoots.length) > 0 ||
      activeVisibleFolders.length > 0 ||
      otherProjects.length > 0 ||
      unplacedBucketThreads.length > 0 ||
      chatBranchIds.length > 0;

  const canCollapseAll = filtering
    ? true
    : chatsView
      ? (recentChatsShown?.rows.some(
          (r) => r.node.children.length > 0 && r.expanded,
        ) ?? false)
      : folderTargets.some((x) => x.rendered && !x.closed) ||
        visibleThreadBranchIds.some((id) => !foldedBranchIds.has(id));

  return {
    closedById,
    branchParentsByGroup,
    folderTargets,
    chatBranchIds,
    hasBulkTargets,
    canCollapseAll,
  };
}
