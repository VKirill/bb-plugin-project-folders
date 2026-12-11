import type { PluginRpcHandlers } from "@get-bb/plugin-sdk";
import type { threadContextUsageRpc } from "../../context-usage-contract";
import type { ThreadContextUsageService } from "../services/thread-context-usage";

export function threadContextUsageHandlers(
  service: ThreadContextUsageService,
): PluginRpcHandlers<typeof threadContextUsageRpc> {
  return {
    thread_context_usage_many: async ({ keys }) => service.readMany(keys),
  };
}
