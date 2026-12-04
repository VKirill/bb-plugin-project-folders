import type { BbPluginApi, PluginRpcHandlers } from "@get-bb/plugin-sdk";
import type { sidebarModeContract } from "../../../contracts/sidebar-mode";
import { sidebarModeRepository } from "./repositories/sidebar-mode";
import { sidebarModeService } from "./services/sidebar-mode";

export function makeSidebarModeHandlers(bb: BbPluginApi): PluginRpcHandlers<typeof sidebarModeContract> {
  const sidebar = sidebarModeService(sidebarModeRepository(bb.storage.database()));
  return {
    sidebar_mode_get: () => ({ mode: sidebar.get() }),
    sidebar_mode_set: ({ mode }) => {
      const saved = sidebar.set(mode);
      bb.realtime.publish("sidebar-mode", {});
      return { mode: saved };
    },
  };
}
