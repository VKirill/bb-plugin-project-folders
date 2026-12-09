import { defaultRepoHosts, type RepoProvider, type RepoRoute } from "./hosting";

const providerHosts = new Map(defaultRepoHosts().map(({ host, provider }) => [host, provider]));
type RemoteRoute = Omit<RepoRoute, "aliases"> & { aliases?: readonly string[] };

const validPath = (path: string, provider: RepoProvider) => {
  const parts = path.split("/");
  return (provider === "gitlab" || provider === "custom" ? parts.length >= 2 : parts.length === 2)
    && parts.every((part) => /^[\w.-]+$/.test(part) && part !== "." && part !== "..");
};

/** With no routes, recognize only the original public-provider remotes. */
export function parseRepoRemote(raw: string | null | undefined, routes?: readonly RemoteRoute[]): string | null {
  if (typeof raw !== "string" || raw.length > 4096 || /[\x00-\x1f\x7f]/.test(raw)) return null;
  const value = raw.trim().replace(/^['"]|['"]$/g, "").replace(/^git\+/, "");
  const match = routes
    ? value.match(/^https?:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/i)
      ?? value.match(/^ssh:\/\/(?:[\w.-]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/i)
      ?? value.match(/^(?:[\w.-]+@)?([^/:]+):(.+?)(?:\.git)?\/?$/i)
    : value.match(/^https?:\/\/(?:[^@/]+@)?([^/:]+)\/(.+?)(?:\.git)?\/?$/i)
      ?? value.match(/^git@([^/:]+):(.+?)(?:\.git)?\/?$/i)
      ?? value.match(/^ssh:\/\/(?:git@)?([^/:]+)\/(.+?)(?:\.git)?\/?$/i);
  if (!match) return null;
  const host = match[1].toLowerCase();
  const route = routes?.find((entry) => entry.host === host || entry.aliases?.includes(host));
  const provider = routes ? route?.provider : providerHosts.get(host);
  if (!provider || !validPath(match[2], provider)) return null;
  return `${route?.webUrl ?? `https://${host}`}/${match[2]}`;
}

export function repoProviderForUrl(url: string): RepoProvider | null {
  const host = url.match(/^https:\/\/([^/]+)\//)?.[1];
  return host ? providerHosts.get(host) ?? null : null;
}

/** Host output is an already-clean browser URL, never another raw remote. */
export function matchHostedRepo<T extends RepoRoute>(url: string, routes: readonly T[]): T | undefined {
  const match = url.match(/^(https?:\/\/[^/]+)\/(.+)$/);
  if (!match || url.length > 4096 || /[\x00-\x1f\x7f]/.test(url)) return;
  return routes.find((entry) => entry.webUrl === match[1] && validPath(match[2], entry.provider));
}
