import { projectGroupKey, type ItemStyles } from "../../../../preferences";
import type { ProjectGroup } from "../contract";

export function ancestors(groups: readonly ProjectGroup[], id: string) {
  const result: ProjectGroup[] = [];
  const seen = new Set<string>();
  let current = groups.find((g) => g.id === id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    result.push(current);
    const parent = current.parentId;
    current = parent ? groups.find((g) => g.id === parent) : undefined;
  }
  return result;
}

export type NestedProjectGroup<T> = T & {
  nested: NestedProjectGroup<T>[];
};

export function nestedGroups<T extends { group: ProjectGroup }>(
  entries: readonly T[],
): NestedProjectGroup<T>[] {
  const ids = new Set(entries.map((e) => e.group.id));
  const children = new Map<string | undefined, T[]>();
  for (const entry of entries) {
    const parent = entry.group.parentId;
    const key = parent && ids.has(parent) ? parent : undefined;
    const list = children.get(key) ?? [];
    list.push(entry);
    children.set(key, list);
  }
  const seen = new Set<string>();
  function visit(entry: T): NestedProjectGroup<T> {
    seen.add(entry.group.id);
    const nested: NestedProjectGroup<T>[] = [];
    for (const child of children.get(entry.group.id) ?? [])
      if (!seen.has(child.group.id)) nested.push(visit(child));
    return { ...entry, nested };
  }
  const roots = (children.get(undefined) ?? []).map(visit);
  for (const entry of entries)
    if (!seen.has(entry.group.id)) roots.push(visit(entry));
  return roots;
}
export interface NestedRoots<R> {
  readonly roots: readonly R[];
  readonly nested: readonly NestedRoots<R>[];
}

export function collectNestedRoots<R>(branch: NestedRoots<R>): R[] {
  return [
    ...branch.roots,
    ...branch.nested.flatMap((child) => collectNestedRoots(child)),
  ];
}

export function groupOptions(
  groups: readonly ProjectGroup[],
  exclude?: string,
) {
  const result: ProjectGroup[] = [];
  function add(
    { group, nested }: NestedProjectGroup<{ group: ProjectGroup }>,
    depth: number,
  ) {
    if (group.id === exclude) return;
    result.push({ ...group, name: "　".repeat(depth) + group.name });
    nested.forEach((child) => add(child, depth + 1));
  }
  nestedGroups(groups.map((group) => ({ group }))).forEach((root) =>
    add(root, 0),
  );
  return result;
}

export interface ProjectGroupHiddenState {
  readonly own: boolean | undefined;
  readonly inherited: boolean;
  readonly effective: boolean;
}

export function resolveProjectGroupHidden(
  groups: readonly ProjectGroup[],
  groupId: string,
  items: ItemStyles,
): ProjectGroupHiddenState {
  const own = items[projectGroupKey(groupId)]?.hidden;
  let inherited = false;
  for (const ancestor of ancestors(groups, groupId).slice(1)) {
    const value = items[projectGroupKey(ancestor.id)]?.hidden;
    if (value !== undefined) {
      inherited = value;
      break;
    }
  }
  return {
    own,
    inherited,
    effective: own ?? inherited,
  };
}

export function nextProjectGroupHidden(
  groups: readonly ProjectGroup[],
  groupId: string,
  items: ItemStyles,
): boolean | undefined {
  const state = resolveProjectGroupHidden(groups, groupId, items);
  if (!state.effective) return true;
  return state.inherited ? false : undefined;
}

// Read-only projection. Never persist inherited values as overrides.
export function inheritedStyles(
  groups: readonly ProjectGroup[],
  items: ItemStyles,
): ItemStyles {
  const result = { ...items };
  for (const g of groupOptions(groups)) {
    const parent = g.parentId && result[projectGroupKey(g.parentId)];
    if (!parent) continue;
    const key = projectGroupKey(g.id);
    const own = items[key];
    result[key] = {
      ...own,
      hidden: own?.hidden ?? parent.hidden,
      notifications: own?.notifications ?? parent.notifications,
    };
  }
  return result;
}
