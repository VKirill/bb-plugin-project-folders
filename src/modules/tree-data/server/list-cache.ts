export interface CachedEnvironment {
  readonly id: string;
  readonly projectId: string;
  readonly hostId: string;
  readonly path?: string | null;
  readonly status?: string | null;
  readonly additionalPaths?: readonly {
    readonly path: string;
    readonly replaces: string | null;
  }[] | null;
  readonly isWorktree?: boolean | null;
  readonly lifecycle?: { readonly phase?: string | null } | null;
}

export interface CachedMachine {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}

export interface RemoteTreeSnapshot<TRoot> {
  readonly environments: readonly CachedEnvironment[];
  readonly projectRoots: readonly TRoot[];
  readonly machines: readonly CachedMachine[];
  readonly fetchedAt: number;
}

export interface TreeListCacheOptions<TRoot, TResult> {
  /** How long a warm remote SDK snapshot stays fresh before background SWR. `0` disables TTL caching. */
  readonly remoteTtlMs: number;
  /** Minimum interval between background native BB section sync runs. */
  readonly sectionSyncIntervalMs: number;
  /** Minimum interval between SQLite hygiene cleanup writes inside `list()`. */
  readonly cleanupIntervalMs: number;
  readonly now?: () => number;
  readonly fetchRemote: () => Promise<{
    environments: readonly CachedEnvironment[];
    projectRoots: readonly TRoot[];
    machines: readonly CachedMachine[];
  }>;
  readonly fetchSingleEnvironment?: (
    environmentId: string,
  ) => Promise<CachedEnvironment | null>;
  readonly runSectionSync: (args: {
    projectRoots: readonly TRoot[];
    bindings: Record<string, string>;
  }) => Promise<boolean>;
  readonly computeBindings: (
    environments: readonly CachedEnvironment[],
    projectRoots: readonly TRoot[],
  ) => {
    bindings: Record<string, string>;
    worktreesToRead: { hostId: string; path: string }[];
  };
  readonly runCleanup: () => void;
  readonly buildPayload: (args: {
    projectRoots: readonly TRoot[];
    machines: readonly CachedMachine[];
    bindings: Record<string, string>;
    worktreesToRead: { hostId: string; path: string }[];
  }) => TResult;
  readonly onBackgroundChange: () => void;
}

export interface TreeListCache<TResult> {
  getList(): Promise<TResult>;
  warm(): Promise<void>;
  markLocalDirty(): void;
  markRemoteDirty(): void;
  /** True only once the environment is cached with a non-empty path and ready status. */
  hasReadyEnvironment(environmentId: string): boolean;
  /** Incrementally merges one newly created environment without a full list scan or clearing `remoteDirty`. */
  observeEnvironment(environmentId: string): Promise<boolean>;
  /** Triggers a non-blocking native BB section sync; queues one trailing run if already active. */
  scheduleSectionSync(force?: boolean): void;
  /** Opportunistic throttled background SWR + section sync (e.g., on `thread.active`); never blocks callers. */
  maybeRefreshInBackground(): void;
  dispose(): void;
}

function isEnvironmentReady(env: CachedEnvironment): boolean {
  if (!env.path) return false;
  return env.status === undefined || env.status === null || env.status === "ready";
}

function remoteDigest<
  TRoot extends { id: string; hostId: string; path: string; name: string },
>(snapshot: RemoteTreeSnapshot<TRoot>): string {
  const envs = [...snapshot.environments]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => {
      const extra = (e.additionalPaths ?? [])
        .map((p) => `${p.path}~${p.replaces ?? ""}`)
        .join(",");
      return `${e.id}:${e.projectId}:${e.hostId}:${e.path ?? ""}:${e.status ?? ""}:${e.isWorktree ? 1 : 0}:${e.lifecycle?.phase ?? ""}:${extra}`;
    })
    .join("|");
  const roots = snapshot.projectRoots
    .map((r) => `${r.id}:${r.hostId}:${r.path}:${r.name}`)
    .join("|");
  const machines = snapshot.machines
    .map((m) => `${m.id}:${m.name}:${m.status}`)
    .join("|");
  return `${envs}#${roots}#${machines}`;
}

export function createTreeListCache<
  TRoot extends { id: string; hostId: string; path: string; name: string },
  TResult,
