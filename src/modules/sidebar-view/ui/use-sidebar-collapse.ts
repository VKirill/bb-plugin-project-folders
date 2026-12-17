import { useState } from "react";
import { parseCollapseState, type CollapseRecord } from "../../../../chat-list";
import { parseCollapsedChats, parseExpandedChats } from "../../../../chat-tree";
import { pfDebug } from "../../../shared/ui/debug-log";
import {
  applyBulkCollapse,
  applyBulkRestoreOrExpand,
  BULK_SNAPSHOT_KEY,
  parseBulkSnapshots,
  pruneSnapshotsAfterChatEdit,
  pruneSnapshotsAfterFolderEdit,
  serializeBulkSnapshots,
  type BulkFolderTarget,
  type BulkSnapshots,
} from "../models/bulk-collapse";
import type { SidebarViewMode } from "../models/section-visibility";

const COLLAPSED_FOLDERS_KEY = "project-folders:collapsed";
const COLLAPSED_CHATS_KEY = "project-folders:collapsed-chats";
const EXPANDED_CHATS_KEY = "project-folders:expanded-chats";

function loadExpandedBranches(): Set<string> {
  try {
    return parseExpandedChats(localStorage.getItem(EXPANDED_CHATS_KEY));
  } catch {
    return new Set();
  }
}

function saveExpandedBranches(branches: ReadonlySet<string>) {
  try {
    localStorage.setItem(EXPANDED_CHATS_KEY, JSON.stringify([...branches]));
  } catch {
    // Keep the explicit expansion for this page when storage is blocked.
  }
}

function loadCollapseRecords(): Record<string, CollapseRecord> {
  try {
    return parseCollapseState(localStorage.getItem(COLLAPSED_FOLDERS_KEY));
  } catch {
    return {};
  }
}

function saveCollapseRecords(next: Record<string, CollapseRecord>): void {
  try {
    localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify(next));
  } catch {
    pfDebug("sidebar", "[FIX:pr35] folder folds kept in memory", {
      targets: Object.keys(next).length,
    });
  }
}

function loadCollapsedChats(): Set<string> {
  try {
    return parseCollapsedChats(localStorage.getItem(COLLAPSED_CHATS_KEY));
  } catch {
    return new Set();
  }
}

function saveCollapsedChats(next: Set<string>): void {
  try {
    localStorage.setItem(COLLAPSED_CHATS_KEY, JSON.stringify([...next]));
  } catch {
    // The fold only lasts for this page when storage is blocked.
  }
}

function loadBulkSnapshots(): BulkSnapshots {
  try {
    return parseBulkSnapshots(localStorage.getItem(BULK_SNAPSHOT_KEY));
  } catch {
    return {};
  }
}

function saveBulkSnapshots(next: BulkSnapshots): void {
  try {
    const serialized = serializeBulkSnapshots(next);
    if (serialized) localStorage.setItem(BULK_SNAPSHOT_KEY, serialized);
    else localStorage.removeItem(BULK_SNAPSHOT_KEY);
  } catch {
    pfDebug("sidebar", "[FIX:pr35] restore state kept in memory", {
      snapshots: Object.keys(next).length,
    });
  }
}

/**
 * Owns sidebar folder/chat collapse state, diff-based bulk-collapse snapshots,
 * and browser storage persistence so the entry component only wires up actions.
 */
