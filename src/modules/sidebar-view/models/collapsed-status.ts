import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { displayProjectOf, placeOf } from "../../../../chat-list";
import { statusLabels, threadStatus } from "../../../../thread-status";
import {
  isThreadFlagged,
  queueLabels,
  queuedStatus,
  type ThreadFlags,
} from "../../chat-list";
import type { ProjectGroup } from "../../project-groups";
import type { Folder } from "../../tree-data";

export const COLLAPSED_STATUS_LABELS = {
  ...statusLabels,
  ...queueLabels,
  draft: "Неотправленный черновик",
  flag: "Флажок: вернуться к этому",
} as const;

export type CollapsedStatusKind = keyof typeof COLLAPSED_STATUS_LABELS;
export type CollapsedStatusSummary = ReadonlySet<CollapsedStatusKind>;

export const COLLAPSED_STATUS_ORDER = [
  "failed",
  "queued-failed",
  "waiting",
  "working",
  "unread",
  "queued-waiting",
  "draft",
  "flag",
] as const satisfies readonly CollapsedStatusKind[];

/**
 * Caps the collapsed status strip to at most 3 compact slots (3 icons, or the
 * 2 highest-priority icons plus a "+N" counter) so narrow sidebar rows never
 * crowd out the folder or group title.
 */
export const MAX_COLLAPSED_STATUS_SLOTS = 3;

export interface PartitionedCollapsedStatuses {
  readonly active: readonly CollapsedStatusKind[];
  readonly visible: readonly CollapsedStatusKind[];
  readonly overflowCount: number;
}

export function partitionCollapsedStatuses(
  statuses?: CollapsedStatusSummary,
  maxSlots = MAX_COLLAPSED_STATUS_SLOTS,
): PartitionedCollapsedStatuses {
  if (!statuses?.size) {
    return { active: [], visible: [], overflowCount: 0 };
  }
  const active = COLLAPSED_STATUS_ORDER.filter((status) => statuses.has(status));
  const limit = Math.max(1, maxSlots);
  if (active.length <= limit) {
    return { active, visible: active, overflowCount: 0 };
  }
  const shown = Math.max(1, limit - 1);
  return {
    active,
    visible: active.slice(0, shown),
    overflowCount: active.length - shown,
  };
}

export interface CollapsedBranchStatuses {
  readonly all: CollapsedStatusSummary;
  readonly project: (id: string) => CollapsedStatusSummary | undefined;
  readonly section: (id: string) => CollapsedStatusSummary | undefined;
  readonly group: (id: string) => CollapsedStatusSummary | undefined;
}

export interface CollapsedStatusTreeData {
  readonly folders: readonly Folder[];
  readonly places: Record<string, string>;
  readonly bindings: Record<string, string>;
  readonly projectGroups: readonly ProjectGroup[];
  readonly projectGroupMembers: Readonly<Record<string, string>>;
}

export interface BranchStatusesOptions {
  readonly personalId?: string;
  readonly draftIds?: ReadonlySet<string>;
  readonly flags?: ThreadFlags;
  /**
   * Project IDs actually rendered inside project groups. Rootless projects and
   * hidden roots stay outside `ProjectGroupTree`, so their statuses must not
   * leak into assigned groups.
   */
  readonly groupedProjectIds?: ReadonlySet<string>;
}

// Start from the sidebar's visibility-filtered threads, independent of which
// branches are mounted or limited by "Show all".
export function branchStatuses(
  threads: readonly PluginSidebarThread[],
  data: CollapsedStatusTreeData,
  options: BranchStatusesOptions = {},
): CollapsedBranchStatuses {
  const { personalId, draftIds, flags = {}, groupedProjectIds } = options;
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const groups = new Map(data.projectGroups.map((g) => [g.id, g]));
  const byId = new Map<string, Set<CollapsedStatusKind>>();
  const all = new Set<CollapsedStatusKind>();

  function add(key: string, status: CollapsedStatusKind): boolean {
    let values = byId.get(key);
    if (!values) {
      values = new Set<CollapsedStatusKind>();
      byId.set(key, values);
    }
    if (values.has(status)) return false;
    values.add(status);
    return true;
  }

  function propagate(
    project: string,
    sectionId: string,
    status: CollapsedStatusKind,
  ): void {
    all.add(status);
    let section = folders.get(sectionId);
    // The first occurrence already populated every ancestor. This also stops cycles.
    while (
      section &&
      section.projectId === project &&
      add("section:" + section.id, status)
    ) {
      section = folders.get(section.parentId ?? "");
    }
    if (!add("project:" + project, status)) return;
    const memberGroupId = data.projectGroupMembers[project];
    if (groupedProjectIds && !groupedProjectIds.has(project) && project !== `pg:${memberGroupId}`) return;
    let group = memberGroupId ? groups.get(memberGroupId) : undefined;
    while (group && add("group:" + group.id, status)) {
      group = group.parentId ? groups.get(group.parentId) : undefined;
    }
  }

  for (const chat of threads) {
    if (chat.isArchived || chat.isHidden) continue;
    const status = threadStatus(chat);
    const draft = draftIds?.has(chat.id);
    const queue = queuedStatus(chat);
    const flagged = isThreadFlagged(flags, chat.id);
    if (status === "inactive" && !draft && !queue && !flagged) continue;
    const project =
      displayProjectOf(chat, data.folders, data.bindings, data.places) ??
      personalId ??
      "";
    const sectionId = placeOf(chat, data.bindings, data.places) ?? "";
    if (status !== "inactive") propagate(project, sectionId, status);
    if (queue) propagate(project, sectionId, queue);
    if (flagged) propagate(project, sectionId, "flag");
    if (draft) propagate(project, sectionId, "draft");
  }

  return {
    all,
    project: (id: string) => byId.get("project:" + id),
    section: (id: string) => byId.get("section:" + id),
    group: (id: string) => byId.get("group:" + id),
  };
}
