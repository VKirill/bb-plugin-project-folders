import { afterEach, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRepoRemote, repoProviderForUrl } from "./src/modules/repo-hosting/models/remote-url";
import { repoPrivateForUrl } from "./src/modules/repo-hosting/server";
import { repoRemotes, repoUrlForPath } from "./src/modules/repo-hosting/host";

const roots: string[] = [];
async function root() {
  const p = await mkdtemp(path.join(tmpdir(), "bb-repo-remote-"));
  roots.push(p);
  return p;
}
afterEach(async () => {
  for (const p of roots.splice(0))
    await rm(p, { recursive: true, force: true });
});

it("normalizes GitHub https, ssh and .git suffixes", () => {
  expect(
    parseRepoRemote("https://github.com/VKirill/bb-plugin-project-folders.git"),
  ).toBe("https://github.com/VKirill/bb-plugin-project-folders");
  expect(parseRepoRemote("https://github.com/acme/demo")).toBe(
    "https://github.com/acme/demo",
  );
  expect(parseRepoRemote("git@github.com:acme/demo.git")).toBe(
    "https://github.com/acme/demo",
  );
  expect(parseRepoRemote("ssh://git@github.com/acme/demo")).toBe(
    "https://github.com/acme/demo",
  );
  expect(parseRepoRemote("ssh://github.com/acme/demo.git")).toBe(
    "https://github.com/acme/demo",
  );
});

it("normalizes GitLab remotes with nested groups", () => {
  expect(parseRepoRemote("https://gitlab.com/acme/demo.git")).toBe(
    "https://gitlab.com/acme/demo",
  );
  expect(parseRepoRemote("git@gitlab.com:acme/platform/api.git")).toBe(
    "https://gitlab.com/acme/platform/api",
  );
  expect(parseRepoRemote("ssh://git@gitlab.com/acme/platform/api")).toBe(
    "https://gitlab.com/acme/platform/api",
  );
  expect(parseRepoRemote("https://oauth2:token@gitlab.com/acme/demo")).toBe(
    "https://gitlab.com/acme/demo",
  );
});

it("normalizes Bitbucket remotes", () => {
  expect(parseRepoRemote("https://vk@bitbucket.org/acme/demo.git")).toBe(
    "https://bitbucket.org/acme/demo",
  );
  expect(parseRepoRemote("git@bitbucket.org:acme/demo.git")).toBe(
    "https://bitbucket.org/acme/demo",
  );
  expect(parseRepoRemote("ssh://git@bitbucket.org/acme/demo.git")).toBe(
    "https://bitbucket.org/acme/demo",
  );
});

it("resolves configured SSH aliases and self-hosted GitLab without contacting the server", async () => {
  const hosts = [
    { host: "gitea", provider: "gitea" as const, webUrl: "https://git.example.com", icon: "Gitea" },
    { host: "gitlab.example.com", provider: "gitlab" as const, webUrl: "https://gitlab.example.com", icon: "Gitlab" },
  ];
  expect(parseRepoRemote("gitea:alex/notify.git", hosts)).toBe("https://git.example.com/alex/notify");
  expect(parseRepoRemote("ssh://git@gitlab.example.com:2222/team/sub/repo.git", hosts)).toBe("https://gitlab.example.com/team/sub/repo");
  expect(parseRepoRemote("git@github.com:acme/repo.git", hosts)).toBeNull();
  const repo = await root();
  await mkdir(path.join(repo, ".git"));
  await writeFile(path.join(repo, ".git", "config"), '[remote "origin"]\n  url = gitea:alex/notify.git\n');
  expect(await repoUrlForPath(repo, hosts)).toBe("https://git.example.com/alex/notify");
});

it("uses one configured host for its SSH aliases and direct remotes", () => {
  const hosts = [{ host: "git.codegears.ru", aliases: ["gitea"], name: "Gitea", provider: "gitea" as const, webUrl: "https://git.codegears.ru", icon: "Gitea" }];
  expect(parseRepoRemote("gitea:alex/rwsite-ru.git", hosts)).toBe("https://git.codegears.ru/alex/rwsite-ru");
  expect(parseRepoRemote("git@git.codegears.ru:alex/notify.git", hosts)).toBe("https://git.codegears.ru/alex/notify");
  expect(parseRepoRemote("ssh://git@git.codegears.ru:2222/alex/notify.git", hosts)).toBe("https://git.codegears.ru/alex/notify");
  expect(parseRepoRemote("other:alex/notify.git", hosts)).toBeNull();
});

