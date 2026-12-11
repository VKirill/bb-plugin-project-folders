import { useCallback, useEffect, useMemo } from "react";
import {
  experimental_useRpcQuery,
  experimental_useRpcRefresh,
  experimental_useSidebarThreads,
  useRpc,
} from "@get-bb/plugin-sdk/app";
import { followParentPlaces } from "../../../../chat-list";
import { errorText } from "../../../../error-text";
import type { rpcContract } from "../../../../server";
import { pfDebug } from "../../../shared/ui/debug-log";
import { treeReadRpc, type Folder } from "../contract";

const EMPTY_DATA = {
  folders: [] as Folder[],
  roots: [] as Folder[],
  bindings: {} as Record<string, string>,
  places: {} as Record<string, string>,
  errors: [] as string[],
  machines: [] as { id: string; name: string; connected: boolean }[],
};

export function useTree() {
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
  const { threads } = experimental_useSidebarThreads();
  const data = useMemo(() => {
    const raw = query.data ?? EMPTY_DATA;
    const places = raw.places ?? {};
    const machines = raw.machines ?? [];
    return {
      ...raw,
      places: followParentPlaces(threads, places),
      filed: places,
      machines,
    };
  }, [query.data, threads]);

  const error = query.error ? errorText(query.error) : "";
  return { rpc, data, error, refresh };
}
