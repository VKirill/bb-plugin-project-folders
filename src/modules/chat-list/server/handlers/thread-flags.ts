import type { PluginRpcHandlers } from "@get-bb/plugin-sdk";
import type { threadFlagsRpc } from "../../thread-flags-contract";
import type { ThreadFlagsService } from "../services/thread-flags";

export function threadFlagsHandlers(
  service: ThreadFlagsService,
): PluginRpcHandlers<typeof threadFlagsRpc> {
  return {
    thread_flags_get: () => service.list(),
    thread_flag_set: ({ threadIds, flagged }) => {
      service.set(threadIds, flagged);
      return { ok: true as const };
    },
  };
}
