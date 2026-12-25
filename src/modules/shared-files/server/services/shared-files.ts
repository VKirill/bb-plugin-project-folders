import {
  fileIdentity,
  identityKey,
  mergeFileTabs,
  removeFileTabs,
  type SharedFileTab,
} from "../../models/file-tabs";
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
  projectId: string;
  threadId: string;
}

export interface SharedFilesChangedInput extends SharedFilesSyncInput {
  added: string[];
  removed: string[];
  visible: string[];
}

export interface SharedFilesSyncResult {
  synced: boolean;
}

interface SharedFilesServiceOptions {
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const WRITE_RETRIES = 3;
const CONCURRENCY = 6;
const REMEMBERED_KEYS_PER_THREAD = 500;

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
 * queue is the regression fix for a close racing an already-running pull.
 */
export function makeSharedFilesService(
  repository: SharedFilesRepository,
  options: SharedFilesServiceOptions = {},
) {
  const sleep = options.sleep ?? defaultSleep;
  const projectQueues = new Map<string, Promise<void>>();
  const remembered = new Map<string, Map<string, string>>();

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

  const cacheId = (projectId: string, threadId: string) =>
    `${projectId}\0${threadId}`;

  function remember(
    projectId: string,
    threadId: string,
    tabs: readonly SharedFileTab[],
  ) {
    const id = cacheId(projectId, threadId);
    let cache = remembered.get(id);
    if (!cache) {
      cache = new Map();
      remembered.set(id, cache);
    }
    for (const tab of tabs) {
      const identity = fileIdentity(tab, projectId);
      if (!identity) continue;
      cache.delete(tab.id);
      cache.set(tab.id, identityKey(identity));
    }
    while (cache.size > REMEMBERED_KEYS_PER_THREAD) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  function activeRows(
    rows: readonly SharedFilesThreadRow[],
    projectId: string,
  ): SharedFilesThreadRow[] {
    return rows.filter(
      (row) => row.projectId === projectId && row.archivedAt === null,
    );
  }

  async function freshActiveRow(
    projectId: string,
    threadId: string,
  ): Promise<SharedFilesThreadRow | null> {
    const row = await repository.getThread(threadId);
    return row &&
      row.projectId === projectId &&
      row.archivedAt === null
      ? row
      : null;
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
      remember(projectId, row.id, snapshot.tabs);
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
        remember(projectId, row.id, updated.tabs);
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
      if (!current) return { synced: false };
      const rows = activeRows(
        await repository.listThreads(input.projectId),
        input.projectId,
      );

      const incoming = new Map<string, SharedFileTab>();
      let failures = await visitRows(
        rows.filter((row) => row.id !== current.id),
        async (row) => {
          if (!(await freshActiveRow(input.projectId, row.id))) return;
          const snapshot = await repository.getTabs(row.id);
          remember(input.projectId, row.id, snapshot.tabs);
          for (const tab of snapshot.tabs) {
            if (incoming.size >= 200) break;
            const identity = fileIdentity(tab, input.projectId);
            if (!identity) continue;
            const key = identityKey(identity);
            if (!incoming.has(key)) incoming.set(key, tab);
          }
        },
      );

      try {
        await modifyTabs(input.projectId, current, (tabs, environmentId) =>
          mergeFileTabs(tabs, incoming.values(), input.projectId, environmentId),
        );
      } catch {
        failures += 1;
      }
      if (failures > 0) {
        throw new Error(`shared file tab synchronization failed (${failures})`);
      }
      return { synced: true };
    });
  }

  async function changed(
    input: SharedFilesChangedInput,
  ): Promise<SharedFilesSyncResult> {
    return serialized(input.projectId, async () => {
      const current = await freshActiveRow(input.projectId, input.threadId);
      if (!current) return { synced: false };
      const rows = activeRows(
        await repository.listThreads(input.projectId),
        input.projectId,
      );

      const addedIds = new Set(input.added);
      const removedIds = new Set(input.removed);
      let snapshot = await repository.getTabs(current.id);
      for (const delay of [80, 220, 500]) {
        const ids = new Set(snapshot.tabs.map((tab) => tab.id));
        const additionsSaved = input.added.every((id) => ids.has(id));
        const removalsSaved = input.removed.every((id) => !ids.has(id));
        if (additionsSaved && removalsSaved) break;
        await sleep(delay);
        if (!(await freshActiveRow(input.projectId, current.id))) {
          return { synced: false };
        }
        snapshot = await repository.getTabs(current.id);
      }
      if (!(await freshActiveRow(input.projectId, current.id))) {
        return { synced: false };
      }
      remember(input.projectId, current.id, snapshot.tabs);

      const cache = remembered.get(cacheId(input.projectId, current.id));
      const closedKeys = new Set<string>();
      for (const id of removedIds) {
        const key = cache?.get(id);
        if (key) closedKeys.add(key);
      }

      // A viewer switch removes one representation and opens another for the
      // same file. If the file is still present in BB's saved revision, it is
      // not a project-wide close.
      const liveIds = new Set(snapshot.tabs.map((tab) => tab.id));
      for (const id of Array.from(removedIds)) {
        if (liveIds.has(id)) removedIds.delete(id);
      }
      for (const tab of snapshot.tabs) {
        const identity = fileIdentity(tab, input.projectId);
        if (identity) closedKeys.delete(identityKey(identity));
      }

      const opened = snapshot.tabs.filter((tab) => {
        if (!addedIds.has(tab.id)) return false;
        return fileIdentity(tab, input.projectId) !== null;
      });

      let failures = 0;
      if (opened.length > 0) {
        const visible = new Set(input.visible);
        failures += await visitRows(
          rows.filter((row) => row.id !== current.id && visible.has(row.id)),
          async (row) => {
            await modifyTabs(input.projectId, row, (tabs, environmentId) =>
              mergeFileTabs(tabs, opened, input.projectId, environmentId),
            );
          },
        );
      }

      if (removedIds.size > 0 || closedKeys.size > 0) {
        failures += await visitRows(
          rows.filter((row) => row.id !== current.id),
          async (row) => {
            await modifyTabs(input.projectId, row, (tabs, environmentId) =>
              removeFileTabs(
                tabs,
                { ids: removedIds, keys: closedKeys },
                input.projectId,
                environmentId,
              ),
            );
          },
        );
      }

      if (failures > 0) {
        throw new Error(`shared file tab synchronization failed (${failures})`);
      }
      return { synced: true };
    });
  }

  return { pull, changed };
}
