import type { ThreadContextUsage } from "../../models/context-usage";
import type { makeThreadContextReader } from "../repositories/thread-context";

export function makeThreadContextUsageService(
  readContext: ReturnType<typeof makeThreadContextReader>,
) {
  return async (threadId: string): Promise<ThreadContextUsage | null> => {
    const usage = await readContext(threadId);
    if (!usage) return null;
    const { usedTokens, modelContextWindow, estimated } = usage;
    return { usedTokens, modelContextWindow, estimated };
  };
}