it("rejects other hosts, wrong depth and junk", () => {
  expect(
    parseRepoRemote("https://gitlab.example.com/acme/demo.git"),
  ).toBeNull();
  expect(parseRepoRemote("git@example.org:acme/demo.git")).toBeNull();
  expect(parseRepoRemote("https://github.com/acme/demo/extra")).toBeNull();
  expect(parseRepoRemote("https://bitbucket.org/acme/demo/extra")).toBeNull();
  expect(parseRepoRemote("https://gitlab.com/acme")).toBeNull();
  expect(parseRepoRemote("https://gitlab.com/acme/../demo")).toBeNull();
  expect(parseRepoRemote("https://github.com/acme/demo?x=1")).toBeNull();
  expect(parseRepoRemote("https://constructor/acme/demo")).toBeNull();
  expect(parseRepoRemote("not a remote")).toBeNull();
  expect(parseRepoRemote("")).toBeNull();
  expect(parseRepoRemote(null)).toBeNull();
  expect(parseRepoRemote("https://github.com.evil/acme/demo")).toBeNull();
});

it("names the provider of a normalized URL", () => {
  expect(repoProviderForUrl("https://github.com/acme/demo")).toBe("github");
  expect(repoProviderForUrl("https://gitlab.com/acme/a/b")).toBe("gitlab");
  expect(repoProviderForUrl("https://bitbucket.org/acme/demo")).toBe(
    "bitbucket",
  );
  expect(repoProviderForUrl("https://example.org/acme/demo")).toBeNull();
});

it("reads origin from a folder with a GitHub remote and skips missing git", async () => {
  const withOrigin = await root();
  await mkdir(path.join(withOrigin, ".git"));
  await writeFile(
    path.join(withOrigin, ".git", "config"),
    `[core]\n\trepositoryformatversion = 0\n[remote "origin"]\n\turl = git@github.com:VKirill/demo.git\n`,
  );
  const bare = await root();
  await mkdir(path.join(bare, ".git"));
  await writeFile(
    path.join(bare, ".git", "config"),
    `[core]\n\trepositoryformatversion = 0\n`,
  );
  const missing = await root();
  const worktree = await root();
  await writeFile(
    path.join(worktree, ".git"),
    `gitdir: ${path.join(withOrigin, ".git")}\n`,
  );
  const { remotes } = await repoRemotes({
    paths: [withOrigin, bare, missing, worktree],
  });
  expect(remotes).toEqual([
    { path: withOrigin, url: "https://github.com/VKirill/demo", visibilityEligible: true },
    { path: bare, url: null, visibilityEligible: false },
    { path: missing, url: null, visibilityEligible: false },
    { path: worktree, url: "https://github.com/VKirill/demo", visibilityEligible: true },
  ]);
  expect(await repoUrlForPath(missing)).toBeNull();
});

it("uses a single named remote when origin is absent, and avoids ambiguous remotes", async () => {
  const repo = await root();
  await mkdir(path.join(repo, ".git"));
  const config = path.join(repo, ".git", "config");
  const hosts = [{ host: "git.example.com", aliases: ["gitea"], name: "Gitea", provider: "gitea" as const, webUrl: "https://git.example.com", icon: "Gitea" }];
  await writeFile(config, '[remote "gitea"]\n url = gitea:alex/family-finance.git\n');
  expect(await repoUrlForPath(repo, hosts)).toBe("https://git.example.com/alex/family-finance");
  await writeFile(config, '[remote "gitea"]\n url = gitea:alex/family-finance.git\n[remote "other"]\n url = gitea:alex/other.git\n');
  expect(await repoUrlForPath(repo, hosts)).toBeNull();
  await writeFile(config, '[remote "gitea"]\n url = gitea:alex/family-finance.git\n[remote "origin"]\n url = gitea:alex/preferred.git\n');
  expect(await repoUrlForPath(repo, hosts)).toBe("https://git.example.com/alex/preferred");
  for (const other of ["mirror", "origin"]) {
    await writeFile(config, '[remote "gitea"]\n url = gitea:alex/family-finance.git\n'
      + ` [remote "${other}"] # push-only\n pushurl = gitea:alex/mirror.git\n`);
    expect(await repoUrlForPath(repo, hosts)).toBeNull();
  }
});

