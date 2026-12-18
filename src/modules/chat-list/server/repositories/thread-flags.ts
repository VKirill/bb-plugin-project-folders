import type Database from "better-sqlite3";

interface ThreadFlagRow {
  threadId: string;
  flaggedAt: number;
}

export interface ThreadFlagsRepository {
  list(): Record<string, number>;
  set(
    threadIds: readonly string[],
    flagged: boolean,
  ): number;
  remove(threadId: string): boolean;
}

export function makeThreadFlagsRepository(
  db: Database.Database,
): ThreadFlagsRepository {
  return {
    list() {
      const flags: Record<string, number> = {};
      for (const row of db
        .prepare("SELECT threadId, flaggedAt FROM thread_flags")
        .all() as ThreadFlagRow[]) {
        flags[row.threadId] = row.flaggedAt;
      }
      return flags;
    },

    set(threadIds, flagged) {
      const ids = [...new Set(threadIds)];
      if (ids.length === 0) return 0;
      if (flagged) {
        const now = Date.now();
        const insert = db.prepare(
          "INSERT INTO thread_flags (threadId, flaggedAt) VALUES (?, ?) ON CONFLICT(threadId) DO NOTHING",
        );
        return db.transaction(() => {
          let changed = 0;
          for (const threadId of ids) {
            changed += insert.run(threadId, now).changes;
          }
          return changed;
        })();
      }
      const remove = db.prepare(
        "DELETE FROM thread_flags WHERE threadId = ?",
      );
      return db.transaction(() => {
        let changed = 0;
        for (const threadId of ids) {
          changed += remove.run(threadId).changes;
        }
        return changed;
      })();
    },

    remove(threadId) {
      return (
        db.prepare("DELETE FROM thread_flags WHERE threadId = ?").run(threadId)
          .changes > 0
      );
    },
  };
}
