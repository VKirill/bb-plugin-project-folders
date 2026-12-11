import type { ThreadContextUsage } from "../../models/context-usage";
import type { makeThreadContextReader } from "../repositories/thread-context";

export interface ThreadContextUsageService {
  readOne(threadId: string): Promise<ThreadContextUsage | null>;
  readMany(
    threadIds: readonly string[],
  ): Promise<Record<string, ThreadContextUsage | null>>;
  lastSignature(threadId: string): string | undefined;
  forget(threadId: string): void;
}

export function serializeUsage(usage: ThreadContextUsage | null): string {
  return usage
    ? `${usage.usedTokens}:${usage.modelContextWindow}:${usage.estimated ? 1 : 0}`
    : "null";
}

export function makeThreadContextUsageService(
  readContext: ReturnType<typeof makeThreadContextReader>,
): ThreadContextUsageService {
  const signatures = new Map<string, string>();

  const readOne = async (
    threadId: string,
  ): Promise<ThreadContextUsage | null> => {
    const usage = await readContext(threadId);
    signatures.set(threadId, serializeUsage(usage));
    return usage;
  };

  return {
    readOne,
    async readMany(threadIds) {
      const unique = [...new Set(threadIds)];
      const entries = await Promise.all(
        unique.map(async (threadId) => [threadId, await readOne(threadId)] as const),
      );
      return Object.fromEntries(entries);
    },
    lastSignature(threadId) {
      return signatures.get(threadId);
    },
    forget(threadId) {
      signatures.delete(threadId);
    },
  };
}
