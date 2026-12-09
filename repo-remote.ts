import { readFile, stat } from "node:fs/promises";
import path from "node:path";

export type RepoProvider = "github" | "gitlab" | "gitea" | "bitbucket" | "custom";
export type RepoHost = { host: string; aliases?: readonly string[]; provider: RepoProvider; webUrl: string; name: string; icon: string };

const PROVIDER_HOSTS = new Map<string, RepoProvider>([
  ["github.com", "github"],
  ["gitlab.com", "gitlab"],
  ["bitbucket.org", "bitbucket"],
]);

const SEGMENT = /^[\w.-]+$/;

/** Turn a git remote string into https://<host>/<repo path>, or null. */
export function parseRepoRemote(raw: string | null | undefined, hosts?: readonly RepoHost[]): string | null {
  if (
    typeof raw !== "string" ||
    raw.length > 4096 ||
    /[\x00-\x1f\x7f]/.test(raw)
  )
    return null;
  let value = raw.trim().replace(/^['"]|['"]$/g, "");
  if (!value) return null;
  value = value.replace(/^git\+/, "");
  const match =
    value.match(/^https?:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/i) ??
    value.match(/^ssh:\/\/(?:[\w.-]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/i) ??
    value.match(/^(?:[\w.-]+@)?([^/:]+):(.+?)(?:\.git)?\/?$/i);
  if (!match) return null;
  const host = match[1].toLowerCase();
  const custom = hosts?.find((entry) => entry.host.toLowerCase() === host || entry.aliases?.some((alias) => alias.toLowerCase() === host));
  const provider = custom?.provider ?? (hosts ? undefined : PROVIDER_HOSTS.get(host));
  if (!provider) return null;
  const segments = match[2].split("/");
  // GitLab nests projects in subgroups; GitHub and Bitbucket are owner/repo.
  if (provider === "gitlab" || provider === "custom" ? segments.length < 2 : segments.length !== 2)
    return null;
  if (segments.some((s) => !SEGMENT.test(s) || s === "." || s === ".."))
    return null;
  return `${custom?.webUrl.replace(/\/$/, "") ?? `https://${host}`}/${segments.join("/")}`;
}

/** Provider of a URL that parseRepoRemote produced, or null. */
export function repoProviderForUrl(url: string, hosts: readonly RepoHost[] = []): RepoProvider | null {
  const origin = url.match(/^https?:\/\/[^/]+/)?.[0];
  const custom = hosts.find((entry) => entry.webUrl.toLowerCase() === origin?.toLowerCase());
  if (custom) return custom.provider;
  const host = url.match(/^https:\/\/([^/]+)\//)?.[1];
  return host ? (PROVIDER_HOSTS.get(host) ?? null) : null;
}

function remoteUrlFromConfig(ini: string): string | null {
  let remote: string | null = null;
  const remotes = new Map<string, string>();
  for (const line of ini.split(/\r?\n/)) {
    const section = line.match(/^\[(.+)\]\s*$/);
    if (section) {
      remote = section[1].trim().match(/^remote\s+"([^"]+)"$/i)?.[1] ?? null;
      continue;
    }
    if (!remote) continue;
    const kv = line.match(/^\s*url\s*=\s*(.+?)\s*$/i);
    if (kv && !remotes.has(remote)) remotes.set(remote, kv[1].trim());
  }
  return remotes.get("origin") ?? (remotes.size === 1 ? [...remotes.values()][0] : null);
}

async function gitDir(folderPath: string): Promise<string | null> {
  try {
    const marker = path.join(folderPath, ".git");
    const info = await stat(marker);
    if (info.isDirectory()) return marker;
    if (!info.isFile()) return null;
    const text = await readFile(marker, "utf8");
    const line = text.match(/^gitdir:\s*(.+)\s*$/m);
    if (!line) return null;
    return path.resolve(folderPath, line[1].trim());
  } catch {
    return null;
  }
}

async function remoteAtGitDir(gitdir: string): Promise<string | null> {
  try {
    const local = await readFile(path.join(gitdir, "config"), "utf8");
    const url = remoteUrlFromConfig(local);
    if (url) return url;
  } catch {
    /* worktrees keep origin on the common git dir */
  }
  try {
    const common = (
      await readFile(path.join(gitdir, "commondir"), "utf8")
    ).trim();
    if (!common) return null;
    const shared = await readFile(
      path.join(path.resolve(gitdir, common), "config"),
      "utf8",
    );
    return remoteUrlFromConfig(shared);
  } catch {
    return null;
  }
}

/** Walk toward the filesystem root so a section inside a checkout still finds origin. */
export async function repoUrlForPath(
  folderPath: string,
  hosts?: readonly RepoHost[],
): Promise<string | null> {
  try {
    if (!folderPath) return null;
    let current = path.resolve(folderPath);
    const root = path.parse(current).root;
    for (let i = 0; i < 16; i++) {
      const dir = await gitDir(current);
      if (dir) return parseRepoRemote(await remoteAtGitDir(dir), hosts);
      if (current === root) return null;
      const parent = path.dirname(current);
      if (parent === current) return null;
      current = parent;
    }
    return null;
  } catch {
    return null;
  }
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

export async function repoRemotes(input: { paths: string[]; hosts?: RepoHost[] }): Promise<{
  remotes: { path: string; url: string | null }[];
}> {
  const remotes = [];
  for (const folderPath of input.paths) {
    remotes.push({
      path: folderPath,
      url: await repoUrlForPath(folderPath, input.hosts),
    });
  }
  return { remotes };
}
