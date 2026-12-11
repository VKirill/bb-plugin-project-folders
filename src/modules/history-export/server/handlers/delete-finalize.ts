import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { decideDeleteFinalize } from "../../models/finalize-policy";
import type { DeleteFinalizeStore } from "../repositories/finalize-store";

export interface DeleteFinalizeHandlerDeps {
  readonly bb: BbPluginApi;
  readonly store: DeleteFinalizeStore;
  readonly isExportEnabled: () => boolean;
  readonly isExportable: (threadId: string, projectId: string) => boolean;
  readonly enqueueFinalExport: (threadId: string) => void;
  readonly now?: () => number;
}

export function createDeleteFinalizeHandler(deps: DeleteFinalizeHandlerDeps) {
  const nowFn = deps.now ?? Date.now;

  return ({
    threadId,
    projectId,
  }: {
    threadId: string;
    projectId: string;
  }): { action: "proceed" } | { action: "wait" } => {
    const now = nowFn();
    const record = deps.store.get(threadId);
    const decision = decideDeleteFinalize({
      exportEnabled: deps.isExportEnabled(),
      exportable: deps.isExportable(threadId, projectId),
      record,
      now,
    });

    if (decision.action === "wait") {
      if (decision.isFirstAsk) {
        deps.store.recordFirstAsk(threadId, now);
        deps.enqueueFinalExport(threadId);
      }
      deps.bb.log.info(
        `delete-finalize ${JSON.stringify({
          threadId,
          decision: "wait",
          reason: decision.reason,
        })}`,
      );
      return { action: "wait" };
    }

    if (decision.reason === "timeout") {
      deps.bb.log.warn(
        `delete-finalize ${JSON.stringify({
          threadId,
          decision: "proceed",
          reason: "timeout",
          lastError: decision.lastError ?? null,
        })}`,
      );
    } else {
      deps.bb.log.info(
        `delete-finalize ${JSON.stringify({
          threadId,
          decision: "proceed",
          reason: decision.reason,
        })}`,
      );
    }
    return { action: "proceed" };
  };
}
