import { useEffect, useState } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { isPinnedChat } from "../models/sidebar-filters";

export function usePinnedFilter(threads: readonly PluginSidebarThread[]) {
  const [selected, setSelected] = useState(false);
  const pinnedTotal = threads.filter(isPinnedChat).length;

  // Clear the selection so a later pin does not re-enable the filter.
  useEffect(() => {
    if (selected && pinnedTotal === 0) setSelected(false);
  }, [selected, pinnedTotal]);

  return {
    pinnedTotal,
    pinnedSelected: selected && pinnedTotal > 0,
    togglePinnedFilter: () => setSelected((current) => !current),
    resetPinnedFilter: () => setSelected(false),
  };
}
