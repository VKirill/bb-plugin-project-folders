import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { DeleteFinalizeRecord } from "../../models/finalize-policy";

type PluginDatabase = ReturnType<BbPluginApi["storage"]["database"]>;

export interface DeleteFinalizeExportMeta {
  readonly exportStartedAt?: number;
  readonly deletedAt?: number | null;
  readonly updatedAt?: number | null;
}

export interface DeleteFinalizeStore {
  get(threadId: string): DeleteFinalizeRecord | null;
  recordFirstAsk(
    threadId: string,
    now: number,
    deletedAt?: number | null,
  ): void;
  markDone(
    threadId: string,
    now: number,
    meta?: DeleteFinalizeExportMeta,
  ): boolean;
  recordError(threadId: string, error: string): void;
  clear(threadId: string): void;
  clearIfDone(threadId: string): void;
  markNativePending(threadId: string): void;
  clearNativePending(threadId: string): void;
  isNativePending(threadId: string): boolean;
}

export function createDeleteFinalizeStore(
  db: PluginDatabase,
): DeleteFinalizeStore {
  const get = (threadId: string): DeleteFinalizeRecord | null => {
    const row = db
      .prepare(
        "SELECT threadId, firstAskedAt, doneAt, lastError, deletedAt, exportedUpdatedAt FROM delete_finalize_state WHERE threadId = ?",
      )
      .get(threadId) as DeleteFinalizeRecord | undefined;
    return row ?? null;
  };

  return {
    get,
    recordFirstAsk(threadId, now, deletedAt = null) {
      db.prepare(
        "INSERT OR IGNORE INTO delete_finalize_state (threadId, firstAskedAt, doneAt, lastError, deletedAt, exportedUpdatedAt) VALUES (?, ?, NULL, NULL, ?, NULL)",
      ).run(threadId, now, deletedAt);
    },
    markDone(threadId, now, meta) {
      if (meta?.exportStartedAt !== undefined) {
        const existing = get(threadId);
        if (!existing || existing.doneAt !== null) return false;
        if (existing.firstAskedAt > meta.exportStartedAt) return false;
        db.prepare(
          "UPDATE delete_finalize_state SET doneAt = ?, lastError = NULL, deletedAt = COALESCE(?, deletedAt), exportedUpdatedAt = ? WHERE threadId = ? AND doneAt IS NULL",
        ).run(
          now,
          meta.deletedAt ?? null,
          meta.updatedAt ?? null,
          threadId,
        );
        return true;
      }
      db.prepare(
        "INSERT INTO delete_finalize_state (threadId, firstAskedAt, doneAt, lastError, deletedAt, exportedUpdatedAt) VALUES (?, ?, ?, NULL, ?, ?) ON CONFLICT(threadId) DO UPDATE SET doneAt = excluded.doneAt, lastError = NULL, deletedAt = COALESCE(excluded.deletedAt, delete_finalize_state.deletedAt), exportedUpdatedAt = COALESCE(excluded.exportedUpdatedAt, delete_finalize_state.exportedUpdatedAt)",
      ).run(
        threadId,
        now,
        now,
        meta?.deletedAt ?? null,
        meta?.updatedAt ?? null,
      );
      return true;
    },
    recordError(threadId, error) {
      db.prepare(
        "UPDATE delete_finalize_state SET lastError = ? WHERE threadId = ?",
      ).run(error, threadId);
    },
    clear(threadId) {
      db.prepare("DELETE FROM delete_finalize_state WHERE threadId = ?").run(
        threadId,
      );
    },
    clearIfDone(threadId) {
      db.prepare(
        "DELETE FROM delete_finalize_state WHERE threadId = ? AND doneAt IS NOT NULL",
      ).run(threadId);
    },
    markNativePending(threadId) {
      db.prepare(
        "INSERT OR IGNORE INTO pending_native_exports (threadId) VALUES (?)",
      ).run(threadId);
    },
    clearNativePending(threadId) {
      db.prepare("DELETE FROM pending_native_exports WHERE threadId = ?").run(
        threadId,
      );
    },
    isNativePending(threadId) {
      const row = db
        .prepare("SELECT 1 FROM pending_native_exports WHERE threadId = ?")
        .get(threadId);
      return Boolean(row);
    },
  };
}
