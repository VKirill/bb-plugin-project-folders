import { z } from "zod";

export const repoProviderSchema = z.enum(["github", "gitlab", "gitea", "bitbucket", "custom"]);
export type RepoProvider = z.infer<typeof repoProviderSchema>;

// The device needs only routing information, not labels or uploaded icons.
export const repoRouteSchema = z.object({
  host: z.string().min(1).max(253).regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/).transform((host) => host.toLowerCase()),
  aliases: z.array(z.string().min(1).max(253).regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/).transform((alias) => alias.toLowerCase())).max(20).default([]),
  provider: repoProviderSchema,
  webUrl: z.string().max(512)
    .regex(/^https?:\/\/[a-zA-Z0-9][a-zA-Z0-9.-]*(?::[0-9]{1,5})?\/?$/i)
    .transform((value, ctx) => {
      try { return new URL(value).origin; }
      catch {
        ctx.addIssue({ code: "custom", message: "Invalid hosting origin" });
        return z.NEVER;
      }
    }),
});
export type RepoRoute = z.infer<typeof repoRouteSchema>;
export const repoHostSchema = repoRouteSchema.extend({
  name: z.string().trim().min(1).max(80),
  icon: z.string().min(1).max(32768).regex(/^(?:[a-zA-Z][a-zA-Z0-9]*|https:\/\/[^\s<>"']{1,504}|data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/]+={0,2})$/),
});
export type RepoHost = z.infer<typeof repoHostSchema>;
export const repoHostsSchema = z.array(repoHostSchema).max(50).superRefine((hosts, ctx) => {
  const names = new Set<string>();
  const origins = new Map<string, RepoHost>();
  for (const [index, entry] of hosts.entries()) {
    for (const name of [entry.host, ...entry.aliases]) {
      if (names.has(name)) ctx.addIssue({ code: "custom", path: [index, "aliases"], message: "Duplicate Git host or alias" });
      names.add(name);
    }
    const previous = origins.get(entry.webUrl);
    if (previous && (previous.provider !== entry.provider || previous.name !== entry.name || previous.icon !== entry.icon)) {
      ctx.addIssue({ code: "custom", path: [index, "webUrl"], message: "Conflicting web origin" });
    }
    origins.set(entry.webUrl, entry);
  }
});
export const defaultRepoHosts = (): RepoHost[] => [
  { name: "GitHub", host: "github.com", aliases: [], provider: "github", webUrl: "https://github.com", icon: "Github" },
  { name: "GitLab", host: "gitlab.com", aliases: [], provider: "gitlab", webUrl: "https://gitlab.com", icon: "Gitlab" },
  { name: "Bitbucket", host: "bitbucket.org", aliases: [], provider: "bitbucket", webUrl: "https://bitbucket.org", icon: "Bitbucket" },
];