>(options: TreeListCacheOptions<TRoot, TResult>): TreeListCache<TResult> {
  const now = options.now ?? (() => Date.now());
  let disposed = false;
  let remote: RemoteTreeSnapshot<TRoot> | null = null;
  let lastRemoteDigest: string | null = null;
  let remoteDirty = true;
  let dirtyGen = 0;
  let localDirty = true;
  let cachedPayload: TResult | null = null;
  let readyEnvIds = new Set<string>();
  let remoteInFlight: Promise<RemoteTreeSnapshot<TRoot>> | null = null;
  let observedDuringFetch = new Map<string, CachedEnvironment>();
  let initialSyncDone = false;
  let initialSyncInFlight: Promise<void> | null = null;
  let lastSectionSyncAt = 0;
  let sectionSyncInFlight: Promise<void> | null = null;
  let trailingSectionSync = false;
  let lastCleanupAt = 0;

  const rebuildReadySet = (envs: readonly CachedEnvironment[]) => {
    readyEnvIds = new Set(envs.filter(isEnvironmentReady).map((e) => e.id));
  };

  const applyRemoteSnapshot = (
    next: RemoteTreeSnapshot<TRoot>,
    clearDirty: boolean,
  ): boolean => {
    const digest = remoteDigest(next);
    const changed = digest !== lastRemoteDigest;
    remote = next;
    lastRemoteDigest = digest;
    if (clearDirty) remoteDirty = false;
    rebuildReadySet(next.environments);
    if (changed) {
      localDirty = true;
      cachedPayload = null;
    }
    return changed;
  };

  const runSingleRemoteFetch = (): Promise<RemoteTreeSnapshot<TRoot>> => {
    if (remoteInFlight) return remoteInFlight;
    const startDirtyGen = dirtyGen;
    observedDuringFetch = new Map();
    const promise = options
      .fetchRemote()
      .then((data) => {
        // Merge any environments observed while this full fetch was in flight
        // so we never clobber a freshly created environment with an older page.
        let environments = data.environments;
        if (observedDuringFetch.size > 0) {
          const merged = new Map<string, CachedEnvironment>(
            environments.map((e) => [e.id, e]),
          );
          for (const [id, env] of observedDuringFetch) {
            merged.set(id, env);
          }
          environments = [...merged.values()];
        }
        const snapshot: RemoteTreeSnapshot<TRoot> = {
          environments,
          projectRoots: data.projectRoots,
          machines: data.machines,
          fetchedAt: now(),
        };
        const supersededByMutation = dirtyGen !== startDirtyGen;
        applyRemoteSnapshot(snapshot, !supersededByMutation);
        return remote!;
      })
      .finally(() => {
        if (remoteInFlight === promise) {
          remoteInFlight = null;
          observedDuringFetch = new Map();
        }
      });
    remoteInFlight = promise;
    return promise;
  };

  const refreshRemoteFresh = async (): Promise<RemoteTreeSnapshot<TRoot>> => {
    // If a mutation invalidated remote state while a previous fetch was running,
    // follow up once so callers never observe pre-mutation state.
    let snap = await runSingleRemoteFetch();
    let retries = 0;
    while (remoteDirty && !disposed && retries < 2) {
      retries += 1;
      snap = await runSingleRemoteFetch();
    }
    return snap;
  };

  const maybeRunCleanup = () => {
    const t = now();
    if (
      options.cleanupIntervalMs > 0 &&
      lastCleanupAt > 0 &&
      t - lastCleanupAt < options.cleanupIntervalMs
    ) {
      return;
    }
    lastCleanupAt = t;
    options.runCleanup();
  };

  const triggerBackgroundRemoteRefresh = () => {
    if (disposed || remoteInFlight || !remote) return;
    const prevDigest = lastRemoteDigest;
    void runSingleRemoteFetch()
      .then(() => {
        if (disposed) return;
        if (lastRemoteDigest !== prevDigest) {
          options.onBackgroundChange();
        }
      })
      .catch(() => {});
  };

  const scheduleSectionSync = (force = false) => {
    if (disposed || !remote) return;
    if (sectionSyncInFlight) {
      if (force) trailingSectionSync = true;
      return;
    }
    const t = now();
    if (
      !force &&
      lastSectionSyncAt > 0 &&
      t - lastSectionSyncAt < options.sectionSyncIntervalMs
    ) {
      return;
    }
    lastSectionSyncAt = t;
    const snap = remote;
    const { bindings } = options.computeBindings(
      snap.environments,
      snap.projectRoots,
    );
    const p = options
      .runSectionSync({ projectRoots: snap.projectRoots, bindings })
      .then((changed) => {
        if (disposed) return;
        initialSyncDone = true;
        if (changed) {
          localDirty = true;
          cachedPayload = null;
          options.onBackgroundChange();
        }
      })
      .catch(() => {})
      .finally(() => {
        if (sectionSyncInFlight === p) sectionSyncInFlight = null;
        if (trailingSectionSync && !disposed) {
          trailingSectionSync = false;
          scheduleSectionSync(true);
        }
      });
    sectionSyncInFlight = p;
  };

  const assembleCurrent = (): TResult => {
    const current = remote!;
    maybeRunCleanup();
    const { bindings, worktreesToRead } = options.computeBindings(
      current.environments,
      current.projectRoots,
    );
    const payload = options.buildPayload({
      projectRoots: current.projectRoots,
      machines: current.machines,
      bindings,
      worktreesToRead,
    });
    cachedPayload = payload;
    localDirty = false;
    return payload;
  };

  const getList = async (): Promise<TResult> => {
    const t = now();
    const ttlDisabled = options.remoteTtlMs <= 0;
    const needsSyncFetch = remote === null || remoteDirty || ttlDisabled;
    const isStale =
      !needsSyncFetch &&
      remote !== null &&
      options.remoteTtlMs > 0 &&
      t - remote.fetchedAt >= options.remoteTtlMs;

    if (needsSyncFetch) {
      await refreshRemoteFresh();
    } else if (isStale) {
      triggerBackgroundRemoteRefresh();
    }

    if (!initialSyncDone) {
      if (!initialSyncInFlight) {
        const current = remote!;
        const { bindings } = options.computeBindings(
          current.environments,
          current.projectRoots,
        );
        const syncPromise = options
          .runSectionSync({
            projectRoots: current.projectRoots,
            bindings,
          })
          .then(() => {
            initialSyncDone = true;
            lastSectionSyncAt = now();
            localDirty = true;
            cachedPayload = null;
          })
          .finally(() => {
            if (initialSyncInFlight === syncPromise) initialSyncInFlight = null;
          });
        initialSyncInFlight = syncPromise;
      }
      await initialSyncInFlight;
      // If a mutation occurred while initial sync awaited, ensure we have fresh remote data.
      if (remoteDirty && !disposed) {
        await refreshRemoteFresh();
      }
    } else if (options.sectionSyncIntervalMs > 0) {
      // Defer periodic section-sync binding check off the warm response path.
      queueMicrotask(() => scheduleSectionSync(false));
    }

    if (!localDirty && cachedPayload !== null && !ttlDisabled) {
      return cachedPayload;
    }
    return assembleCurrent();
  };

  return {
    getList,
    async warm() {
      if (disposed) return;
      try {
        await getList();
      } catch {
        // Warmup is best-effort; foreground RPC calls will retry cleanly.
      }
    },
    markLocalDirty() {
      localDirty = true;
      cachedPayload = null;
    },
    markRemoteDirty() {
      dirtyGen += 1;
      remoteDirty = true;
      localDirty = true;
      cachedPayload = null;
    },
    hasReadyEnvironment(environmentId) {
      return readyEnvIds.has(environmentId);
    },
    async observeEnvironment(environmentId) {
      if (disposed || !environmentId) return false;
      if (readyEnvIds.has(environmentId)) return false;
      if (!remote || !options.fetchSingleEnvironment) {
        dirtyGen += 1;
        remoteDirty = true;
        localDirty = true;
        cachedPayload = null;
        return true;
      }
      try {
        const env = await options.fetchSingleEnvironment(environmentId);
        if (disposed) return false;
        if (!env) {
          dirtyGen += 1;
          remoteDirty = true;
          localDirty = true;
          cachedPayload = null;
          return true;
        }
        if (remoteInFlight) {
          observedDuringFetch.set(env.id, env);
        }
        const filtered = remote.environments.filter((e) => e.id !== env.id);
        // Preserve `remoteDirty` — merging one environment never satisfies an unrelated full invalidation.
        return applyRemoteSnapshot(
          {
            ...remote,
            environments: [...filtered, env],
          },
          false,
        );
      } catch {
        dirtyGen += 1;
        remoteDirty = true;
        localDirty = true;
        cachedPayload = null;
        return true;
      }
    },
    scheduleSectionSync,
    maybeRefreshInBackground() {
      if (disposed || !remote) return;
      const t = now();
      if (
        options.remoteTtlMs > 0 &&
        (remoteDirty || t - remote.fetchedAt >= options.remoteTtlMs)
      ) {
        triggerBackgroundRemoteRefresh();
      }
      if (options.sectionSyncIntervalMs > 0) {
        scheduleSectionSync(false);
      }
    },
    dispose() {
      disposed = true;
    },
  };
}
