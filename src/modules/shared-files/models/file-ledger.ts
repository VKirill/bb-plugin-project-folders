import { setBounded } from "./bounded-map";

/** How long a close keeps a file from being pulled out of chats that still save it. */
const TTL_MS = 10 * 60_000;
const LIMIT = 2_000;

type FileState = "open" | "closed";

interface Entry {
  state: FileState;
  version: number;
  at: number;
  paneId: string;
}

/**
 * The last user action per file in one project, ordered by a server version.
 * A pane sends the version it knew when it saw a change. An action another pane
 * recorded after that version is newer, however late the report arrives.
 */
export function makeFileLedger(now: () => number) {
  // Starts from the clock, so versions keep growing across server restarts.
  let version = now();
  const entries = new Map<string, Entry>();

  return {
    version: () => version,
    tick: () => (version += 1),
    latest: (key: string): Entry | undefined => entries.get(key),
    /** Records the action, or returns false when another pane's newer one stands. */
    record(
      key: string,
      state: FileState,
      base: number,
      paneId: string,
    ): boolean {
      const last = entries.get(key);
      // One pane reports in order, possibly before it learns its own last version.
      if (last && last.paneId !== paneId && last.version > base) return false;
      version += 1;
      setBounded(entries, key, { state, version, at: now(), paneId }, LIMIT);
      return true;
    },
    recentlyClosed(key: string): boolean {
      const last = entries.get(key);
      return last?.state === "closed" && now() - last.at <= TTL_MS;
    },
  };
}
