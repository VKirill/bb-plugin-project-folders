import type Database from "better-sqlite3";

export function listThreadFlags(
  db: Database.Database,
): Record<string, number> {
  const flags: Record<string, number> = {};
  for (const row of db
    .prepare("SELECT threadId, flaggedAt FROM thread_flags")
    .all() as { threadId: string; flaggedAt: number }[]) {
    flags[row.threadId] = row.flaggedAt;
  }
  return flags;
}

export function setThreadFlags(
  db: Database.Database,
  args: { threadIds: readonly string[]; flagged: boolean },
): void {
  const ids = [...new Set(args.threadIds)];
  if (ids.length === 0) return;
  if (args.flagged) {
    const insert = db.prepare(
      "INSERT OR IGNORE INTO thread_flags (threadId, flaggedAt) VALUES (?, ?)",
    );
    const now = Date.now();
    db.transaction(() => {
      for (const threadId of ids) insert.run(threadId, now);
    })();
    return;
  }
  const remove = db.prepare("DELETE FROM thread_flags WHERE threadId = ?");
  db.transaction(() => {
    for (const threadId of ids) remove.run(threadId);
  })();
}
