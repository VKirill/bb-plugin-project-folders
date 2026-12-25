import type Database from "better-sqlite3";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { listAll } from "../../../../list-all";
import {
  NOTIFICATION_LEVELS,
  projectKey,
  type FolderNotificationChoice,
  type ItemStyles,
  type NotificationLevel,
} from "../../../../preferences";
import {
  collectCascadeSubtreeFolderIds,
  decideThreadNotificationUpdate,
  resolveFolderNotification,
  selectCascadeTargetThreads,
  type FolderNodeRef,
  type NotificationTarget,
} from "../models/cascade";

const PUSH_NOTIFICATIONS_PLUGIN_ID = "push-notifications";
const LIST_BATCH_SIZE = 200;
const SET_CONCURRENCY = 8;

const ownLevelSchema = z.enum(["inherit", ...NOTIFICATION_LEVELS]);
const threadInputsSchema = z.object({
  own: ownLevelSchema,
});
const listNotificationsOutputSchema = z.object({
  threads: z.record(z.string(), threadInputsSchema),
});
const setNotificationOutputSchema = z.unknown();

export interface NotificationSyncResult {
  readonly available: boolean;
  readonly applied: number;
  readonly preserved: number;
}

export interface SyncableThread {
  readonly id: string;
  readonly projectId: string;
  readonly parentThreadId?: string | null;
  readonly archivedAt?: number | null;
  readonly environmentId: string | null;
  readonly workEnvironmentIds?: readonly string[] | null;
  readonly experimental_workEnvironmentIds?: readonly string[] | null;
}

export interface FolderNotificationsSyncDeps {
  readonly db: Database.Database;
  readonly sdk: BbPluginApi["sdk"];
  readonly log: BbPluginApi["log"];
  readonly folders: () => readonly FolderNodeRef[];
  readonly readItemStyles: () => ItemStyles;
  readonly groupIncludes?: (groupId:string,childId:string)=>boolean;
  readonly projectGroupMembers?: () => Readonly<Record<string, string>>;
  readonly resolvePlaces: () => Readonly<Record<string, string>>;
  readonly resolveBindings: () => Promise<Readonly<Record<string, string>>>;
  readonly resolveNaturalFolder: (threadId: string) => Promise<string | null>;
  readonly threadEnvironmentIds: (thread: {
    environmentId: string | null;
    workEnvironmentIds?: readonly string[] | null;
    experimental_workEnvironmentIds?: readonly string[] | null;
  }) => readonly string[];
}

function isUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: unknown }).status;
  if (status === 404 || status === 503) return true;
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown }).message === "string"
        ? (error as { message: string }).message
        : "";
  return /not found|not running|disabled|unavailable|no plugin|unknown plugin|not installed/i.test(
    message,
  );
}

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let index = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const current = items[index++]!;
        await worker(current);
      }
    },
  );
  await Promise.all(runners);
}

