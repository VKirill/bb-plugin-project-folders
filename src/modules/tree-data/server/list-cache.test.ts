import { describe, expect, it, vi } from "vitest";
import { createTreeListCache, type CachedEnvironment } from "./list-cache";

type Root = { id: string; hostId: string; path: string; name: string };
type Payload = {
  roots: readonly Root[];
  bindings: Record<string, string>;
  builds: number;
};

describe("createTreeListCache", () => {
  it("deduplicates concurrent list calls (single-flight) and serves warm RAM hits without refetching", async () => {
    let clock = 1_000;
    let builds = 0;
    const fetchRemote = vi.fn(async () => ({
      environments: [
        { id: "env_1", projectId: "p1", hostId: "h1", path: "/work/a", status: "ready" },
      ] as CachedEnvironment[],
      projectRoots: [{ id: "p1", hostId: "h1", path: "/work", name: "Demo" }],
      machines: [{ id: "h1", name: "Mac", status: "connected" }],
    }));
    const runSectionSync = vi.fn(async () => false);
    const runCleanup = vi.fn();
    const onBackgroundChange = vi.fn();

    const cache = createTreeListCache<Root, Payload>({
      remoteTtlMs: 15_000,
      sectionSyncIntervalMs: 30_000,
      cleanupIntervalMs: 60_000,
      now: () => clock,
      fetchRemote,
      runSectionSync,
      computeBindings: (envs) => ({
        bindings: Object.fromEntries(envs.map((e) => [e.id, "fld_a"])),
        worktreesToRead: [],
      }),
      runCleanup,
      buildPayload: ({ projectRoots, bindings }) => ({
        roots: projectRoots,
        bindings,
        builds: ++builds,
      }),
      onBackgroundChange,
    });

    const [a, b, c] = await Promise.all([
      cache.getList(),
      cache.getList(),
      cache.getList(),
    ]);
    expect(fetchRemote).toHaveBeenCalledTimes(1);
    expect(runSectionSync).toHaveBeenCalledTimes(1);
    expect(runCleanup).toHaveBeenCalledTimes(1);
    expect(a.bindings).toEqual({ env_1: "fld_a" });
    expect(b.bindings).toEqual({ env_1: "fld_a" });
    expect(c.bindings).toEqual({ env_1: "fld_a" });

    // Warm RAM hit 5s later: zero remote fetches, zero section syncs, zero payload rebuilds.
    clock += 5_000;
    const warm = await cache.getList();
    expect(fetchRemote).toHaveBeenCalledTimes(1);
    expect(runSectionSync).toHaveBeenCalledTimes(1);
    expect(warm.builds).toBe(a.builds);

    // Local mutation rebuilds payload from SQLite without refetching remote environments/hosts.
    cache.markLocalDirty();
    const afterLocal = await cache.getList();
    expect(fetchRemote).toHaveBeenCalledTimes(1);
    expect(afterLocal.builds).toBe(a.builds + 1);
  });

  it("refreshes stale remote snapshots in the background (SWR) and detects additionalPaths changes", async () => {
    let clock = 1_000;
    let extraPath: string | null = null;
    const fetchRemote = vi.fn(async () => ({
      environments: [
        {
          id: "env_1",
          projectId: "p1",
          hostId: "h1",
          path: "/work/a",
          status: "ready",
          additionalPaths: extraPath ? [{ path: extraPath, replaces: "/work/old" }] : [],
        },
      ] as CachedEnvironment[],
      projectRoots: [{ id: "p1", hostId: "h1", path: "/work", name: "Demo" }],
      machines: [{ id: "h1", name: "Mac", status: "connected" }],
    }));
    const onBackgroundChange = vi.fn();

    const cache = createTreeListCache<Root, Payload>({
      remoteTtlMs: 10_000,
      sectionSyncIntervalMs: 30_000,
      cleanupIntervalMs: 60_000,
      now: () => clock,
      fetchRemote,
      runSectionSync: vi.fn(async () => false),
      computeBindings: (envs) => ({
        bindings: Object.fromEntries(
          envs.map((e) => [e.id, e.additionalPaths?.[0]?.path ?? "fld_a"]),
        ),
        worktreesToRead: [],
      }),
      runCleanup: vi.fn(),
      buildPayload: ({ projectRoots, bindings }) => ({
        roots: projectRoots,
        bindings,
        builds: 1,
      }),
      onBackgroundChange,
    });

    const first = await cache.getList();
    expect(first.bindings).toEqual({ env_1: "fld_a" });

    // Advance past TTL: getList returns immediately with warm data, triggers background refresh.
    clock += 12_000;
    extraPath = "/work/extra";
    const staleImmediate = await cache.getList();
    expect(staleImmediate.bindings).toEqual({ env_1: "fld_a" });

    await new Promise((r) => setTimeout(r, 15));
    expect(fetchRemote).toHaveBeenCalledTimes(2);
    expect(onBackgroundChange).toHaveBeenCalledTimes(1);

    const fresh = await cache.getList();
    expect(fresh.bindings).toEqual({ env_1: "/work/extra" });
  });

  it("does not lose remoteDirty when a mutation lands during an in-flight fetch or before observeEnvironment", async () => {
    let releaseFirst!: () => void;
    let call = 0;
    const fetchRemote = vi.fn(async () => {
      call += 1;
      const myCall = call;
      if (myCall === 1) {
        await new Promise<void>((r) => {
          releaseFirst = r;
        });
      }
      return {
        environments: [
          { id: `env_${myCall}`, projectId: "p1", hostId: "h1", path: `/work/${myCall}`, status: "ready" },
        ] as CachedEnvironment[],
        projectRoots: [{ id: "p1", hostId: "h1", path: "/work", name: `Demo ${myCall}` }],
        machines: [{ id: "h1", name: "Mac", status: "connected" }],
      };
    });

    const cache = createTreeListCache<Root, Payload>({
      remoteTtlMs: 15_000,
      sectionSyncIntervalMs: 30_000,
      cleanupIntervalMs: 60_000,
      fetchRemote,
      fetchSingleEnvironment: async (id) => ({
        id,
        projectId: "p1",
        hostId: "h1",
        path: "/work/observed",
        status: "ready",
      }),
      runSectionSync: vi.fn(async () => false),
      computeBindings: (envs) => ({
        bindings: Object.fromEntries(envs.map((e) => [e.id, e.path ?? ""])),
        worktreesToRead: [],
      }),
      runCleanup: vi.fn(),
      buildPayload: ({ projectRoots, bindings }) => ({
        roots: projectRoots,
        bindings,
        builds: 1,
      }),
      onBackgroundChange: vi.fn(),
    });

    const p1 = cache.getList();
    await new Promise((r) => setTimeout(r, 5));
    // Mutation happens while fetch #1 is still in flight.
    cache.markRemoteDirty();
    releaseFirst();

    const result = await p1;
    // Generation guard must force a follow-up fetch #2 instead of clearing remoteDirty.
    expect(fetchRemote).toHaveBeenCalledTimes(2);
    expect(result.roots[0]!.name).toBe("Demo 2");

    // observeEnvironment must NOT clear a pending markRemoteDirty().
    cache.markRemoteDirty();
    await cache.observeEnvironment("env_obs");
    const afterDirtyAndObserve = await cache.getList();
    expect(fetchRemote).toHaveBeenCalledTimes(3);
    expect(afterDirtyAndObserve.roots[0]!.name).toBe("Demo 3");
  });

  it("includes environments observed during initial section sync in the assembled payload", async () => {
    let releaseSync!: () => void;
    const cache = createTreeListCache<Root, Payload>({
      remoteTtlMs: 15_000,
      sectionSyncIntervalMs: 30_000,
      cleanupIntervalMs: 60_000,
      fetchRemote: async () => ({
        environments: [],
        projectRoots: [{ id: "p1", hostId: "h1", path: "/work", name: "Demo" }],
        machines: [{ id: "h1", name: "Mac", status: "connected" }],
      }),
      fetchSingleEnvironment: async (id) => ({
        id,
        projectId: "p1",
        hostId: "h1",
        path: "/work/new",
        status: "ready",
      }),
      runSectionSync: async () => {
        await new Promise<void>((r) => {
          releaseSync = r;
        });
        return false;
      },
      computeBindings: (envs) => ({
        bindings: Object.fromEntries(envs.map((e) => [e.id, e.path ?? ""])),
        worktreesToRead: [],
      }),
      runCleanup: vi.fn(),
      buildPayload: ({ projectRoots, bindings }) => ({
        roots: projectRoots,
        bindings,
        builds: 1,
      }),
      onBackgroundChange: vi.fn(),
    });

    const p = cache.getList();
    await new Promise((r) => setTimeout(r, 5));
    await cache.observeEnvironment("env_mid_sync");
    releaseSync();

    const listed = await p;
    expect(cache.hasReadyEnvironment("env_mid_sync")).toBe(true);
    expect(listed.bindings).toEqual({ env_mid_sync: "/work/new" });
    const warm = await cache.getList();
    expect(warm.bindings).toEqual({ env_mid_sync: "/work/new" });
  });

  it("re-observes provisioning/null-path environments once ready and queues trailing forced syncs", async () => {
    let envReady = false;
    let releaseFirstSync!: () => void;
    let syncCalls = 0;

    const cache = createTreeListCache<Root, Payload>({
      remoteTtlMs: 15_000,
      sectionSyncIntervalMs: 30_000,
      cleanupIntervalMs: 60_000,
      fetchRemote: async () => ({
        environments: [
          { id: "env_creating", projectId: "p1", hostId: "h1", path: null, status: "creating" },
        ],
        projectRoots: [{ id: "p1", hostId: "h1", path: "/work", name: "Demo" }],
        machines: [{ id: "h1", name: "Mac", status: "connected" }],
      }),
      fetchSingleEnvironment: async (id) => ({
        id,
        projectId: "p1",
        hostId: "h1",
        path: envReady ? "/work/ready" : null,
        status: envReady ? "ready" : "creating",
      }),
      runSectionSync: async () => {
        syncCalls += 1;
        if (syncCalls === 2) {
          await new Promise<void>((r) => {
            releaseFirstSync = r;
          });
        }
        return false;
      },
      computeBindings: (envs) => ({
        bindings: Object.fromEntries(
          envs.filter((e) => e.path).map((e) => [e.id, e.path!]),
        ),
        worktreesToRead: [],
      }),
      runCleanup: vi.fn(),
      buildPayload: ({ projectRoots, bindings }) => ({
        roots: projectRoots,
        bindings,
        builds: 1,
      }),
      onBackgroundChange: vi.fn(),
    });

    await cache.getList();
    expect(cache.hasReadyEnvironment("env_creating")).toBe(false);

    envReady = true;
    await cache.observeEnvironment("env_creating");
    expect(cache.hasReadyEnvironment("env_creating")).toBe(true);
    expect((await cache.getList()).bindings).toEqual({
      env_creating: "/work/ready",
    });

    // Forced section sync while another sync is in flight queues one trailing sync.
    cache.scheduleSectionSync(true);
    cache.scheduleSectionSync(true);
    await new Promise((r) => setTimeout(r, 5));
    expect(syncCalls).toBe(2);
    releaseFirstSync();
    await new Promise((r) => setTimeout(r, 10));
    expect(syncCalls).toBe(3);
  });
});
