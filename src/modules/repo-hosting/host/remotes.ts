import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { RepoRoute } from "../models/hosting";
import { parseRepoRemote } from "../models/remote-url";

function remoteUrlFromConfig(ini: string): string | null {
  let remote: string | null = null;
  const remotes = new Map<string, string | null>();
  for (const line of ini.split(/\r?\n/)) {
    const section = line.match(/^\s*\[([^\]]+)\]\s*(?:[#;].*)?$/);
    if (section) {
      remote = section[1].trim().match(/^remote\s+"([^"]+)"$/i)?.[1] ?? null;
      if (remote && !remotes.has(remote)) remotes.set(remote, null);
      continue;
    }
    if (!remote) continue;
    const kv = line.match(/^\s*url\s*=\s*(.+?)\s*$/i);
    if (kv && !remotes.get(remote)) remotes.set(remote, kv[1].trim());
  }
  if (remotes.has("origin")) return remotes.get("origin") ?? null;
  return remotes.size === 1 ? remotes.values().next().value ?? null : null;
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
async function rawRemoteForPath(folderPath: string): Promise<string | null> {
  try {
    if (!folderPath) return null;
    let current = path.resolve(folderPath);
    const root = path.parse(current).root;
    for (let i = 0; i < 16; i++) {
      const dir = await gitDir(current);
      if (dir) return remoteAtGitDir(dir);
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

export async function repoUrlForPath(folderPath: string, hosts?: Parameters<typeof parseRepoRemote>[1]) {
  return parseRepoRemote(await rawRemoteForPath(folderPath), hosts);
}

export async function repoRemotes(input: { paths: string[]; hosts?: RepoRoute[] }) {
  const remotes = [];
  for (const path of input.paths) {
    const raw = await rawRemoteForPath(path);
    const url = parseRepoRemote(raw, input.hosts);
    // Compare with the raw remote under the original public-only rules.
    const visibilityEligible = url !== null && parseRepoRemote(raw) === url;
    remotes.push({ path, url, visibilityEligible });
  }
  return { remotes };
}