it("does not mark an alias mapped to a public hosting origin as eligible for network checks", async () => {
  const repo = await root();
  await mkdir(path.join(repo, ".git"));
  await writeFile(path.join(repo, ".git", "config"), '[remote "origin"]\n url = git@internal:team/private.git\n');
  expect(await repoRemotes({ paths: [repo], hosts: [
    { host: "github.com", aliases: ["internal"], provider: "github", webUrl: "https://github.com" },
  ] })).toEqual({ remotes: [
    { path: repo, url: "https://github.com/team/private", visibilityEligible: false },
  ] });
});

it("walks up to the checkout when the section is a nested folder", async () => {
  const repo = await root();
  await mkdir(path.join(repo, ".git"));
  await writeFile(
    path.join(repo, ".git", "config"),
    `[remote "origin"]\n\turl = https://github.com/VKirill/nested.git\n`,
  );
  const nested = path.join(repo, "src", "app");
  await mkdir(nested, { recursive: true });
  expect(await repoUrlForPath(nested)).toBe(
    "https://github.com/VKirill/nested",
  );
});

it("treats an anonymous 404 as private and 200 as public", async () => {
  const original = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const href = String(input);
    requested.push(href);
    if (href.includes("hidden"))
      return new Response("Not Found", { status: 404 });
    if (href.includes("open")) return new Response("{}", { status: 200 });
    return new Response("no", { status: 403 });
  }) as typeof fetch;
  try {
    expect(await repoPrivateForUrl("https://github.com/acme/hidden")).toBe(
      true,
    );
    expect(await repoPrivateForUrl("https://github.com/acme/open")).toBe(false);
    expect(await repoPrivateForUrl("https://github.com/acme/other")).toBeNull();
    expect(await repoPrivateForUrl("https://gitlab.com/acme/sub/hidden")).toBe(
      true,
    );
    expect(await repoPrivateForUrl("https://bitbucket.org/acme/open")).toBe(
      false,
    );
    expect(await repoPrivateForUrl("https://example.org/acme/open")).toBeNull();
    expect(requested).toEqual([
      "https://api.github.com/repos/acme/hidden",
      "https://api.github.com/repos/acme/open",
      "https://api.github.com/repos/acme/other",
      "https://gitlab.com/api/v4/projects/acme%2Fsub%2Fhidden",
      "https://api.bitbucket.org/2.0/repositories/acme/open",
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

it("uses fixed API endpoints without credentials, redirects or referrers and enforces a deadline", async () => {
  const original = globalThis.fetch;
  const calls: [string, RequestInit | undefined][] = [];
  globalThis.fetch = (async (input, init) => {
    calls.push([String(input), init]);
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  try {
    for (const url of [
      "https://api.github.com/repos/a/b",
      "https://github.com/a/b?token=secret",
      "https://github.com/a/%2e%2e",
      "https://user:password@gitlab.com/a/b",
      "https://github.com/a/b/extra",
    ])
      expect(await repoPrivateForUrl(url)).toBeNull();
    expect(calls).toHaveLength(0);
    expect(await repoPrivateForUrl("https://gitlab.com/acme/sub/repo")).toBe(
      false,
    );
    const [href, init] = calls[0];
    expect(href).toBe("https://gitlab.com/api/v4/projects/acme%2Fsub%2Frepo");
    expect(init).toMatchObject({
      method: "GET",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
    expect(Object.keys(init!.headers!)).toEqual(["User-Agent"]);
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    for (const status of [301, 401, 403, 429, 500]) {
      globalThis.fetch = (async () =>
        new Response(null, { status })) as typeof fetch;
      expect(await repoPrivateForUrl("https://github.com/a/b")).toBeNull();
    }
    globalThis.fetch = (async (_input, init) => {
      expect(init!.signal!.aborted).toBe(true);
      throw new Error("aborted");
    }) as typeof fetch;
    const c = new AbortController();
    c.abort();
    expect(
      await repoPrivateForUrl("https://github.com/a/b", c.signal),
    ).toBeNull();
  } finally {
    globalThis.fetch = original;
  }
});

it("aborts a stalled request after four seconds", async () => {
  const network = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(
      async (_url, init) =>
        new Promise<Response>((_resolve, reject) =>
          init!.signal!.addEventListener(
            "abort",
            () => reject(new Error("timeout")),
            { once: true },
          ),
        ),
    );
  try {
    const result = repoPrivateForUrl("https://github.com/acme/stalled");
    expect(await result).toBeNull();
  } finally {
    network.mockRestore();
  }
});
