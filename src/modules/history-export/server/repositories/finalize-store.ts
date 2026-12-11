import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { DeleteFinalizeRecord } from "../../models/finalize-policy";

type PluginDatabase = ReturnType<BbPluginApi["storage"]["database"]>;

export interface DeleteFinalizeStore {
  get(threadId: string): DeleteFinalizeRecord | null;
  recordFirstAsk(threadId: string, now: number): void;
  markDone(threadId: string, now: number): void;
  recordError(threadId: string, error: string): void;
}

export function createDeleteFinalizeStore(
  db: PluginDatabase,
): DeleteFinalizeStore {
  return {
    get(threadId) {
      const row = db
        .prepare(
          "SELECT threadId, firstAskedAt, doneAt, lastError FROM delete_finalize_state WHERE threadId = ?",
        )
        .get(threadId) as DeleteFinalizeRecord | undefined;
      return row ?? null;
    },
    recordFirstAsk(threadId, now) {
      db.prepare(
        "INSERT OR IGNORE INTO delete_finalize_state (threadId, firstAskedAt, doneAt, lastError) VALUES (?, ?, NULL, NULL)",
      ).run(threadId, now);
    },
    markDone(threadId, now) {
      db.prepare(
        "INSERT INTO delete_finalize_state (threadId, firstAskedAt, doneAt, lastError) VALUES (?, ?, ?, NULL) ON CONFLICT(threadId) DO UPDATE SET doneAt = excluded.doneAt, lastError = NULL",
      ).run(threadId, now, now);
    },
    recordError(threadId, error) {
      db.prepare(
        "UPDATE delete_finalize_state SET lastError = ? WHERE threadId = ?",
      ).run(error, threadId);
    },
  };
}
