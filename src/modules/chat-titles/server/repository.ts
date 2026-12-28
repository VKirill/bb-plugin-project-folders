import type Database from "better-sqlite3";
import {
  defaultChatTitlesConfig,
  parseChatTitlesConfig,
  type ChatTitlesConfig,
} from "../models/config";
import type { TitleRecord } from "../models/policy";

export const CHAT_TITLES_MIGRATION = `CREATE TABLE IF NOT EXISTS chat_titles (threadId TEXT PRIMARY KEY, observed TEXT, manual INTEGER NOT NULL, done INTEGER NOT NULL, written TEXT, previous TEXT, attempts INTEGER NOT NULL, nextAttemptAt INTEGER NOT NULL, lastError TEXT, failedAt INTEGER NOT NULL)`;

const FAILURE_LIMIT = 10;

type Row = Omit<TitleRecord, "manual" | "done"> & {
  manual: number;
  done: number;
};

export function makeChatTitlesRepository(db: Database.Database) {
  return {
    /** Read every time: a backup import rewrites the row behind our back. */
    config(): ChatTitlesConfig {
      const row = db
        .prepare("SELECT data FROM preferences WHERE key='chat_titles'")
        .get() as { data: string } | undefined;
      if (!row) return defaultChatTitlesConfig;
      try {
        return parseChatTitlesConfig(JSON.parse(row.data));
      } catch {
        return defaultChatTitlesConfig;
      }
    },
    saveConfig(config: ChatTitlesConfig) {
      db.prepare(
        "INSERT INTO preferences (key, data) VALUES ('chat_titles', ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(JSON.stringify(config));
    },
    get(threadId: string): TitleRecord | null {
      const row = db
        .prepare("SELECT * FROM chat_titles WHERE threadId=?")
        .get(threadId) as Row | undefined;
      return row ? { ...row, manual: !!row.manual, done: !!row.done } : null;
    },
    put(record: TitleRecord) {
      db.prepare(
        `INSERT OR REPLACE INTO chat_titles (threadId, observed, manual, done, written, previous, attempts, nextAttemptAt, lastError, failedAt)
         VALUES (@threadId, @observed, @manual, @done, @written, @previous, @attempts, @nextAttemptAt, @lastError, @failedAt)`,
      ).run({
        ...record,
        manual: Number(record.manual),
        done: Number(record.done),
      });
    },
    remove(threadId: string): boolean {
      return (
        db.prepare("DELETE FROM chat_titles WHERE threadId=?").run(threadId)
          .changes > 0
      );
    },
    resetFailures() {
      db.prepare(
        "UPDATE chat_titles SET attempts=0, nextAttemptAt=0, lastError=NULL, failedAt=0 WHERE lastError IS NOT NULL",
      ).run();
    },
    undo(threadIds: string[]): Record<string, string> {
      if (!threadIds.length) return {};
      const rows = db
        .prepare(
          "SELECT threadId, written FROM chat_titles WHERE written IS NOT NULL AND threadId IN (SELECT value FROM json_each(?))",
        )
        .all(JSON.stringify(threadIds)) as {
        threadId: string;
        written: string;
      }[];
      return Object.fromEntries(rows.map((r) => [r.threadId, r.written]));
    },
    failures() {
      return db
        .prepare(
          "SELECT threadId, observed AS title, lastError AS error, attempts FROM chat_titles WHERE lastError IS NOT NULL ORDER BY failedAt DESC LIMIT ?",
        )
        .all(FAILURE_LIMIT) as {
        threadId: string;
        title: string | null;
        error: string;
        attempts: number;
      }[];
    },
  };
}
