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
import { treeReadRpc, type Folder, type SidebarPlace } from "../contract";
import {
  filterTreeSnapshotForProjects,
  readTreeSnapshot,
  useSnapshotScope,
  writeTreeSnapshot,
} from "./snapshot-cache";

const EMPTY_DATA = {
  folders: [] as Folder[],
  roots: [] as Folder[],
  bindings: {} as Record<string, string>,
  places: {} as Record<string, string>,
  sidebarPlaces: {} as Record<string, SidebarPlace>,
  sectionIds: {} as Record<string, string>,
  errors: [] as string[],
  machines: [] as { id: string; name: string; connected: boolean }[],
  projectGroups: [] as ProjectGroup[],
  projectGroupMembers: {} as Record<string, string>,
};

export function useTreeWithThreads(threads: readonly PluginSidebarThread[]) {
  const rpc = useRpc<typeof rpcContract>();
  const scope = useSnapshotScope();
  const { projects } = experimental_useSidebarThreads();
  const query = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "list",
    input: null,
  });
  const { refresh: refreshRpc } = experimental_useRpcRefresh();

  const liveProjectIds = useMemo(
    () => new Set(projects.map((p) => p.id)),
    [projects],
  );

  const cachedSnapshot = useMemo(() => {
    const snap = readTreeSnapshot(scope);
    return snap ? filterTreeSnapshotForProjects(snap, liveProjectIds) : null;
  }, [scope, liveProjectIds]);

  useEffect(() => {
    if (query.data) {
      writeTreeSnapshot(scope, query.data);
    }
  }, [scope, query.data]);

  useEffect(() => {
    if (query.error) {
      pfDebug("tree", "query error", { error: errorText(query.error) });
    }
  }, [query.error]);

  const refresh = useCallback(() => {
    refreshRpc();
  }, [refreshRpc]);

  // Children of a hand-filed chat sit with it; `filed` keeps the hand-filed ones.
  // Never keep displaying a cached snapshot if the live RPC failed (e.g., auth/server change).
  const data = useMemo(() => {
    const raw =
      query.data ?? (query.error ? EMPTY_DATA : cachedSnapshot ?? EMPTY_DATA);
    const places = raw.places ?? {};
    const sectionIds = raw.sectionIds ?? {};
    const machines = raw.machines ?? [];
    const projectGroups = raw.projectGroups ?? [];
    const projectGroupMembers = raw.projectGroupMembers ?? {};
    return {
      ...raw,
      places: followParentPlaces(threads, places),
      filed: places,
      sidebarPlaces: raw.sidebarPlaces ?? EMPTY_DATA.sidebarPlaces,
      sectionIds,
      machines,
      projectGroups,
      projectGroupMembers,
    };
  }, [query.data, query.error, cachedSnapshot, threads]);

  const error = query.error ? errorText(query.error) : "";
  return { rpc, data, error, refresh };
}

export function useTree() {
  const { threads } = experimental_useSidebarThreads();
  return useTreeWithThreads(threads);
}
