import type { BbPluginApi } from "@get-bb/plugin-sdk";
import {
  createDeleteFinalizeHandler,
  isThreadNotFoundError,
  type DeleteFinalizeHandlerDeps,
  type FinalizeThreadSnapshot,
} from "./handlers/delete-finalize";
import {
  createDeleteFinalizeStore,
  type DeleteFinalizeExportMeta,
  type DeleteFinalizeStore,
} from "./repositories/finalize-store";
import {
  exportNativeThreadFile,
  type ExportNativeThreadFileResult,
} from "./services/thread-file-export";

type PluginDatabase = ReturnType<BbPluginApi["storage"]["database"]>;

export interface HistoryExportModule {
  readonly store: DeleteFinalizeStore;
  markNeedsNativeExport(threadId: string): void;
  shouldExportNative(threadId: string): boolean;
  exportNative(args: {
    threadId: string;
    hostId: string;
    directory: string;
    rootDirectory: string;
  }): Promise<ExportNativeThreadFileResult>;
  onExportDone(threadId: string, meta: DeleteFinalizeExportMeta): void;
  onExportFailed(threadId: string, error: unknown): void;
  resetFinalize(threadId: string): void;
  clearCompletedFinalize(threadId: string): void;
}

export function createHistoryExportModule(args: {
  readonly bb: BbPluginApi;
  readonly db: PluginDatabase;
  readonly isExportEnabled: () => boolean;
  readonly isExportable: (threadId: string, projectId: string) => boolean;
  readonly hasExportDestination: DeleteFinalizeHandlerDeps["hasExportDestination"];
  readonly getDeletedSnapshot?: DeleteFinalizeHandlerDeps["getDeletedSnapshot"];
  readonly persistFinalExport?: (threadId: string) => void;
  readonly enqueueFinalExport: (threadId: string) => void;
}): HistoryExportModule {
  const { bb, db } = args;
  const store = createDeleteFinalizeStore(db);

  const handler = createDeleteFinalizeHandler({
    bb,
    store,
    isExportEnabled: args.isExportEnabled,
    isExportable: args.isExportable,
    hasExportDestination: args.hasExportDestination,
    getDeletedSnapshot: args.getDeletedSnapshot,
    transaction: (fn) => db.transaction(fn)(),
    persistFinalExport: (threadId) => {
      store.markNativePending(threadId);
      args.persistFinalExport?.(threadId);
    },
    enqueueFinalExport: args.enqueueFinalExport,
  });

  if (typeof bb.experimental_hooks?.on === "function") {
    bb.experimental_hooks.on("thread.delete_finalize", handler);
  }

  return {
    store,
    markNeedsNativeExport(threadId) {
      store.markNativePending(threadId);
    },
    shouldExportNative(threadId) {
      if (store.isNativePending(threadId)) return true;
      const record = store.get(threadId);
      return Boolean(record && record.doneAt === null);
    },
    async exportNative({ threadId, hostId, directory, rootDirectory }) {
      return await exportNativeThreadFile({
        bb,
        threadId,
        hostId,
        directory,
        rootDirectory,
      });
    },
    onExportDone(threadId, meta) {
      store.clearNativePending(threadId);
      if (store.get(threadId)) {
        store.markDone(threadId, Date.now(), meta);
      }
    },
    onExportFailed(threadId, error) {
      if (store.get(threadId)) {
        store.recordError(threadId, String(error));
      }
    },
    resetFinalize(threadId) {
      store.clear(threadId);
    },
    clearCompletedFinalize(threadId) {
      store.clearIfDone(threadId);
    },
  };
}

export {
  createDeleteFinalizeHandler,
  createDeleteFinalizeStore,
  exportNativeThreadFile,
  isThreadNotFoundError,
  type FinalizeThreadSnapshot,
};
