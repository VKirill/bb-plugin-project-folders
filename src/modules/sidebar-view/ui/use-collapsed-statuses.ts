import { useCallback, useMemo } from "react";
import {
  useSidebarThreadDraftIds,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import type { ThreadFlags } from "../../chat-list";
import type { Folder } from "../../tree-data";
import {
  branchStatuses,
  type CollapsedBranchStatuses,
  type CollapsedStatusTreeData,
} from "../models/collapsed-status";

export interface UseCollapsedStatusesParams {
  readonly threads: readonly PluginSidebarThread[];
  readonly data: CollapsedStatusTreeData;
  readonly otherProjects: readonly { readonly id: string; readonly isPersonal?: boolean }[];
  readonly visibleRoots: readonly Pick<Folder, "projectId">[];
  readonly chatsView: boolean;
  readonly machinesView: boolean;
  readonly threadFlags: ThreadFlags;
}

export interface UseCollapsedStatusesResult {
  readonly statuses: CollapsedBranchStatuses;
  readonly scopedStatuses: (
    list: readonly PluginSidebarThread[],
  ) => CollapsedBranchStatuses;
}

export function useCollapsedStatuses({
  threads,
  data,
  otherProjects,
  visibleRoots,
  chatsView,
  machinesView,
  threadFlags,
}: UseCollapsedStatusesParams): UseCollapsedStatusesResult {
  const personalId = otherProjects.find((project) => project.isPersonal)?.id;
  const summaryThreads = chatsView ? [] : threads;
  const draftIds = hasRuntimeMember("useSidebarThreadDraftIds")
    ? useSidebarThreadDraftIds(summaryThreads)
    : undefined;
  const groupedProjectIds = useMemo(
    () => new Set(visibleRoots.map((root) => root.projectId)),
    [visibleRoots],
  );
  const statuses = useMemo(
    () =>
      branchStatuses(summaryThreads, data, {
        personalId,
        draftIds,
        flags: threadFlags,
        groupedProjectIds,
      }),
    [summaryThreads, data, personalId, draftIds, threadFlags, groupedProjectIds],
  );
  const visibleIds = useMemo(
    () => (machinesView ? new Set(threads.map((thread) => thread.id)) : null),
    [machinesView, threads],
  );
  const scopeSummaries = useMemo(
    () => new Map<readonly PluginSidebarThread[], CollapsedBranchStatuses>(),
    [data, personalId, draftIds, threadFlags, groupedProjectIds, visibleIds],
  );
  const scopedStatuses = useCallback(
    (list: readonly PluginSidebarThread[]): CollapsedBranchStatuses => {
      const cached = scopeSummaries.get(list);
      if (cached) return cached;
      const summary = branchStatuses(
        list.filter((thread) => visibleIds?.has(thread.id)),
        data,
        {
          personalId,
          draftIds,
          flags: threadFlags,
          groupedProjectIds,
        },
      );
      scopeSummaries.set(list, summary);
      return summary;
    },
    [
      scopeSummaries,
      visibleIds,
      data,
      personalId,
      draftIds,
      threadFlags,
      groupedProjectIds,
    ],
  );

  return { statuses, scopedStatuses };
}
