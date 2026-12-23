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

export function nestedGroups<T extends { group: ProjectGroup }>(
  entries: readonly T[],
) {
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
  function visit(entry: T): Branch<T> {
    seen.add(entry.group.id);
    const nested: Branch<T>[] = [];
    for (const child of children.get(entry.group.id) ?? [])
      if (!seen.has(child.group.id)) nested.push(visit(child));
    return { ...entry, nested };
  }
  const roots = (children.get(undefined) ?? []).map(visit);
  for (const entry of entries)
    if (!seen.has(entry.group.id)) roots.push(visit(entry));
  return roots;
}
type Branch<T> = T & { nested: Branch<T>[] };

export function groupOptions(
  groups: readonly ProjectGroup[],
  exclude?: string,
) {
  const result: ProjectGroup[] = [];
  function add(
    { group, nested }: Branch<{ group: ProjectGroup }>,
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
      hidden: own?.hidden || parent.hidden,
      notifications: own?.notifications ?? parent.notifications,
    };
  }
  return result;
}
