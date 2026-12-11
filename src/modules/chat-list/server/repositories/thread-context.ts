import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { ThreadContextUsage } from "../../models/context-usage";

export type ThreadContextSdk = Partial<
  Pick<
    BbPluginApi["sdk"]["threads"],
    "experimental_headState" | "context" | "get"
  >
>;

export interface ThreadContextLogger {
  debug?: (message: string) => void;
}

function normalizeUsage(
  raw:
    | {
        usedTokens?: unknown;
        modelContextWindow?: unknown;
        estimated?: unknown;
      }
    | null
    | undefined,
): ThreadContextUsage | null {
  if (!raw) return null;
  const { usedTokens, modelContextWindow, estimated } = raw;
  if (
    typeof usedTokens !== "number" ||
    typeof modelContextWindow !== "number" ||
    typeof estimated !== "boolean"
  ) {
    return null;
  }
  return { usedTokens, modelContextWindow, estimated };
}

export function makeThreadContextReader(
  threads: ThreadContextSdk,
  log?: ThreadContextLogger,
) {
  return async (threadId: string): Promise<ThreadContextUsage | null> => {
    try {
      if (typeof threads.experimental_headState === "function") {
        const head = await threads.experimental_headState({ threadId });
        return normalizeUsage(head?.contextWindowUsage);
      }
      if (typeof threads.context === "function") {
        const ctx = await threads.context({ threadId });
        return normalizeUsage(ctx?.usage);
      }
      return null;
    } catch (error) {
      log?.debug?.(
        `context-usage read failed ${JSON.stringify({ threadId, error: String(error) })}`,
      );
      return null;
    }
  };
}