export function createFolderNotificationsSync(
  deps: FolderNotificationsSyncDeps,
) {
  const {
    db,
    sdk,
    log,
    folders,
    readItemStyles,
    groupIncludes = (a,b)=>a===b,
    projectGroupMembers,
    resolvePlaces,
    resolveBindings,
    resolveNaturalFolder,
    threadEnvironmentIds,
  } = deps;

  const threadLocks = new Map<string, Promise<void>>();

  function withThreadLock<T>(
    threadId: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const previous = threadLocks.get(threadId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => next);
    threadLocks.set(threadId, tail);
    return previous
      .catch(() => undefined)
      .then(work)
      .finally(() => {
        release();
        if (threadLocks.get(threadId) === tail) {
          threadLocks.delete(threadId);
        }
      });
  }

  function getManagedLevel(threadId: string): NotificationLevel | null {
    const row = db
      .prepare(
        "SELECT level FROM managed_thread_notifications WHERE threadId=?",
      )
      .get(threadId) as { level: string } | undefined;
    if (!row) return null;
    const parsed = z.enum(NOTIFICATION_LEVELS).safeParse(row.level);
    return parsed.success ? parsed.data : null;
  }

  function setManagedLevel(
    threadId: string,
    level: NotificationLevel | null,
  ): void {
    if (level === null) {
      db.prepare(
        "DELETE FROM managed_thread_notifications WHERE threadId=?",
      ).run(threadId);
    } else {
      db.prepare(
        "INSERT INTO managed_thread_notifications (threadId, level) VALUES (?, ?) ON CONFLICT(threadId) DO UPDATE SET level=excluded.level",
      ).run(threadId, level);
    }
  }

  async function listCurrentOwnLevels(
    threadIds: readonly string[],
  ): Promise<{ available: boolean; levels: Map<string, FolderNotificationChoice> }> {
    const levels = new Map<string, FolderNotificationChoice>();
    if (threadIds.length === 0) return { available: true, levels };
    const callRpc = sdk.plugins?.callRpc;
    if (typeof callRpc !== "function") {
      return { available: false, levels };
    }
    for (let start = 0; start < threadIds.length; start += LIST_BATCH_SIZE) {
      const batch = threadIds.slice(start, start + LIST_BATCH_SIZE);
      try {
        const response = await callRpc({
          pluginId: PUSH_NOTIFICATIONS_PLUGIN_ID,
          method: "threadNotifications.list",
          input: { threadIds: batch },
          outputSchema: listNotificationsOutputSchema,
        });
        for (const [threadId, info] of Object.entries(response.threads)) {
          levels.set(threadId, info.own);
        }
      } catch (error) {
        if (isUnavailableError(error)) {
          return { available: false, levels: new Map() };
        }
        throw error;
      }
    }
    return { available: true, levels };
  }

  async function applyRemoteLevel(
    threadId: string,
    level: FolderNotificationChoice,
  ): Promise<boolean> {
    const callRpc = sdk.plugins?.callRpc;
    if (typeof callRpc !== "function") return false;
    try {
      await callRpc({
        pluginId: PUSH_NOTIFICATIONS_PLUGIN_ID,
        method: "threadNotifications.set",
        input: { threadId, level },
        outputSchema: setNotificationOutputSchema,
      });
      return true;
    } catch (error) {
      if (isUnavailableError(error)) return false;
      throw error;
    }
  }

  async function applyDesiredLevels(
    entries: readonly {
      readonly threadId: string;
      readonly desiredLevel: NotificationLevel | null;
    }[],
  ): Promise<NotificationSyncResult> {
    if (entries.length === 0) {
      // Probe availability? Only needed when actually syncing threads; an empty
      // folder succeeds cleanly with zero updates.
      const callRpc = sdk.plugins?.callRpc;
      return {
        available: typeof callRpc === "function",
        applied: 0,
        preserved: 0,
      };
    }

    const threadIds = entries.map((entry) => entry.threadId);
    const current = await listCurrentOwnLevels(threadIds);
    if (!current.available) {
      return { available: false, applied: 0, preserved: 0 };
    }

    let applied = 0;
    let preserved = 0;
    let available = true;

    await runWithConcurrency(entries, SET_CONCURRENCY, async (entry) => {
      if (!available) return;
      await withThreadLock(entry.threadId, async () => {
        const currentOwn = current.levels.get(entry.threadId) ?? "inherit";
        const managedLevel = getManagedLevel(entry.threadId);
        const decision = decideThreadNotificationUpdate({
          currentOwn,
          managedLevel,
          desiredLevel: entry.desiredLevel,
        });

        if (decision.action === "preserve") {
          setManagedLevel(entry.threadId, null);
          preserved += 1;
          return;
        }
        if (decision.action === "noop") {
          setManagedLevel(entry.threadId, entry.desiredLevel);
          return;
        }
        const ok = await applyRemoteLevel(entry.threadId, decision.level);
        if (!ok) {
          available = false;
          return;
        }
        setManagedLevel(
          entry.threadId,
          decision.level === "inherit" ? null : decision.level,
        );
        applied += 1;
      });
    });

    return { available, applied, preserved };
  }

  function resolveFolderForThread(
    thread: SyncableThread,
    places: Readonly<Record<string, string>>,
    bindings: Readonly<Record<string, string>>,
  ): string | null {
    if (Object.hasOwn(places, thread.id)) {
      return places[thread.id] || null;
    }
    for (const envId of threadEnvironmentIds(thread)) {
      const bound = bindings[envId];
      if (bound) return bound;
    }
    return null;
  }

  /**
   * Re-applies the effective notification rule of `target` (project root,
   * section, or group) to every active chat in its cascade subtree, respecting
   * descendant folder overrides and manual per-chat settings.
   */
  async function syncTarget(
    target: NotificationTarget,
  ): Promise<NotificationSyncResult> {
    const allFolders = folders();
    const items = readItemStyles();
    const members = projectGroupMembers?.();
    const resolved = resolveFolderNotification(target, allFolders, items, members);
    const subtreeFolderIds = collectCascadeSubtreeFolderIds(
      allFolders,
      target,
      items,
    );

    const [threads, bindings] = await Promise.all([
      listAll((range) =>
        sdk.threads.list({
          projectId: target.projectId,
          archived: false,
          ...range,
        }),
      ),
      resolveBindings(),
    ]);
    const places = resolvePlaces();

    const targets = selectCascadeTargetThreads(
      threads,
      (thread) => resolveFolderForThread(thread, places, bindings),
      target,
      subtreeFolderIds,
    );

    return await applyDesiredLevels(
      targets.map((thread) => ({
        threadId: thread.id,
        desiredLevel: resolved.effective,
      })),
    );
  }

  /**
   * Syncs a single chat (e.g. newly created, moved, filed, or unplaced) to its
   * current folder/project's effective notification rule.
   */
  async function syncThread(
    thread: SyncableThread,
    explicitFolderId?: string | null,
  ): Promise<void> {
    if (thread.archivedAt != null) return;
    if (!thread.projectId) return;
    const places = resolvePlaces();
    let folderId: string | null;
    if (explicitFolderId !== undefined) {
      folderId = explicitFolderId;
    } else if (Object.hasOwn(places, thread.id)) {
      folderId = places[thread.id] || null;
    } else {
      folderId = await resolveNaturalFolder(thread.id).catch(() => null);
    }

    // If this is a child subthread living in the same folder as its parent,
    // leave it to BB's native ancestorCap + childLevel rules — clearing any
    // stale managed override if the child was previously filed elsewhere.
    if (thread.parentThreadId) {
      const parent = await sdk.threads
        .get({ threadId: thread.parentThreadId })
        .catch(() => null);
      if (parent && parent.projectId === thread.projectId) {
        const parentFolder = Object.hasOwn(places, parent.id)
          ? places[parent.id] || null
          : await resolveNaturalFolder(parent.id).catch(() => null);
        if (parentFolder === folderId) {
          if (getManagedLevel(thread.id) !== null) {
            await applyDesiredLevels([
              { threadId: thread.id, desiredLevel: null },
            ]).catch(() => undefined);
          }
          return;
        }
      }
    }

    const resolved = resolveFolderNotification(
      { projectId: thread.projectId, folderId },
      folders(),
      readItemStyles(),
      projectGroupMembers?.(),
    );
    // Avoid remote RPC noise when nothing is configured and nothing was managed.
    if (resolved.effective === null && getManagedLevel(thread.id) === null) {
      return;
    }

    try {
      await applyDesiredLevels([
        { threadId: thread.id, desiredLevel: resolved.effective },
      ]);
    } catch (error) {
      log.warn(
        `Folder notification sync skipped for ${thread.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  function configuredNotificationScopes() {
    const items = readItemStyles();
    const allFolders = folders();
    const members = projectGroupMembers?.() ?? {};
    const projectGroupIds = new Set<string>();
    const projects = new Set<string>();
    const explicitFolders: FolderNodeRef[] = [];

    for (const [key, style] of Object.entries(items)) {
      if (style.notifications === undefined) continue;
      if (key.startsWith("g:")) {
        projectGroupIds.add(key.slice(2));
      } else if (key.startsWith("p:")) {
        projects.add(key.slice(2));
      } else if (key.startsWith("f:")) {
        const folder = allFolders.find((f) => f.id === key.slice(2));
        if (folder) explicitFolders.push(folder);
      }
    }

    for (const groupId of projectGroupIds) {
      for (const [projectId, memberGroupId] of Object.entries(members)) {
        if (
          groupIncludes(groupId, memberGroupId) &&
          items[projectKey(projectId)]?.notifications === undefined
        ) {
          projects.add(projectId);
        }
      }
    }

    return { projects, explicitFolders };
  }

  function configuredProjectIds(): string[] {
    return [...configuredNotificationScopes().projects];
  }

  /**
   * Re-syncs every project/section that has an explicit notification rule
   * (e.g. after importing a backup).
   */
  async function syncAllConfigured(
    additionalProjectIds: readonly string[] = [],
  ): Promise<void> {
    const { projects, explicitFolders } = configuredNotificationScopes();
    for (const projectId of additionalProjectIds) projects.add(projectId);

    for (const projectId of projects) {
      await syncTarget({ projectId, folderId: null }).catch(() => undefined);
    }
    for (const folder of explicitFolders) {
      await syncTarget({
        projectId: folder.projectId,
        folderId: folder.id,
      }).catch(() => undefined);
    }
  }

  /**
   * Re-applies a top-level project group's effective notification rule to all
   * member projects that do not explicitly override notifications themselves.
   */
  async function syncProjectGroup(
    groupId: string,
    explicitProjectIds?: readonly string[],
  ): Promise<NotificationSyncResult> {
    const items = readItemStyles();
    const members = projectGroupMembers?.() ?? {};
    const projectIds =
      explicitProjectIds ??
      Object.entries(members)
        .filter(([, memberGroupId]) => groupIncludes(groupId,memberGroupId))
        .map(([projectId]) => projectId);
    let available = typeof sdk.plugins?.callRpc === "function";
    let applied = 0;
    let preserved = 0;
    for (const projectId of projectIds) {
      if (items[projectKey(projectId)]?.notifications !== undefined) continue;
      const result = await syncTarget({ projectId, folderId: null });
      if (!result.available) {
        available = false;
        break;
      }
      applied += result.applied;
      preserved += result.preserved;
    }
    return { available, applied, preserved };
  }

  function cleanupThread(threadId: string): void {
    setManagedLevel(threadId, null);
  }

  return {
    syncTarget,
    syncProjectGroup,
    syncThread,
    syncAllConfigured,
    configuredProjectIds,
    cleanupThread,
  };
}
