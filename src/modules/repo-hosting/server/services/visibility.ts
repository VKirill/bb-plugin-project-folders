import { parseRepoRemote, repoProviderForUrl } from "../../models/remote-url";

const TTL = 30 * 60 * 1000;
const MAX_ENTRIES = 512;
const CONCURRENCY = 4;

/** Opt-in, bounded, per-URL cache shared by every connected host. */
export function createRepoVisibilityCache(
  fetchVisibility = repoPrivateForUrl,
  now = Date.now,
) {
  let enabled = false;
  let active = 0;
  const queue: (() => void)[] = [];
  const entries = new Map<
    string,
    {
      at: number;
      settled: boolean;
      controller: AbortController;
      promise: Promise<boolean | null>;
    }
  >();
  const release = () => {
    const next = queue.shift();
    if (next) next();
    else active--;
  };
  const acquire = async () => {
    if (active < CONCURRENCY) active++;
    else await new Promise<void>((resolve) => queue.push(resolve));
  };
  const setEnabled = (value: boolean) => {
    if (enabled === value) return false;
    enabled = value;
    for (const entry of entries.values()) entry.controller.abort();
    entries.clear();
    return true;
  };
  const check = (url: string): Promise<boolean | null> => {
    if (!enabled || parseRepoRemote(url) !== url) return Promise.resolve(null);
    const hit = entries.get(url);
    if (hit && (!hit.settled || now() - hit.at < TTL)) return hit.promise;
    if (!hit && entries.size >= MAX_ENTRIES) {
      const oldest = [...entries].find(([, entry]) => entry.settled);
      if (!oldest) return Promise.resolve(null);
      entries.delete(oldest[0]);
    }
    const entry = {
      at: now(),
      settled: false,
      controller: new AbortController(),
      promise: Promise.resolve<boolean | null>(null),
    };
    entry.promise = (async () => {
      await acquire();
      try {
        if (entry.controller.signal.aborted) return null;
        const result = await fetchVisibility(url, entry.controller.signal);
        return entry.controller.signal.aborted ? null : result;
      } catch {
        return null;
      } finally {
        release();
        entry.at = now();
        entry.settled = true;
      }
    })();
    entries.set(url, entry);
    return entry.promise;
  };
  return { check, setEnabled, dispose: () => setEnabled(false) };
}

function visibilityRequest(
  url: string,
  signal?: AbortSignal,
): { href: string; init: RequestInit } | null {
  if (parseRepoRemote(url) !== url) return null;
  const repoPath = url.match(/^https:\/\/[^/]+\/(.+)$/)?.[1];
  if (!repoPath) return null;
  const init = {
    method: "GET",
    headers: { "User-Agent": "bb-plugin-project-folders" },
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(4000)])
      : AbortSignal.timeout(4000),
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  } satisfies RequestInit;
  switch (repoProviderForUrl(url)) {
    case "github":
      return {
        href: `https://api.github.com/repos/${repoPath}`,
        init: {
          ...init,
          headers: {
            ...init.headers,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
        },
      };
    case "gitlab":
      return {
        href: `https://gitlab.com/api/v4/projects/${encodeURIComponent(repoPath)}`,
        init,
      };
    case "bitbucket":
      return {
        href: `https://api.bitbucket.org/2.0/repositories/${repoPath}`,
        init,
      };
    default:
      return null;
  }
}

/** True when the provider hides the repo from an anonymous request (private or missing). */
export async function repoPrivateForUrl(
  url: string,
  signal?: AbortSignal,
): Promise<boolean | null> {
  const request = visibilityRequest(url, signal);
  if (!request) return null;
  try {
    const res = await fetch(request.href, request.init);
    await res.body?.cancel();
    if (res.status === 200) return false;
    if (res.status === 404) return true;
    return null;
  } catch {
    return null;
  }
}
