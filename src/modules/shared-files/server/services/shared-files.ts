import { setBounded } from "../../models/bounded-map";
import { makeFileLedger } from "../../models/file-ledger";
import {
  fileIdentity,
  identityKey,
  mergeFileTabs,
  removeFileTabs,
  unresolvedStoragePaths,
  type SharedFileTab,
} from "../../models/file-tabs";
import { makeTabHistory } from "../../models/tab-history";
import type {
  SharedFilesRepository,
  SharedFilesTabSnapshot,
  SharedFilesThreadRow,
} from "../repositories/thread-tabs";

export type {
  SharedFilesRepository,
  SharedFilesTabSnapshot,
  SharedFilesThreadRow,
} from "../repositories/thread-tabs";

export interface SharedFilesSyncInput {
  inheritedIds?: string[];
  removed?: string[];
  removedPaths?: Record<string, string>;
  projectId: string;
  threadId: string;
}

export interface SharedFilesChangedInput extends SharedFilesSyncInput {
  added: string[];
  removed: string[];
  visible: string[];
  base: number;
  paneId: string;
}

export interface SharedFilesSyncResult {
  inheritedSaved?: boolean;
  synced: boolean;
  version: number;
}

interface SharedFilesServiceOptions {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Tells every pane that a project has a newer version. */
  announce?: (projectId: string, version: number) => void;
  debug?: (message: string) => void;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const WRITE_RETRIES = 3;
const CONCURRENCY = 6;
/** Well above the 200 files one pull can copy, so unreported marks survive. */
const MARK_LIMIT = 500;

/** What this service last did to a file in a chat; its pane will report it back. */
type Mark =
  | { state: "open"; tabIds: Set<string>; version: number }
  | { state: "closed" };

interface RepairAddition {
  key: string;
  version: number;
  revision: number;
  /** First observed revision after `revision` where the repaired tab was absent. */
  endedAtRevision?: number;
}

interface RetiredTab {
  key: string;
  revision: number;
}

function isRevisionConflict(error: unknown): boolean {
  const row = error as {
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
  } | null;
  return (
    row?.code === "thread_tabs_conflict" ||
    row?.status === 409 ||
    row?.statusCode === 409
  );
}

/**
 * Coordinates every tab add/close inside the plugin server. Client panes only
 * report key diffs; they never copy a stale tab list themselves. The per-project
 * queue is the regression fix for a close racing an already-running pull, and
 * the ledger keeps a late or stale report from undoing a newer action.
 */
export function makeSharedFilesService(
  repository: SharedFilesRepository,
  options: SharedFilesServiceOptions = {},
) {
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const projectQueues = new Map<string, Promise<void>>();
  const ledgers = new Map<string, ReturnType<typeof makeFileLedger>>();
  const history = makeTabHistory();
  const marksByThread = new Map<string, Map<string, Mark>>();
  const repairedAddedByThread = new Map<string, Map<string, RepairAddition>>();
  const retiredByThread = new Map<string, Map<string, RetiredTab>>();

  function ledgerFor(projectId: string) {
    let ledger = ledgers.get(projectId);
    if (!ledger) {
      ledger = makeFileLedger(now);
      ledgers.set(projectId, ledger);
    }
    return ledger;
  }

  function marksFor(threadId: string) {
    let marks = marksByThread.get(threadId);
    if (!marks) {
      marks = new Map();
      marksByThread.set(threadId, marks);
    }
    return marks;
  }

  function repairedAddedFor(threadId: string) {
    let added = repairedAddedByThread.get(threadId);
    if (!added) {
      added = new Map();
      repairedAddedByThread.set(threadId, added);
    }
    return added;
  }

  function retiredFor(threadId: string) {
    let retired = retiredByThread.get(threadId);
    if (!retired) {
      retired = new Map();
      retiredByThread.set(threadId, retired);
    }
    return retired;
  }

  const closedKeyOf = (threadId: string) => (tabId: string) => {
    const closedKey = history.closedFile(threadId, tabId);
    if (closedKey) {
      options.debug?.(
        `[FIX] shared-files checked pending close for thread ${threadId}`,
      );
    }
    return closedKey;
  };

  const announce = (projectId: string) =>
    options.announce?.(projectId, ledgerFor(projectId).version());

  const result = (projectId: string, synced: boolean) => ({
    synced,
    version: ledgerFor(projectId).version(),
  });

  async function serialized<T>(
    projectId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = projectQueues.get(projectId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(operation);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    projectQueues.set(projectId, tail);
    void tail.finally(() => {
      if (projectQueues.get(projectId) === tail) {
        projectQueues.delete(projectId);
      }
    });
    return run;
  }

  const keyOf = (projectId: string, tab: SharedFileTab) => {
    const identity = fileIdentity(tab, projectId);
    return identity ? identityKey(identity) : null;
  };

  /** File key → all tab ids currently showing it. */
  const filesIn = (projectId: string, tabs: readonly SharedFileTab[]) => {
    const files = new Map<string, Set<string>>();
    for (const tab of tabs) {
      const key = keyOf(projectId, tab);
      if (!key) continue;
      let ids = files.get(key);
      if (!ids) {
        ids = new Set();
        files.set(key, ids);
      }
      ids.add(tab.id);
    }
    return files;
  };

  function observe(
    projectId: string,
    threadId: string,
    snapshot: SharedFilesTabSnapshot,
    pluginWrite = false,
  ) {
    history.observe(projectId, threadId, snapshot, pluginWrite);
    const ids = new Set(snapshot.tabs.map((tab) => tab.id));
    const repairedAdded = repairedAddedByThread.get(threadId);
    if (repairedAdded) {
      for (const [tabId, entry] of repairedAdded) {
        if (
          snapshot.revision > entry.revision &&
          !ids.has(tabId) &&
          (entry.endedAtRevision === undefined ||
            snapshot.revision < entry.endedAtRevision)
        ) {
          entry.endedAtRevision = snapshot.revision;
        }
      }
    }
    const retired = retiredByThread.get(threadId);
    if (retired) {
      for (const [tabId, entry] of retired) {
        if (snapshot.revision > entry.revision && ids.has(tabId)) {
          retired.delete(tabId);
        }
      }
    }
  }

  function mark(
    projectId: string,
    threadId: string,
    before: ReadonlyMap<string, ReadonlySet<string>>,
    after: ReadonlyMap<string, ReadonlySet<string>>,
    revision: number,
  ) {
    const marks = marksFor(threadId);
    const repairedAdded = repairedAddedFor(threadId);
    const retired = retiredFor(threadId);
    for (const [key, afterIds] of after) {
      const beforeIds = before.get(key);
      // Any tab present in the new state starts or continues a live lifetime;
      // invalidate any prior retirement for that ID.
      for (const tabId of afterIds) retired.delete(tabId);
      if (!beforeIds) {
        const version = ledgerFor(projectId).tick();
        setBounded(
          marks,
          key,
          { state: "open", tabIds: new Set(afterIds), version },
          MARK_LIMIT,
        );
        continue;
      }
      const existingMark = marks.get(key);
      let addedCount = 0;
      let retiredCount = 0;
      for (const tabId of beforeIds) {
        if (afterIds.has(tabId)) continue;
        history.clearClosed(threadId, tabId, key, revision);
        setBounded(retired, tabId, { key, revision }, MARK_LIMIT);
        repairedAdded.delete(tabId);
        if (existingMark?.state === "open") {
          existingMark.tabIds.delete(tabId);
          if (existingMark.tabIds.size === 0) marks.delete(key);
        }
        retiredCount += 1;
      }
      // Track only tab IDs newly introduced by a repair, not existing tabs
      // that remained after dropping an older duplicate.
      for (const tabId of afterIds) {
        if (beforeIds.has(tabId)) continue;
        const version = ledgerFor(projectId).tick();
        setBounded(
          repairedAdded,
          tabId,
          { key, version, revision },
          MARK_LIMIT,
        );
        addedCount += 1;
      }
      if (addedCount > 0 || retiredCount > 0) {
        options.debug?.(
          `[FIX] shared-files repair tracked ${addedCount} added and ${retiredCount} retired tab id(s) for thread ${threadId}`,
        );
      }
    }
    for (const [key, beforeIds] of before) {
      if (!after.has(key)) {
        for (const tabId of beforeIds) repairedAdded.delete(tabId);
        setBounded(marks, key, { state: "closed" }, MARK_LIMIT);
      }
    }
  }

  /** Drops what is remembered about a chat that left the project. */
  function forget(projectId: string, threadId: string) {
    if (history.projectOf(threadId) !== projectId) return;
    history.forget(threadId);
    marksByThread.delete(threadId);
    repairedAddedByThread.delete(threadId);
    retiredByThread.delete(threadId);
  }

  async function activeRows(
    projectId: string,
  ): Promise<SharedFilesThreadRow[]> {
    // Taken before the list, which may miss a chat first seen meanwhile.
    const known = history.threadsOf(projectId);
    const rows = (await repository.listThreads(projectId)).filter(
      (row) => row.projectId === projectId && row.archivedAt === null,
    );
    const active = new Set(rows.map((row) => row.id));
    for (const id of known) if (!active.has(id)) forget(projectId, id);
    return rows;
  }

  async function freshActiveRow(
    projectId: string,
    threadId: string,
  ): Promise<SharedFilesThreadRow | null> {
    const row = await repository.getThread(threadId);
    if (row && row.projectId === projectId && row.archivedAt === null) {
      return row;
    }
    forget(projectId, threadId);
    return null;
  }

  async function visitRows(
    rows: readonly SharedFilesThreadRow[],
    visit: (row: SharedFilesThreadRow) => Promise<void>,
  ): Promise<number> {
    let index = 0;
    let failures = 0;
    async function worker() {
      while (index < rows.length) {
        const row = rows[index++]!;
        try {
          await visit(row);
        } catch {
          failures += 1;
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(rows.length, CONCURRENCY) }, worker),
    );
    return failures;
  }

  async function modifyTabs(
    projectId: string,
    row: SharedFilesThreadRow,
    change: (
      tabs: readonly SharedFileTab[],
      environmentId: string | null,
    ) => SharedFileTab[],
  ): Promise<SharedFilesTabSnapshot | null> {
    for (let attempt = 0; ; attempt += 1) {
      const fresh = await freshActiveRow(projectId, row.id);
      if (!fresh) return null;
      const snapshot = await repository.getTabs(row.id);
      observe(projectId, row.id, snapshot);
      const next = change(snapshot.tabs, fresh.environmentId);
      if (next === snapshot.tabs) return snapshot;
      try {
        const stillActive = await freshActiveRow(projectId, row.id);
        if (!stillActive) return null;
        const updated = await repository.updateTabs({
          threadId: row.id,
          expectedRevision: snapshot.revision,
          tabs: next,
        });
        observe(projectId, row.id, updated, true);
        mark(
          projectId,
          row.id,
          filesIn(projectId, snapshot.tabs),
          filesIn(projectId, next),
          updated.revision,
        );
        announce(projectId);
        return updated;
      } catch (error) {
        if (attempt >= WRITE_RETRIES - 1 || !isRevisionConflict(error)) {
          throw error;
        }
      }
    }
  }

  async function pull(
    input: SharedFilesSyncInput,
  ): Promise<SharedFilesSyncResult> {
    return serialized(input.projectId, async () => {
      const current = await freshActiveRow(input.projectId, input.threadId);
      if (!current) return result(input.projectId, false);
      const rows = await activeRows(input.projectId);

      // Every file this chat saved since the pull began. One that disappears
      // was closed by its user, whose report still waits behind this pull.
      const excluded = new Set(input.removed);
      const removedPaths = input.removedPaths
        ? new Map(Object.entries(input.removedPaths))
        : null;
      const excludedPaths = new Set<string>();
      const seen = new Set<string>();
      const look = (tabs: readonly SharedFileTab[]) => {
        for (const key of filesIn(input.projectId, tabs).keys()) seen.add(key);
      };
      const start = await repository.getTabs(current.id, Boolean(removedPaths?.size));
      observe(input.projectId, current.id, start);
      look(start.tabs);

      const pendingPaths = unresolvedStoragePaths(start.tabs, current.id);
      const startIds = new Set(start.tabs.map((tab) => tab.id));
      const retired = retiredFor(current.id);
      for (const id of excluded) {
        if (startIds.has(id)) continue;
        if (retired.has(id)) continue;
        const closedKey = history.closedFile(current.id, id);
        if (closedKey) {
          seen.add(closedKey);
          continue;
        }
        const removedPath = removedPaths?.get(id);
        if (removedPath) {
          excludedPaths.add(removedPath);
          pendingPaths.add(removedPath);
          continue;
        }
        // Without a known identity or path, an equivalent view under another
        // tab id could restore the closed file. Defer this pull safely.
        options.debug?.(
          `[FIX] shared-files pull deferred: unidentified pending removal for thread ${current.id}`,
        );
        return result(input.projectId, false);
      }

      const incoming = new Map<string, SharedFileTab>();
      let failures = await visitRows(
        rows.filter((row) => row.id !== current.id),
        async (row) => {
          if (!(await freshActiveRow(input.projectId, row.id))) return;
          const snapshot = await repository.getTabs(row.id);
          observe(input.projectId, row.id, snapshot);
          for (const tab of snapshot.tabs) {
            if (excluded.has(tab.id)) continue;
            if (incoming.size >= 200) break;
            const identity = fileIdentity(tab, input.projectId);
            if (!identity) continue;
            if (excludedPaths.has(identity.path)) continue;
            const key = identityKey(identity);
            if (seen.has(key)) continue;
            if (ledgerFor(input.projectId).recentlyClosed(key)) continue;
            if (!incoming.has(key)) incoming.set(key, tab);
          }
        },
      );
      if (excluded.size > 0) {
        options.debug?.(
          `[FIX] shared-files pull filtered ${excluded.size} pending removals for thread ${current.id}`,
        );
      }

      try {
        await modifyTabs(input.projectId, current, (tabs, environmentId) => {
          look(tabs);
          const missing = Array.from(incoming).flatMap(([key, tab]) =>
            seen.has(key) ? [] : [tab],
          );
          return mergeFileTabs(tabs, missing, input.projectId, environmentId, {
            threadId: current.id,
            pendingPaths,
            closedKeyOf: closedKeyOf(current.id),
            root: repository.storageRootHint?.(current.id, environmentId),
          });
        });
      } catch {
        failures += 1;
      }
      if (failures > 0) {
        throw new Error(`shared file tab synchronization failed (${failures})`);
      }
      return result(input.projectId, true);
    });
  }

  async function changed(
    input: SharedFilesChangedInput,
  ): Promise<SharedFilesSyncResult> {
    return serialized(input.projectId, async () => {
      const current = await freshActiveRow(input.projectId, input.threadId);
      if (!current) return result(input.projectId, false);
      const rows = await activeRows(input.projectId);

      const addedIds = new Set(input.added);
      let snapshot = await repository.getTabs(current.id);
      observe(input.projectId, current.id, snapshot);
      for (const delay of [80, 220, 500]) {
        const ids = new Set(snapshot.tabs.map((tab) => tab.id));
        const additionsSaved = input.added.every((id) => ids.has(id));
        const removalsSaved = input.removed.every((id) => !ids.has(id));
        if (additionsSaved && removalsSaved) break;
        await sleep(delay);
        if (!(await freshActiveRow(input.projectId, current.id))) {
          return result(input.projectId, false);
        }
        snapshot = await repository.getTabs(current.id);
        observe(input.projectId, current.id, snapshot);
      }
      if (!(await freshActiveRow(input.projectId, current.id))) {
        return result(input.projectId, false);
      }
      const ledger = ledgerFor(input.projectId);
      const marks = marksFor(current.id);
      const repairedAdded = repairedAddedFor(current.id);
      const retired = retiredFor(current.id);
      const closedKeys = new Set<string>();
      /** Files to drop from this chat, because a close outranks its tab. */
      const staleKeys = new Set<string>();

      for (const id of input.removed) {
        repairedAdded.delete(id);
        // Without a certain file and revision the close stays in this chat.
        const key = history.takeClosedFile(current.id, id);
        if (!key) {
          if (retired.has(id)) {
            options.debug?.(
              `[FIX] shared-files suppressed retired repair removal echo for thread ${current.id}`,
            );
          }
          continue;
        }
        const mark = marks.get(key);
        const live = snapshot.tabs.filter(
          (tab) => keyOf(input.projectId, tab) === key,
        );
        // Our copy landed after the user closed the file, so the close stands.
        const copiedSince =
          live.length > 0 &&
          mark?.state === "open" &&
          mark.version > input.base &&
          live.every((tab) => mark.tabIds.has(tab.id));
        // Otherwise a saved tab means a viewer switch, not a close.
        if (!copiedSince && (live.length || snapshot.tabs.some((tab) => tab.id === id)))
          continue;
        if (mark?.state === "closed") continue;
        marks.delete(key);
        if (ledger.record(key, "closed", input.base, input.paneId)) {
          closedKeys.add(key);
        }
        if (copiedSince && ledger.latest(key)?.state === "closed") {
          staleKeys.add(key);
        }
      }

      const opened = snapshot.tabs.filter((tab) => {
        if (!addedIds.has(tab.id)) return false;
        const key = keyOf(input.projectId, tab);
        if (!key || staleKeys.has(key)) return false;
        const repaired = repairedAdded.get(tab.id);
        if (repaired) {
          if (
            repaired.endedAtRevision !== undefined &&
            snapshot.revision >= repaired.endedAtRevision
          ) {
            repairedAdded.delete(tab.id);
          } else if (snapshot.revision >= repaired.revision) {
            // Keep suppression for every snapshot from the repaired tab's
            // lifetime, even if a concurrent refresh already saw a later close.
            if (repaired.endedAtRevision === undefined && repaired.key === key) {
              const latest = ledger.latest(key);
              if (latest?.state === "closed" && latest.version > repaired.version) {
                staleKeys.add(key);
              }
            }
            options.debug?.(
              `[FIX] shared-files suppressed repair addition echo for thread ${current.id}`,
            );
            return false;
          }
        }
        const mark = marks.get(key);
        if (mark?.state === "open" && mark.tabIds.has(tab.id)) {
          // Our own copy, not a user action; drop it if the file closed since.
          const latest = ledger.latest(key);
          if (latest?.state === "closed" && latest.version > mark.version) {
            staleKeys.add(key);
          }
          return false;
        }
        if (ledger.record(key, "open", input.base, input.paneId)) {
          marks.delete(key);
          retired.delete(tab.id);
          return true;
        }
        if (ledger.latest(key)?.state === "closed") staleKeys.add(key);
        return false;
      });
      if (closedKeys.size > 0 || opened.length > 0) announce(input.projectId);

      let failures = 0;
      if (opened.length > 0) {
        const visible = new Set(input.visible);
        failures += await visitRows(
          rows.filter((row) => row.id !== current.id && visible.has(row.id)),
          async (row) => {
            await modifyTabs(input.projectId, row, (tabs, environmentId) =>
              mergeFileTabs(tabs, opened, input.projectId, environmentId, {
                threadId: row.id,
                closedKeyOf: closedKeyOf(row.id),
                root: repository.storageRootHint?.(row.id, environmentId),
              }),
            );
          },
        );
      }

      if (staleKeys.size > 0) {
        failures += await visitRows([current], async (row) => {
          await modifyTabs(input.projectId, row, (tabs, environmentId) =>
            removeFileTabs(tabs, staleKeys, input.projectId, environmentId),
          );
        });
      }

      if (closedKeys.size > 0) {
        failures += await visitRows(
          rows.filter((row) => row.id !== current.id),
          async (row) => {
            await modifyTabs(input.projectId, row, (tabs, environmentId) =>
              removeFileTabs(tabs, closedKeys, input.projectId, environmentId),
            );
          },
        );
      }

      if (failures > 0) {
        throw new Error(`shared file tab synchronization failed (${failures})`);
      }
      return result(input.projectId, true);
    });
  }

  async function watch(
    input: SharedFilesSyncInput,
  ): Promise<SharedFilesSyncResult> {
    const current = await freshActiveRow(input.projectId, input.threadId);
    if (!current) return result(input.projectId, false);
    const snapshot = await repository.getTabs(current.id);
    observe(input.projectId, current.id, snapshot);
    const response = result(input.projectId, true);
    if (!input.inheritedIds) return response;
    const saved = new Set(snapshot.tabs.map((tab) => tab.id));
    return { ...response, inheritedSaved: input.inheritedIds.every((id) => saved.has(id)) };
  }

  /** Reads a chat's tabs after each save, so its history has no gaps. */
  async function refresh(threadId: string): Promise<void> {
    const projectId = history.projectOf(threadId);
    if (!projectId) return;
    const snapshot = await repository.getTabs(threadId);
    if (history.projectOf(threadId) === projectId) {
      observe(projectId, threadId, snapshot);
    }
  }

  return { watch, pull, changed, refresh };
}
