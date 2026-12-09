import type { RepoHost, RepoRoute } from "../../models/hosting";
import { matchHostedRepo } from "../../models/remote-url";
import { createRepoVisibilityCache } from "./visibility";

type Preferences = { repoHosts: RepoHost[]; checkRepoVisibility: boolean };
type Location = { hostId: string; path: string; kind?: string };
type Remote = { path: string; url: string | null; visibilityEligible?: boolean };

export function makeRepoHosting(deps: {
  preferences: () => Preferences;
  resolve: (hostId: string, paths: string[], hosts: RepoRoute[]) => Promise<Remote[]>;
  changed: () => void;
}) {
  const ttl = 6 * 60 * 1000;
  const cache = new Map<string, { url: string | null; private: boolean | null; at: number }>();
  const pending = new Set<string>();
  const visibility = createRepoVisibilityCache();
  const key = (hostId: string, path: string) => `${hostId}\0${path}`;
  let prefs = deps.preferences();
  let version = 0;
  visibility.setEnabled(prefs.checkRepoVisibility);

  const sync = () => {
    const next = deps.preferences();
    if (JSON.stringify(prefs.repoHosts) !== JSON.stringify(next.repoHosts)) {
      version++;
      cache.clear();
      visibility.setEnabled(false);
    }
    prefs = next;
    if (visibility.setEnabled(next.checkRepoVisibility)) {
      for (const [k, hit] of cache) cache.set(k, { ...hit, private: null, at: 0 });
    }
  };

  const decorate = <T extends Location>(location: T) => {
    const hit = location.kind === "group" ? undefined : cache.get(key(location.hostId, location.path));
    const url = hit?.url ?? null;
    const host = url ? matchHostedRepo(url, prefs.repoHosts) : undefined;
    const hidden = prefs.checkRepoVisibility && host ? hit?.private ?? null : null;
    return {
      ...location,
      repoUrl: host ? url : null,
      repoProvider: host?.provider ?? null,
      repoProviderName: host?.name ?? null,
      repoIcon: host?.icon ?? null,
      repoPrivate: hidden,
      githubUrl: host?.provider === "github" ? url : null,
      githubPrivate: host?.provider === "github" ? hidden : null,
    };
  };

  const refresh = async (hostId: string, paths: string[], started: number) => {
    try {
      const hosts = prefs.repoHosts;
      const routes = hosts.map(({ host, aliases, provider, webUrl }) => ({ host, aliases, provider, webUrl }));
      const result = await deps.resolve(hostId, paths, routes);
      if (started !== version) return false;
      const requested = new Set(paths);
      const urls = new Map<string, string>();
      const eligible = new Map<string, string[]>();
      for (const row of result) {
        if (!requested.has(row.path) || !row.url || !matchHostedRepo(row.url, hosts)) continue;
        urls.set(row.path, row.url);
        if (row.visibilityEligible === true) {
          const keys = eligible.get(row.url) ?? [];
          keys.push(key(hostId, row.path));
          eligible.set(row.url, keys);
        }
      }
      let dirty = false;
      for (const path of paths) {
        const k = key(hostId, path);
        const url = urls.get(path) ?? null;
        const old = cache.get(k);
        const hidden = url && eligible.get(url)?.includes(k) && old?.url === url ? old.private : null;
        cache.set(k, { url, private: hidden, at: Date.now() });
        if ((old?.url ?? null) !== url || (old?.private ?? null) !== hidden) dirty = true;
      }
      if (prefs.checkRepoVisibility) {
        await Promise.all([...eligible].map(async ([url, keys]) => {
          const hidden = await visibility.check(url);
          if (started !== version || !prefs.checkRepoVisibility) return;
          for (const k of keys) {
            const hit = cache.get(k);
            if (hit?.url !== url || hit.private === hidden) continue;
            cache.set(k, { ...hit, private: hidden });
            dirty = true;
          }
        }));
      }
      return dirty;
    } catch {
      if (started === version) {
        for (const path of paths) {
          const k = key(hostId, path);
          const hit = cache.get(k);
          cache.set(k, { url: hit?.url ?? null, private: hit?.private ?? null, at: Date.now() });
        }
      }
      return false;
    }
  };

  const schedule = (connected: Set<string>, locations: Location[]) => {
    const byHost = new Map<string, Set<string>>();
    const now = Date.now();
    for (const location of locations) {
      const { hostId, path, kind } = location;
      if (kind === "group" || !connected.has(hostId) || pending.has(hostId)) continue;
      const hit = cache.get(key(hostId, path));
      if (hit && now - hit.at < ttl) continue;
      const paths = byHost.get(hostId) ?? new Set<string>();
      paths.add(path);
      byHost.set(hostId, paths);
    }
    for (const [hostId, paths] of byHost) {
      pending.add(hostId);
      const started = version;
      void refresh(hostId, [...paths].slice(0, 128), started).then((dirty) => {
        pending.delete(hostId);
        if (dirty || started !== version) deps.changed();
      });
    }
  };

  return {
    sync,
    decorate,
    schedule,
    forget: (hostId: string, path: string) => cache.delete(key(hostId, path)),
    dispose: () => { version++; visibility.dispose(); },
  };
}
