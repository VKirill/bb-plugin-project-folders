import { setBounded } from "./bounded-map";
import { fileIdentity, identityKey, type SharedFileTab } from "./file-tabs";

const CLOSED_LIMIT = 500;

interface ClosedTab {
  key: string;
  revision: number;
}

interface ThreadHistory {
  projectId: string;
  revision: number;
  /** Tab id → file and revision in the last saved list. */
  open: Map<string, string>;
  /** Tab id → file and revision it held right before it was closed. */
  closed: Map<string, ClosedTab>;
  /**
   * Closed tab ids that reappeared with the same file key on a non-plugin
   * observation, awaiting confirmation from an in-flight plugin write at that
   * exact revision.
   */
  reappeared: Map<string, { revision: number; key: string; closedRevision: number }>;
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
      if (last && snapshot.revision <= last.revision) {
        // Storage lookup can recover without a BB save. Fill gaps only:
        // the same revision cannot prove a close or a change of identity.
        if (snapshot.revision === last.revision) {
          for (const tab of snapshot.tabs) {
            if (last.open.has(tab.id)) continue;
            const identity = fileIdentity(tab, projectId);
            if (identity) last.open.set(tab.id, identityKey(identity));
          }
        }
        if (!pluginWrite) return;
        // A refresh can observe our write (and even a later unrelated save)
        // before updateTabs returns. Confirm the pending close only when the
        // tab still holds the exact same file key since that revision.
        for (const tab of snapshot.tabs) {
          const pending = last.reappeared.get(tab.id);
          if (!pending || pending.revision !== snapshot.revision) continue;
          const identity = fileIdentity(tab, projectId);
          const key = identity ? identityKey(identity) : null;
          if (key === pending.key && last.open.get(tab.id) === pending.key) {
            setBounded(
              last.closed,
              tab.id,
              { key: pending.key, revision: pending.closedRevision },
              CLOSED_LIMIT,
            );
            last.reappeared.delete(tab.id);
          }
        }
        return;
      }
      const open = new Map<string, string>();
      for (const tab of snapshot.tabs) {
        const identity = fileIdentity(tab, projectId);
        if (identity) open.set(tab.id, identityKey(identity));
      }
      // After a missed save any id may have held another revision meanwhile.
      const adjacent = Boolean(last && snapshot.revision === last.revision + 1);
      const closed = adjacent ? last!.closed : new Map<string, ClosedTab>();
      const reappeared = adjacent
        ? last!.reappeared
        : new Map<string, { revision: number; key: string; closedRevision: number }>();
      if (last && adjacent) {
        const ids = new Set(snapshot.tabs.map((tab) => tab.id));
        for (const [id, pending] of reappeared) {
          if (!ids.has(id) || open.get(id) !== pending.key) {
            reappeared.delete(id);
          }
        }
        // Reuse starts a new lifetime. Only our own matching copy can
        // reappear before the pane reports the original removal; once present,
        // unrelated saves that leave it unchanged keep the pending close.
        for (const id of ids) {
          const closedEntry = closed.get(id);
          if (!closedEntry) continue;
          const openKey = open.get(id);
          if (!openKey || openKey !== closedEntry.key) {
            closed.delete(id);
            continue;
          }
          if (last.open.get(id) === closedEntry.key || pluginWrite) continue;
          closed.delete(id);
          setBounded(
            reappeared,
            id,
            {
              revision: snapshot.revision,
              key: closedEntry.key,
              closedRevision: closedEntry.revision,
            },
            CLOSED_LIMIT,
          );
        }
        for (const [id, key] of last.open) {
          if (ids.has(id)) continue;
          setBounded(
            closed,
            id,
            { key, revision: snapshot.revision },
            CLOSED_LIMIT,
          );
        }
      } else if (last && !pluginWrite && snapshot.revision === last.revision + 2) {
        // A refresh may jump past our in-flight plugin write if an unrelated
        // save landed immediately after it. Allow that exact revision to confirm.
        for (const [id, closedEntry] of last.closed) {
          if (open.get(id) === closedEntry.key) {
            setBounded(
              reappeared,
              id,
              {
                revision: last.revision + 1,
                key: closedEntry.key,
                closedRevision: closedEntry.revision,
              },
              CLOSED_LIMIT,
            );
          }
        }
      }
      threads.set(threadId, {
        projectId,
        revision: snapshot.revision,
        open,
        closed,
        reappeared,
      });
    },
    /** Read-only peek at the file a closed tab certainly held. */
    closedFile: (threadId: string, tabId: string) =>
      threads.get(threadId)?.closed.get(tabId)?.key,
    /** Clears a synthetic close recorded by a repair write at that exact revision. */
    clearClosed(
      threadId: string,
      tabId: string,
      key: string,
      revision: number,
    ): void {
      const thread = threads.get(threadId);
      if (!thread) return;
      const entry = thread.closed.get(tabId);
      if (entry && entry.key === key && entry.revision === revision) {
        thread.closed.delete(tabId);
      }
      const pending = thread.reappeared.get(tabId);
      if (
        pending &&
        pending.key === key &&
        pending.closedRevision === revision
      ) {
        thread.reappeared.delete(tabId);
      }
    },
    /** The file a closed tab certainly held, or undefined when that is ambiguous. */
    takeClosedFile(threadId: string, tabId: string) {
      const thread = threads.get(threadId);
      const key = thread?.closed.get(tabId)?.key;
      thread?.closed.delete(tabId);
      thread?.reappeared.delete(tabId);
      return key;
    },
  };
}
