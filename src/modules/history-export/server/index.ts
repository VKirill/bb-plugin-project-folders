import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createDeleteFinalizeHandler } from "./handlers/delete-finalize";
import {
  createDeleteFinalizeStore,
  type DeleteFinalizeStore,
} from "./repositories/finalize-store";
import { exportNativeThreadFile } from "./services/thread-file-export";

type PluginDatabase = ReturnType<BbPluginApi["storage"]["database"]>;

export interface HistoryExportModule {
  readonly store: DeleteFinalizeStore;
  markNeedsNativeExport(threadId: string): void;
  shouldExportNative(threadId: string): boolean;
  exportNative(args: {
    threadId: string;
    hostId: string;
    directory: string;
  }): Promise<void>;
  onExportDone(threadId: string): void;
  onExportFailed(threadId: string, error: unknown): void;
}

export function createHistoryExportModule(args: {
  readonly bb: BbPluginApi;
  readonly db: PluginDatabase;
  readonly isExportEnabled: () => boolean;
  readonly isExportable: (threadId: string, projectId: string) => boolean;
  readonly enqueueFinalExport: (threadId: string) => void;
}): HistoryExportModule {
  const { bb, db } = args;
  const store = createDeleteFinalizeStore(db);
  const nativePending = new Set<string>();

  const handler = createDeleteFinalizeHandler({
    bb,
    store,
    isExportEnabled: args.isExportEnabled,
    isExportable: args.isExportable,
    enqueueFinalExport: (threadId) => {
      nativePending.add(threadId);
      args.enqueueFinalExport(threadId);
    },
  });

  if (typeof bb.experimental_hooks?.on === "function") {
    bb.experimental_hooks.on("thread.delete_finalize", handler);
  }

  return {
    store,
    markNeedsNativeExport(threadId) {
      nativePending.add(threadId);
    },
    shouldExportNative(threadId) {
      if (nativePending.has(threadId)) return true;
      const record = store.get(threadId);
      return Boolean(record && record.doneAt === null);
    },
    async exportNative({ threadId, hostId, directory }) {
      await exportNativeThreadFile({ bb, threadId, hostId, directory });
    },
    onExportDone(threadId) {
      nativePending.delete(threadId);
      if (store.get(threadId)) {
        store.markDone(threadId, Date.now());
      }
    },
    onExportFailed(threadId, error) {
      if (store.get(threadId)) {
        store.recordError(threadId, String(error));
      }
    },
  };
}

export {
  createDeleteFinalizeHandler,
  createDeleteFinalizeStore,
  exportNativeThreadFile,
};
