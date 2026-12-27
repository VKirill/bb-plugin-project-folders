import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { sortFoldersByActivity } from "../../../../chat-list";
import { folderKey, projectKey } from "../../../../preferences";
import type { usePrefs } from "../../../../prefs-store";
import type { useTreeWithThreads } from "../../tree-data";
import {
  insertAt,
  mergeChatOrder,
  type ChatDrop,
  type PlaceDrop,
} from "../models/tree-order";

type OrderContext = Pick<
  ReturnType<typeof useTreeWithThreads>,
  "rpc" | "data"
> &
  Pick<ReturnType<typeof usePrefs>, "items" | "saveItem"> & {
    threads: readonly PluginSidebarThread[];
    sortSectionsByActivity: boolean;
  };

export async function saveChatOrder(
  { items, saveItem }: OrderContext,
  drop: ChatDrop,
) {
  const { styleKey } = drop.target;
  const current = items[styleKey];
  await saveItem(styleKey, {
    ...current,
    chatOrder: mergeChatOrder(current?.chatOrder, drop.order),
  });
}

export async function savePlaceDrop(
  { rpc, data, threads, items, saveItem, sortSectionsByActivity }: OrderContext,
  drop: PlaceDrop,
) {
  const edge = drop.position === "before" ? "before" : "after";
  if (drop.kind === "group") {
    const groups = [...data.projectGroups]
      .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))
      .map((g) => g.id);
    const ids = drop.target
      ? insertAt(groups, [drop.id], drop.target, edge)
      : null;
    const moving = data.projectGroups.find((g) => g.id === drop.id);
    if (!moving) return;
    if ((moving.parentId ?? null) !== drop.parentId) {
      await rpc.call("project_group_reorder", {
        ids: ids ?? groups,
        move: { groupId: drop.id, parentId: drop.parentId },
      });
    } else if (ids) {
      await rpc.call("project_group_reorder", { ids });
    }
    return;
  }
  if (drop.kind === "project") {
    const { id, groupId, target } = drop;
    const projects = [...new Set(data.roots.map((root) => root.projectId))];
    const ids = target ? insertAt(projects, [id], target, edge) : null;
    if ((data.projectGroupMembers[id] ?? null) !== groupId) {
      await rpc.call("project_group_assign", {
        projectId: id,
        groupId,
        ...(ids && { order: ids }),
      });
    } else if (ids) {
      await rpc.call("reorder", { kind: "projects", ids });
    }
    return;
  }
  const { folder, parentId, target } = drop;
  const { projectId } = folder;
  const key = parentId ? folderKey(parentId) : projectKey(projectId);
  const automatic = sortSectionsByActivity && !items[key]?.manualSections;
  const siblings = data.folders.filter(
    (f) => f.projectId === projectId && f.parentId === parentId,
  );
  const ids = target
    ? insertAt(
        sortFoldersByActivity(siblings, {
          enabled: automatic,
          root: false,
          folders: data.folders,
          bindings: data.bindings,
          places: data.places,
          threads,
        }).map((f) => f.id),
        [folder.id],
        target,
        edge,
      )
    : null;
  if (folder.parentId !== parentId) {
    await rpc.call("section_reparent", {
      folderId: folder.id,
      parentId,
      ...(ids && { order: ids }),
    });
  } else if (ids) {
    await rpc.call("reorder", { kind: "sections", projectId, parentId, ids });
  }
  if (ids && automatic)
    await saveItem(key, { ...items[key], manualSections: true });
}
