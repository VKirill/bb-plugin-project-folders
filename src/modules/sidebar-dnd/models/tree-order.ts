import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { ChatNode } from "../../../../chat-tree";
import {
  folderKey,
  projectGroupKey,
  projectKey,
} from "../../../../preferences";
import type { ProjectGroup } from "../../project-groups/contract";
import { ancestors } from "../../project-groups/models/hierarchy";
import { reparentTargets, type Folder } from "../../tree-data";
import type { SidebarPlace } from "../../tree-data/contract";
import { isWrongRoot, type DropRuleContext } from "./drop-rules";

export type Edge = "before" | "after";
export type Position = Edge | "inside";
export const UNGROUP_KEY = "pf:ungroup";

export interface DropTargetEntry {
  readonly key: string;
  readonly folder: Folder;
  readonly root: boolean;
}

export type ChatDestination =
  DropTargetEntry | { key: string; group: ProjectGroup };

export function sidebarTarget(entry: ChatDestination): SidebarPlace {
  if ("group" in entry) return { kind: "group", id: entry.group.id };
  return entry.root
    ? { kind: "project", id: entry.folder.projectId }
    : { kind: "folder", id: entry.folder.id };
}

export interface DraggablePlaceItem {
  readonly folder: Folder;
  readonly root: boolean;
  readonly group: boolean;
  readonly label: string;
}

export type PlaceSource =
  DraggablePlaceItem | { projectGroupId: string; label: string };

export type PlaceDrop = { key: string; position: Position } & (
  | { kind: "group"; id: string; parentId: string | null; target?: string }
  | { kind: "project"; id: string; groupId: string | null; target?: string }
  | {
      kind: "section";
      folder: Folder;
      parentId: string | null;
      target?: string;
    }
);

export interface DropRow {
  key: string;
  fraction: number;
  thread: boolean;
}

export function insertAt(
  ids: readonly string[],
  moving: readonly string[],
  target: string,
  position: Edge,
) {
  const taken = new Set(moving);
  const next = ids.filter((id) => !taken.has(id));
  const index = next.indexOf(target);
  if (index < 0) return null;
  next.splice(index + Number(position === "after"), 0, ...taken);
  return next.length === ids.length && next.every((id, i) => id === ids[i])
    ? null
    : next;
}

export interface TreeContext {
  roots: readonly Folder[];
  folders: readonly Folder[];
  projectGroups: readonly ProjectGroup[];
  projectGroupMembers: Readonly<Record<string, string>>;
  groupByMachine: boolean;
}

export function planPlaceDrop(
  source: PlaceSource,
  row: DropRow,
  entry: DropTargetEntry | undefined,
  tree: TreeContext,
): PlaceDrop | null {
  if (row.thread) return null;
  const { key, fraction } = row;
  const edge = fraction < 0.5 ? "before" : "after";
  const group = tree.projectGroups.find((g) => key === `pg:${g.id}`);
  if ("projectGroupId" in source) {
    const id = source.projectGroupId;
    const moving = tree.projectGroups.find((g) => g.id === id);
    if (!moving || tree.groupByMachine) return null;
    if (key === UNGROUP_KEY && moving.parentId)
      return { kind: "group", id, parentId: null, key, position: "inside" };
    if (
      !group ||
      ancestors(tree.projectGroups, group.id).some((g) => g.id === id)
    )
      return null;
    if (fraction >= 0.25 && fraction <= 0.75) {
      if (group.id === moving.parentId) return null;
      return { kind: "group", id, parentId: group.id, key, position: "inside" };
    }
    return {
      kind: "group",
      id,
      parentId: group.parentId ?? null,
      target: group.id,
      key,
      position: edge,
    };
  }
  if (source.root) {
    const id = source.folder.projectId;
    if (!tree.roots.some((r) => r.projectId === id)) return null;
    const current = tree.projectGroupMembers[id] ?? null;
    if (!tree.groupByMachine && (group || key === UNGROUP_KEY)) {
      const groupId = group?.id ?? null;
      return groupId === current
        ? null
        : { kind: "project", id, groupId, key, position: "inside" };
    }
    if (
      !entry?.root ||
      entry.folder.projectId === id ||
      (tree.groupByMachine && source.folder.hostId !== entry.folder.hostId)
    )
      return null;
    const target = entry.folder.projectId;
    if (!tree.roots.some((r) => r.projectId === target)) return null;
    const groupId = tree.groupByMachine
      ? current
      : (tree.projectGroupMembers[target] ?? null);
    return { kind: "project", id, groupId, target, key, position: edge };
  }
  if (!entry || entry.folder.projectId !== source.folder.projectId) return null;
  const folder = tree.folders.find((f) => f.id === source.folder.id);
  if (!folder || folder.id === entry.folder.id) return null;
  const canMove = (id: string | null) =>
    reparentTargets(tree.folders, folder, tree.roots, id).some(
      (t) => t.id === id,
    );
  const into = entry.root ? null : entry.folder.id;
  if (entry.root || (fraction >= 0.25 && fraction <= 0.75)) {
    if (canMove(into))
      return {
        kind: "section",
        folder,
        parentId: into,
        key,
        position: "inside",
      };
    if (entry.root || into === folder.parentId) return null;
  }
  const parentId = entry.folder.parentId;
  if (folder.parentId !== parentId && !canMove(parentId)) return null;
  return {
    kind: "section",
    folder,
    parentId,
    target: entry.folder.id,
    key,
    position: edge,
  };
}

