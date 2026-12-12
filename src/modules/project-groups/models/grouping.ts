import {
  GROUP_ICON,
  projectGroupKey,
  projectKey,
  type Fill,
  type ItemStyles,
} from "../../../../preferences";
import type { ProjectGroup } from "../contract";

export interface ProjectGroupBucket<T extends { projectId: string }> {
  readonly group: ProjectGroup;
  readonly roots: T[];
}

export interface PartitionedProjects<T extends { projectId: string }> {
  readonly grouped: readonly ProjectGroupBucket<T>[];
  readonly ungrouped: readonly T[];
}

/**
 * Splits visible project roots into ordered top-level project groups and
 * ungrouped root projects. Members whose group no longer exists fall back to
 * `ungrouped` so no project ever disappears from the sidebar.
 */
export function partitionProjectsByGroup<T extends { projectId: string }>(
  roots: readonly T[],
  groups: readonly ProjectGroup[],
  members: Readonly<Record<string, string>>,
): PartitionedProjects<T> {
  if (groups.length === 0) {
    return { grouped: [], ungrouped: [...roots] };
  }
  const orderedGroups = [...groups].sort(
    (a, b) => a.sort - b.sort || a.id.localeCompare(b.id),
  );
  const buckets = new Map<string, T[]>();
  for (const group of orderedGroups) {
    buckets.set(group.id, []);
  }
  const ungrouped: T[] = [];
  for (const root of roots) {
    const groupId = members[root.projectId];
    const bucket = groupId ? buckets.get(groupId) : undefined;
    if (bucket) {
      bucket.push(root);
    } else {
      ungrouped.push(root);
    }
  }
  return {
    grouped: orderedGroups.map((group) => ({
      group,
      roots: buckets.get(group.id) ?? [],
    })),
    ungrouped,
  };
}

export interface ProjectGroupLook {
  readonly icon: string;
  readonly color?: string;
  readonly fill: Fill;
}

export function resolveProjectGroupStyle(
  groupId: string,
  items: ItemStyles,
): ProjectGroupLook {
  const own = items[projectGroupKey(groupId)];
  return {
    icon: own?.icon ?? GROUP_ICON,
    color: own?.color,
    fill: own?.fill ?? "none",
  };
}

export function isProjectGroupHidden(
  groupId: string,
  items: ItemStyles,
): boolean {
  return !!items[projectGroupKey(groupId)]?.hidden;
}

export function isProjectHiddenByGroup(
  projectId: string,
  items: ItemStyles,
  members: Readonly<Record<string, string>>,
): boolean {
  if (items[projectKey(projectId)]?.hidden) return true;
  const groupId = members[projectId];
  return groupId ? isProjectGroupHidden(groupId, items) : false;
}
