import { setBounded } from "./bounded-map";
import { fileIdentity, identityKey, type SharedFileTab } from "./file-tabs";

const CLOSED_LIMIT = 500;

interface ThreadHistory {
  projectId: string;
  revision: number;
  /** Tab id → file and revision in the last saved list. */
  open: Map<string, string>;
  /** Tab id → file and revision it held right before it was closed. */
  closed: Map<string, string>;
}

/**
 * Follows the saved tab lists of each chat. BB keeps a tab's id when it switches
 * to another revision of the file and raises the list revision by one per save,
 * so what a tab held when it closed is certain only between adjacent revisions.
 */
export function makeTabHistory() {
  const threads = new Map<string, ThreadHistory>();

  return {
    projectOf: (threadId: string) => threads.get(threadId)?.projectId,
    threadsOf: (projectId: string) =>
      Array.from(threads)
        .filter(([, thread]) => thread.projectId === projectId)
        .map(([id]) => id),
    forget: (threadId: string) => {
      threads.delete(threadId);
    },
    observe(
      projectId: string,
      threadId: string,
      snapshot: { revision: number; tabs: readonly SharedFileTab[] },
      pluginWrite = false,
    ): void {
      const known = threads.get(threadId);
      const last = known?.projectId === projectId ? known : undefined;
      if (last && snapshot.revision <= last.revision) return;
      const open = new Map<string, string>();
      for (const tab of snapshot.tabs) {
        const identity = fileIdentity(tab, projectId);
        if (identity) open.set(tab.id, identityKey(identity));
      }
      // After a missed save any id may have held another revision meanwhile.
      const closed =
        last && snapshot.revision === last.revision + 1
          ? last.closed
          : new Map<string, string>();
      if (last && closed === last.closed) {
        const ids = new Set(snapshot.tabs.map((tab) => tab.id));
        // Reuse starts a new lifetime. Only our own matching copy can
        // reappear before the pane reports the original removal.
        for (const id of ids) {
          if (!pluginWrite || !open.has(id) || closed.get(id) !== open.get(id))
            closed.delete(id);
        }
        for (const [id, key] of last.open) {
          if (ids.has(id)) continue;
          setBounded(closed, id, key, CLOSED_LIMIT);
        }
      }
      threads.set(threadId, {
        projectId,
        revision: snapshot.revision,
        open,
        closed,
      });
    },
    /** The file a closed tab certainly held, or undefined when that is ambiguous. */
    takeClosedFile(threadId: string, tabId: string) {
      const closed = threads.get(threadId)?.closed;
      const key = closed?.get(tabId);
      closed?.delete(tabId);
      return key;
    },
  };
}