export interface ChatTarget {
  entry: ChatDestination | undefined;
  styleKey: string;
  parentId: string | null;
  pinned: boolean;
  siblings: string[];
}

export function chatStyleKey(
  entry: ChatDestination | undefined,
  group: string,
) {
  if (entry && "group" in entry) return projectGroupKey(entry.group.id);
  return entry && !entry.root
    ? folderKey(entry.folder.id)
    : projectKey(entry?.folder.projectId ?? group);
}

export function indexChatTree(
  roots: ChatNode<PluginSidebarThread>[],
  entry: ChatDestination | undefined,
  styleKey: string,
  order: readonly string[] | undefined,
  targets: Map<string, ChatTarget>,
) {
  const rank = new Map(order?.map((id, i) => [id, i]));
  const stack = [{ nodes: roots, parentId: null as string | null }];
  while (stack.length) {
    const { nodes, parentId } = stack.pop()!;
    if (rank.size > 0 && nodes.length > 1) {
      const ranked = nodes.filter((node) => rank.has(node.thread.id));
      ranked.sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          rank.get(a.thread.id)! - rank.get(b.thread.id)!,
      );
      let next = 0;
      for (let i = 0; i < nodes.length; i++) {
        if (rank.has(nodes[i]!.thread.id)) nodes[i] = ranked[next++]!;
      }
    }
    const pins: string[] = [];
    const others: string[] = [];
    for (const { thread, children, pinned } of nodes) {
      const siblings = pinned ? pins : others;
      siblings.push(thread.id);
      targets.set(thread.id, { entry, styleKey, parentId, pinned, siblings });
      if (children.length) stack.push({ nodes: children, parentId: thread.id });
    }
  }
}

export interface ChatDrop {
  key: string;
  position: Edge;
  target: ChatTarget;
  order: string[];
  file: PluginSidebarThread[];
}

export function planChatDrop(
  chats: readonly PluginSidebarThread[],
  { key, fraction }: DropRow,
  targets: ReadonlyMap<string, ChatTarget>,
  context: DropRuleContext,
): ChatDrop | null {
  const target = targets.get(key);
  if (!target || chats.some((chat) => chat.id === key)) return null;
  const file: PluginSidebarThread[] = [];
  for (const chat of chats) {
    const source = targets.get(chat.id);
    if (
      !source ||
      source.pinned !== target.pinned ||
      source.parentId !== target.parentId
    )
      return null;
    if (source.siblings === target.siblings) continue;
    const dest = target.entry;
    if (
      !dest ||
      source.styleKey === target.styleKey ||
      source.parentId ||
      ("folder" in dest && isWrongRoot(chat, dest.folder, dest.root, context))
    )
      return null;
    file.push(chat);
  }
  const position = fraction < 0.5 ? "before" : "after";
  const order = insertAt(
    target.siblings,
    chats.map((c) => c.id),
    key,
    position,
  );
  return order ? { key, position, target, order, file } : null;
}

export function mergeChatOrder(
  saved: readonly string[] = [],
  order: readonly string[],
) {
  const moved = new Set(order);
  let index = 0;
  const result = [...new Set(saved)].map((id) =>
    moved.has(id) ? order[index++]! : id,
  );
  return result.concat(order.slice(index));
}
