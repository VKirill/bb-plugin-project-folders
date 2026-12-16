import { useCallback, useEffect, useMemo } from "react";
import {
  experimental_useRpcQuery,
  experimental_useRpcRefresh,
  experimental_useSidebarThreads,
  useRpc,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { followParentPlaces } from "../../../../chat-list";
import { errorText } from "../../../../error-text";
import type { rpcContract } from "../../../../server";
import { pfDebug } from "../../../shared/ui/debug-log";
import type { ProjectGroup } from "../../project-groups/contract";
import { treeReadRpc, type Folder } from "../contract";

const EMPTY_DATA = {
  folders: [] as Folder[],
  roots: [] as Folder[],
  bindings: {} as Record<string, string>,
  places: {} as Record<string, string>,
  sectionIds: {} as Record<string, string>,
  errors: [] as string[],
  machines: [] as { id: string; name: string; connected: boolean }[],
  projectGroups: [] as ProjectGroup[],
  projectGroupMembers: {} as Record<string, string>,
};

export function useTreeWithThreads(threads: readonly PluginSidebarThread[]) {
  const rpc = useRpc<typeof rpcContract>();
  const query = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "list",
    input: null,
  });
  const { refresh: refreshRpc } = experimental_useRpcRefresh();

  useEffect(() => {
    if (query.error) {
      pfDebug("tree", "query error", { error: errorText(query.error) });
    }
  }, [query.error]);

  const refresh = useCallback(() => {
    refreshRpc();
  }, [refreshRpc]);

  // Children of a hand-filed chat sit with it; `filed` keeps the hand-filed ones.
  const data = useMemo(() => {
    const raw = query.data ?? EMPTY_DATA;
    const places = raw.places ?? {};
    const sectionIds = raw.sectionIds ?? {};
    const machines = raw.machines ?? [];
    const projectGroups = raw.projectGroups ?? [];
    const projectGroupMembers = raw.projectGroupMembers ?? {};
    return {
      ...raw,
      places: followParentPlaces(threads, places),
      filed: places,
      sectionIds,
      machines,
      projectGroups,
      projectGroupMembers,
    };
  }, [query.data, threads]);

  const error = query.error ? errorText(query.error) : "";
  return { rpc, data, error, refresh };
}

export function useTree() {
  const { threads } = experimental_useSidebarThreads();
  return useTreeWithThreads(threads);
}
