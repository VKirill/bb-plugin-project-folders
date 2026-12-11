import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { decideDeleteFinalize } from "../../models/finalize-policy";
import type { DeleteFinalizeStore } from "../repositories/finalize-store";

export interface DeleteFinalizeHandlerDeps {
  readonly bb: BbPluginApi;
  readonly store: DeleteFinalizeStore;
  readonly isExportEnabled: () => boolean;
  readonly isExportable: (threadId: string, projectId: string) => boolean;
  readonly hasExportDestination: (thread: Awaited<ReturnType<BbPluginApi["sdk"]["threads"]["get"]>>) => Promise<boolean>;
  readonly persistFinalExport?: (threadId: string) => void;
  readonly enqueueFinalExport: (threadId: string) => void;
  readonly transaction?: (fn: () => void) => void;
  readonly now?: () => number;
}

export function createDeleteFinalizeHandler(deps: DeleteFinalizeHandlerDeps) {
  const nowFn = deps.now ?? Date.now;
  const runInTx = deps.transaction ?? ((fn: () => void) => fn());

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
    let lookupVerified = false;
    let missingDestination = false;
    let lookupError: string | null = null;
    try {
      const threadSnapshot = await deps.bb.sdk.threads.get({ threadId });
      if (threadSnapshot) {
        lookupVerified = true;
        currentDeletedAt = threadSnapshot.deletedAt ?? null;
        // The worker parks a targetless job without recording a successful export.
        // Confirm the current placement: an environment can acquire a section while parked.
        if (record?.doneAt === null && !deps.store.isNativePending(threadId)) {
          missingDestination = !(await deps.hasExportDestination(threadSnapshot));
          if (!missingDestination) {
            deps.store.clear(threadId);
            record = null; // A destination appeared: enqueue a fresh final export.
          }
        }
        if (record && record.doneAt !== null) {
          const restored =
            record.deletedAt !== null && currentDeletedAt === null;
          const newDeletion =
            record.deletedAt !== null &&
            currentDeletedAt !== null &&
            currentDeletedAt !== record.deletedAt;
          const unattributedExport =
            record.deletedAt === null && currentDeletedAt !== null;
          const modifiedAfterExport =
            record.exportedUpdatedAt !== null &&
            record.exportedUpdatedAt !== undefined &&
            typeof threadSnapshot.updatedAt === "number" &&
            threadSnapshot.updatedAt > record.exportedUpdatedAt;
          if (
            restored ||
            newDeletion ||
            unattributedExport ||
            modifiedAfterExport
          ) {
            deps.store.clear(threadId);
            record = null;
          }
        }
      } else {
        lookupError = "threads.get returned empty response";
      }
    } catch (error) {
      lookupError = String(error);
    }

    const decision = decideDeleteFinalize({
      exportEnabled: deps.isExportEnabled(),
      exportable: !missingDestination && deps.isExportable(threadId, projectId),
      record,
      now,
      lookupVerified,
      lookupError,
    });

    if (decision.action === "wait") {
      if (decision.isFirstAsk) {
        runInTx(() => {
          deps.store.recordFirstAsk(threadId, now, currentDeletedAt);
          deps.persistFinalExport?.(threadId);
        });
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
