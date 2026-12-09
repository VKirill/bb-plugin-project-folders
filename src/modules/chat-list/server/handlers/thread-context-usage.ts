import type { PluginRpcHandlers } from "@get-bb/plugin-sdk";
import type { threadContextUsageRpc } from "../../context-usage-contract";
import type { makeThreadContextUsageService } from "../services/thread-context-usage";

export function threadContextUsageHandlers(
  readUsage: ReturnType<typeof makeThreadContextUsageService>,
): PluginRpcHandlers<typeof threadContextUsageRpc> {
  return {
    thread_context_usage: async ({ threadId }) => ({
      usage: await readUsage(threadId),
    }),
  };
}
