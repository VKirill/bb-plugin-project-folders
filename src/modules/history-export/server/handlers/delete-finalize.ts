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

  return async ({
    threadId,
    projectId,
  }: {
    threadId: string;
    projectId: string;
  }): Promise<{ action: "proceed" } | { action: "wait" }> => {
    const now = nowFn();
    let record = deps.store.get(threadId);
    let currentDeletedAt: number | null = null;
    try {
      const threadSnapshot = await deps.bb.sdk.threads.get({ threadId });
      currentDeletedAt = threadSnapshot?.deletedAt ?? null;
      if (threadSnapshot && record && record.doneAt !== null) {
        const restored =
          record.deletedAt !== null && currentDeletedAt === null;
        const newDeletion =
          record.deletedAt !== null &&
          currentDeletedAt !== null &&
          currentDeletedAt !== record.deletedAt;
        const modifiedAfterExport =
          record.exportedUpdatedAt !== null &&
          record.exportedUpdatedAt !== undefined &&
          typeof threadSnapshot.updatedAt === "number" &&
          threadSnapshot.updatedAt > record.exportedUpdatedAt;
        if (restored || newDeletion || modifiedAfterExport) {
          deps.store.clear(threadId);
          record = null;
        }
      }
    } catch {
      // Unstubbed SDK in unit tests or transient lookup failure: fall back to stored record.
    }

    const decision = decideDeleteFinalize({
      exportEnabled: deps.isExportEnabled(),
      exportable: deps.isExportable(threadId, projectId),
      record,
      now,
    });

    if (decision.action === "wait") {
      if (decision.isFirstAsk) {
        deps.store.recordFirstAsk(threadId, now, currentDeletedAt);
        deps.enqueueFinalExport(threadId);
      }
      if (decision.reason === "timeout") {
        deps.bb.log.warn(
          `delete-finalize ${JSON.stringify({
            threadId,
            decision: "wait",
            reason: "timeout",
            lastError: decision.lastError ?? null,
          })}`,
        );
      } else {
        deps.bb.log.info(
          `delete-finalize ${JSON.stringify({
            threadId,
            decision: "wait",
            reason: decision.reason,
          })}`,
        );
      }
      return { action: "wait" };
    }

    deps.bb.log.info(
      `delete-finalize ${JSON.stringify({
        threadId,
        decision: "proceed",
        reason: decision.reason,
      })}`,
    );
    return { action: "proceed" };
  };
}
