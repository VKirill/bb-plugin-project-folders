import { ancestors } from "../../project-groups/models/hierarchy";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { displayProjectOf, placeOf } from "../../../../chat-list";
import { machineKey, type ItemStyles } from "../../../../preferences";
import type { Folder } from "../../../../server";
import {
  groupRootsByMachine,
  projectMachineScopes,
  type MachineInfo,
} from "../../machine-groups";
import type { ProjectGroup } from "../../project-groups";
import {
  includeMatchedBranches,
  isUnreadChat,
  isWorkingChat,
} from "../../chat-list";
import {
  filterVisibleRecentThreads,
  type SidebarViewMode,
} from "./section-visibility";

export function buildProjectGroupNameMap(
  projectGroups: readonly ProjectGroup[],
  projectGroupMembers: Readonly<Record<string, string>>,
): Map<string, string> {
  const groupNameById = new Map(projectGroups.map((g) => [g.id, ancestors(projectGroups,g.id).map(a=>a.name).join(" / ")]));
  const out = new Map<string, string>();
  for (const [projectId, groupId] of Object.entries(projectGroupMembers)) {
    const name = groupNameById.get(groupId);
    if (name) out.set(projectId, name);
  }
  return out;
}

/**
 * Returns the threads visible in the active sidebar view mode.
 *
 * In «Machines» mode, chats belonging exclusively to hidden machines are
 * excluded (unless «Show hidden» is on) so chip counts and filtered results
 * always match what `MachineSidebar` actually renders.
 */
export function filterViewScopedThreads(
  threads: readonly PluginSidebarThread[],
  params: {
    mode: SidebarViewMode;
    allVisibleRoots: readonly Folder[];
    machines: readonly MachineInfo[];
    machineOrder: readonly string[];
    folders: readonly Folder[];
    bindings: Record<string, string>;
    places?: Record<string, string>;
    items: ItemStyles;
    showHidden: boolean;
    projectGroupMembers: Readonly<Record<string, string>>;
  },
): PluginSidebarThread[] {
  const base = filterVisibleRecentThreads(threads, {
    folders: params.folders,
    bindings: params.bindings,
    places: params.places,
    items: params.items,
    showHidden: params.showHidden,
    projectGroupMembers: params.projectGroupMembers,
  });

  if (params.mode !== "machines" || params.showHidden) return base;

  const visibleMachines = new Set(
    groupRootsByMachine(
      params.allVisibleRoots,
      params.machines,
      params.machineOrder,
    )
      .filter((m) => params.items[machineKey(m.id)]?.hidden !== true)
      .map((m) => m.id),
  );

  const rootsByProject = new Map<string, Folder[]>();
  for (const root of params.allVisibleRoots) {
    const list = rootsByProject.get(root.projectId);
    if (list) list.push(root);
    else rootsByProject.set(root.projectId, [root]);
  }

  const visibleProjectThreadIds = new Set<string>();
  for (const [projectId, projectRoots] of rootsByProject) {
    const scopes = projectMachineScopes({
      projectId,
      projectRoots,
      folders: params.folders,
      bindings: params.bindings,
      places: params.places,
      threads: base,
    });
    for (const [hostId, scope] of scopes) {
      if (!visibleMachines.has(hostId)) continue;
      for (const thread of scope.threads) visibleProjectThreadIds.add(thread.id);
    }
  }

  return base.filter((thread) => {
    const projectId =
      displayProjectOf(thread, params.folders, params.bindings, params.places) ||
      "";
    if (!rootsByProject.has(projectId)) return true;
    return visibleProjectThreadIds.has(thread.id);
  });
}

export function isPinnedChat(thread: Pick<PluginSidebarThread, "isPinned">): boolean {
  return Boolean(thread.isPinned);
}

export function computeShownThreads(params: {
  allThreads: readonly PluginSidebarThread[];
  viewListed: readonly PluginSidebarThread[];
  unreadSelected: boolean;
  workingSelected: boolean;
  pinnedSelected: boolean;
  searching: boolean;
  activeThreadId: string | null;
  sameTreeGroup?: (a: PluginSidebarThread, b: PluginSidebarThread) => boolean;
}): PluginSidebarThread[] {
  const {
    allThreads,
    viewListed,
    unreadSelected,
    workingSelected,
    pinnedSelected,
    searching,
    activeThreadId,
    sameTreeGroup,
  } = params;

  if (!unreadSelected && !workingSelected && !pinnedSelected) return [...allThreads];

  const matched = includeMatchedBranches(
    viewListed,
    (thread) =>
      (unreadSelected && isUnreadChat(thread)) ||
      (workingSelected && isWorkingChat(thread)) ||
      (pinnedSelected && isPinnedChat(thread)),
    sameTreeGroup,
  );
  if (
    unreadSelected &&
    !searching &&
    activeThreadId &&
    !matched.some((c) => c.id === activeThreadId)
  ) {
    const active = viewListed.find(
      (c) => !c.isArchived && c.id === activeThreadId,
    );
    if (active) return [...matched, active];
  }
  return matched;
}

export function folderChainMatches(
  folderId: string | null,
  folderById: ReadonlyMap<string, Folder>,
  needle: string,
): boolean {
  const seen = new Set<string>();
  let cur = folderId ? folderById.get(folderId) : undefined;
  while (cur && !seen.has(cur.id)) {
    if (cur.name.toLowerCase().includes(needle)) return true;
    seen.add(cur.id);
    cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
  }
  return false;
}

export function threadTitleMatches(
  thread: Pick<PluginSidebarThread, "title" | "titleFallback">,
  needle: string,
): boolean {
  return (thread.title || thread.titleFallback || "")
    .toLowerCase()
    .includes(needle);
}

export function chatMatchesSearch(
  thread: PluginSidebarThread,
  params: {
    needle: string;
    folders: readonly Folder[];
    folderById: ReadonlyMap<string, Folder>;
    bindings: Record<string, string>;
    places?: Record<string, string>;
    rootByProject: ReadonlyMap<string, Folder>;
    projectById: ReadonlyMap<string, { id: string; name: string; isPersonal?: boolean }>;
    projectGroupNameByProjectId: ReadonlyMap<string, string>;
    personalLabel: string;
  },
): boolean {
  const {
    needle,
    folders,
    folderById,
    bindings,
    places,
    rootByProject,
    projectById,
    projectGroupNameByProjectId,
    personalLabel,
  } = params;
  if (threadTitleMatches(thread, needle)) return true;
  if (folderChainMatches(placeOf(thread, bindings, places), folderById, needle))
    return true;
  const projId =
    displayProjectOf(thread, folders, bindings, places) || thread.projectId;
  const proj = projectById.get(projId);
  const rootName =
    rootByProject.get(projId)?.name ??
    (proj?.isPersonal ? personalLabel : proj?.name);
  if (rootName && rootName.toLowerCase().includes(needle)) return true;
  const groupName = projectGroupNameByProjectId.get(projId);
  if (groupName && groupName.toLowerCase().includes(needle)) return true;
  return false;
}
