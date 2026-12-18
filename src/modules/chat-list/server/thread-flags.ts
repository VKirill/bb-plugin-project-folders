import type Database from "better-sqlite3";

interface ThreadFlagRow {
  threadId: string;
  flaggedAt: number;
}

export function listThreadFlags(
  db: Database.Database,
): Record<string, number> {
  const flags: Record<string, number> = {};
  for (const row of db
    .prepare("SELECT threadId, flaggedAt FROM thread_flags")
    .all() as ThreadFlagRow[]) {
    flags[row.threadId] = row.flaggedAt;
  }
  return flags;
}

/** Returns the number of rows whose flag state actually changed. */
export function setThreadFlags(
  db: Database.Database,
  args: { threadIds: readonly string[]; flagged: boolean },
): number {
  const ids = [...new Set(args.threadIds)];
  if (ids.length === 0) return 0;
  if (args.flagged) {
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
  const remove = db.prepare("DELETE FROM thread_flags WHERE threadId = ?");
  return db.transaction(() => {
    let changed = 0;
    for (const threadId of ids) {
      changed += remove.run(threadId).changes;
    }
    return changed;
  })();
}

export function removeThreadFlag(
  db: Database.Database,
  threadId: string,
): boolean {
  return (
    db.prepare("DELETE FROM thread_flags WHERE threadId = ?").run(threadId)
      .changes > 0
  );
}