export function useSidebarCollapse(activeViewMode: SidebarViewMode) {
  const [collapseRecords, setCollapseRecords] = useState<
    Record<string, CollapseRecord>
  >(loadCollapseRecords);
  const [collapsedChats, setCollapsedChats] =
    useState<Set<string>>(loadCollapsedChats);
  const [expandedBranches, setExpandedBranches] = useState<Set<string>>(
    loadExpandedBranches,
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [bulkSnapshots, setBulkSnapshots] =
    useState<BulkSnapshots>(loadBulkSnapshots);

  const [expandedSections, setExpandedSections] = useState<
    Record<string, boolean>
  >({});
  const chatsView = activeViewMode === "chats";

  const pruneFolderEdit = (folderIds: readonly string[]) => {
    setBulkSnapshots((old) => {
      const next = pruneSnapshotsAfterFolderEdit(
        old,
        activeViewMode,
        folderIds,
      );
      if (next !== old) saveBulkSnapshots(next);
      return next;
    });
  };

  const pruneChatEdit = (chatIds: readonly string[]) => {
    setBulkSnapshots((old) => {
      const next = pruneSnapshotsAfterChatEdit(old, activeViewMode, chatIds);
      if (next !== old) saveBulkSnapshots(next);
      return next;
    });
  };

  const setFoldersCollapsed = (ids: readonly string[], collapsed: boolean) => {
    if (!ids.length) return;
    const now = Date.now();
    setCollapseRecords((old) => {
      const next = { ...old };
      for (const id of ids) next[id] = { collapsed, at: now };
      saveCollapseRecords(next);
      return next;
    });
    if (collapsed) {
      const drop = new Set(ids);
      setExpanded((old) => {
        let changed = false;
        const next: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(old)) {
          if (drop.has(k)) changed = true;
          else next[k] = v;
        }
        return changed ? next : old;
      });
    }
  };

  const setChatBranchesCollapsed = (
    ids: readonly string[],
    collapsed: boolean,
  ) => {
    if (!ids.length) return;
    setExpandedBranches((old) => {
      const next = new Set(old);
      for (const id of ids) {
        if (collapsed) next.delete(id);
        else next.add(id);
      }
      saveExpandedBranches(next);
      return next;
    });
    setCollapsedChats((old) => {
      const next = new Set(old);
      for (const id of ids) {
        if (collapsed) next.add(id);
        else next.delete(id);
      }
      saveCollapsedChats(next);
      return next;
    });
  };

  const isProjectClosed = (id: string) => Boolean(collapseRecords[id]?.collapsed);

  const toggleFolder = (id: string, currentlyClosed: boolean) => {
    pruneFolderEdit([id]);
    setCollapseRecords((old) => {
      const next = {
        ...old,
        [id]: { collapsed: !currentlyClosed, at: Date.now() },
      };
      saveCollapseRecords(next);
      return next;
    });
  };

  const markFoldersOpen = (ids: readonly string[]) => {
    pfDebug("sidebar", "[FIX:pr35] reveal moved chats", { targets: ids.length });
    if (!ids.length) return;
    pruneFolderEdit(ids);
    setFoldersCollapsed(ids, false);
  };

  const expandSections = (ids: readonly string[]) => {
    pfDebug("sidebar", "[FIX:pr35] reveal created section", { targets: ids.length });
    if (!ids.length) return;
    setExpandedSections((old) => ({
      ...old,
      ...Object.fromEntries(ids.map((id) => [id, true])),
    }));
  };

  const toggleChatBranch = (id: string, open: boolean) => {
    pruneChatEdit([id]);
    setExpandedBranches((old) => {
      const next = new Set(old);
      if (open) next.delete(id);
      else next.add(id);
      saveExpandedBranches(next);
      return next;
    });
    setCollapsedChats((old) => {
      const next = new Set(old);
      if (open) next.add(id);
      else next.delete(id);
      saveCollapsedChats(next);
      return next;
    });
  };

  const revealChatAncestors = (above: readonly string[]) => {
    setExpandedBranches((old) => {
      if (above.every((id) => old.has(id))) return old;
      const next = new Set([...old, ...above]);
      saveExpandedBranches(next);
      return next;
    });
    setCollapsedChats((old) => {
      if (!above.some((a) => old.has(a))) return old;
      const next = new Set(old);
      for (const a of above) next.delete(a);
      saveCollapsedChats(next);
      return next;
    });
  };

  const collapseBranch = (
    folderIds: readonly string[],
    chatBranchIds: readonly string[],
  ) => {
    pruneFolderEdit(folderIds);
    pruneChatEdit(chatBranchIds);
    setFoldersCollapsed(folderIds, true);
    setChatBranchesCollapsed(chatBranchIds, true);
  };

  const expandBranch = (
    folderIds: readonly string[],
    chatBranchIds: readonly string[],
  ) => {
    pruneFolderEdit(folderIds);
    pruneChatEdit(chatBranchIds);
    setFoldersCollapsed(folderIds, false);
    setChatBranchesCollapsed(chatBranchIds, false);
  };

  const collapseAll = (targets: {
    folderTargets: readonly BulkFolderTarget[];
    chatBranchIds: readonly string[];
  }) => {
    const result = applyBulkCollapse({
      mode: activeViewMode,
      folderTargets: targets.folderTargets,
      chatBranchIds: targets.chatBranchIds,
      collapseRecords,
      collapsedChats,
      expandedBranches,
      expanded,
      bulkSnapshots,
    });
    pfDebug("sidebar", "[FIX:pr35] reconciled bulk collapse", {
      mode: activeViewMode,
      folders: targets.folderTargets.length,
      chatBranches: targets.chatBranchIds.length,
      restorable: Boolean(result.bulkSnapshots[activeViewMode]),
    });
    setBulkSnapshots(result.bulkSnapshots);
    saveBulkSnapshots(result.bulkSnapshots);
    if (!chatsView) {
      setCollapseRecords(result.collapseRecords);
      saveCollapseRecords(result.collapseRecords);
      setExpanded(result.expanded);
    }
    setCollapsedChats(result.collapsedChats);
    saveCollapsedChats(result.collapsedChats);
    setExpandedBranches(result.expandedBranches);
    saveExpandedBranches(result.expandedBranches);
  };

  const expandAll = (targets: {
    folderTargets: readonly BulkFolderTarget[];
    chatBranchIds: readonly string[];
  }) => {
    const result = applyBulkRestoreOrExpand({
      mode: activeViewMode,
      folderTargets: targets.folderTargets,
      expandChatBranchIds: targets.chatBranchIds,
      collapseRecords,
      collapsedChats,
      expandedBranches,
      expanded,
      bulkSnapshots,
    });
    if (result.bulkSnapshots !== bulkSnapshots) {
      setBulkSnapshots(result.bulkSnapshots);
      saveBulkSnapshots(result.bulkSnapshots);
    }
    if (!chatsView) {
      setCollapseRecords(result.collapseRecords);
      saveCollapseRecords(result.collapseRecords);
      setExpanded(result.expanded);
    }
    setCollapsedChats(result.collapsedChats);
    saveCollapsedChats(result.collapsedChats);
    setExpandedBranches(result.expandedBranches);
    saveExpandedBranches(result.expandedBranches);
  };

  return {
    collapseRecords,
    collapsedChats,
    expandedBranches,
    expanded,
    setExpanded,
    activeSnapshot: bulkSnapshots[activeViewMode],
    isProjectClosed,
    toggleFolder,
    markFoldersOpen,
    expandedSections,
    setExpandedSections,
    expandSections,
    toggleChatBranch,
    revealChatAncestors,
    collapseBranch,
    expandBranch,
    collapseAll,
    expandAll,
  };
}
