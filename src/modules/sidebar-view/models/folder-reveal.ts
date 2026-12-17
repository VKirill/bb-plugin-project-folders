import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { projectMachineScopes } from "../../machine-groups";
import { isGroupFolder, type Folder } from "../../tree-data";
import { folderCollapseKey } from "./bulk-collapse";

type ViewTree = {
  groupByMachine: boolean;
  roots: readonly Folder[];
  folders: readonly Folder[];
};

export function movedFolderKeys(
  tree: ViewTree,
  folder: Folder,
  root: boolean,
  movedChats: readonly PluginSidebarThread[],
): string[] {
  if (!tree.groupByMachine || (!root && !isGroupFolder(folder))) {
    return [folderCollapseKey(folder, root)];
  }

  const projectRoots = tree.roots.filter((copy) => copy.projectId === folder.projectId);
  if (!projectRoots.length) return [folderCollapseKey(folder, root)];
  if (root) return [folderCollapseKey(folder, true, folder.hostId)];

  // Use the sidebar's own projection with the new placements. A group can
  // appear on both machines even though a moved chat can only appear on one.
  return [...projectMachineScopes({
    projectId: folder.projectId,
    projectRoots,
    folders: tree.folders,
    bindings: {},
    places: Object.fromEntries(movedChats.map((chat) => [chat.id, folder.id])),
    threads: movedChats,
  })].flatMap(([hostId, scope]) =>
    scope.threads.length ? [folderCollapseKey(folder, false, hostId)] : [],
  );
}

export function createdFolderParentKeys(
  tree: ViewTree,
  openedFrom: Folder,
  created: Folder,
): string[] {
  const root = created.parentId === null;
  const parent = root || created.parentId === openedFrom.id
    ? openedFrom
    : tree.folders.find((folder) => folder.id === created.parentId);
  if (!parent) return [];
  if (!tree.groupByMachine || (!root && !isGroupFolder(parent))) {
    return [folderCollapseKey(parent, root)];
  }

  const projectRoots = tree.roots.filter((copy) => copy.projectId === created.projectId);
  if (!projectRoots.length) return [folderCollapseKey(parent, root)];

  // The dialog can create/restore on a different device from the one whose
  // menu opened it. Resolve the parent key from the newly rendered child.
  return [...projectMachineScopes({
    projectId: created.projectId,
    projectRoots,
    folders: [...tree.folders.filter((folder) => folder.id !== created.id), created],
    bindings: {},
    threads: [],
  })].flatMap(([hostId, scope]) => {
    if (!scope.folders.some((folder) => folder.id === created.id)) return [];
    const node = root ? projectRoots.find((copy) => copy.hostId === hostId) : parent;
    return node ? [folderCollapseKey(node, root, hostId)] : [];
  });
}
