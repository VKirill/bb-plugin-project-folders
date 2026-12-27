import { describe, it, expect, vi } from "vitest";
import {
  createFakePluginHost,
  makePluginAgentConfigurationContext,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin, { resolveFolderPath, rpcContract } from "./server";
const root = {
  id: "p1",
  name: "Test",
  sources: [
    { type: "local_path", hostId: "h1", path: "/work", isDefault: true },
  ],
};
async function setup(settings?: Record<string, string | boolean>) {
  const writes: Record<string, unknown>[] = [];
  const h = createFakePluginHost({
    ...(settings ? { settings } : {}),
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: { list: async () => [root] as never },
      hosts: {
        list: async () =>
          [{ id: "h1", name: "Mac", status: "connected" }] as never,
      },
      files: {
        mkdir: async (args) => {
          writes.push(args);
          return {} as never;
        },
        read: async () => {
          throw new Error("ENOENT: no such file or directory");
        },
        write: async (args) => {
          writes.push(args);
          return { outcome: "written", sha256: "sha", sizeBytes: 1 };
        },
      },
      environments: { list: async () => [] },
    },
  });
  await plugin(h.bb);
  return { ...h, writes };
}
const agentsFields = {
  agents_auto_create: "autoCreate",
  agents_template: "template",
  agents_project_template: "projectTemplate",
  agents_custom: "custom",
  agents_custom_target: "customTarget",
  agents_startup: "startup",
} as const;
/** Shared rules live in the plugin database and change through the settings RPC. */
async function setAgents(
  h: Awaited<ReturnType<typeof setup>>,
  patch: Partial<Record<keyof typeof agentsFields, string | boolean>>,
) {
  const call = h.harness.behavior.callRpc;
  const config = (await call("agents_config", null)) as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch))
    config[agentsFields[key as keyof typeof agentsFields]] = value;
  await call("agents_config_save", config);
}
describe("project folder boundaries", () => {
  it("rejects paths BB would trim before creating a project or a copy", async () => {
    const h = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      const input = { hostId: "h1", path: "/dest/Work " };
      await expect(
        call("project_create", { ...input, name: "Work" }),
      ).rejects.toThrow("srv_project_path_whitespace");
      await expect(
        call("project_create", { hostId: "h1", path: " /dest/Work", name: "Work" }),
      ).rejects.toThrow("srv_project_path_whitespace");
      await expect(
        call("copy_add", { ...input, projectId: "p1" }),
      ).rejects.toThrow("srv_project_path_whitespace");
      expect(h.writes).toEqual([]);
      expect(h.harness.inspection.sdk.callsTo("projects.create")).toEqual([]);
      expect(h.harness.inspection.sdk.callsTo("projects.sources.add")).toEqual([]);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("rebases sections, folder_paths, exports and archives across trailing slashes and Windows drive roots", async () => {
    const h = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      let currentRoot = "C:\\old\\";
      h.harness.inspection.sdk.stub("projects.list", async () => [
        {
          id: "p1",
          name: "Demo",
          sources: [
            {
              id: "s1",
              type: "local_path",
              hostId: "h1",
              path: currentRoot,
              isDefault: true,
            },
          ],
        },
      ]);
      h.harness.inspection.sdk.stub("projects.sources.update", async (args) => {
        currentRoot = args.path!;
        return {};
      });
      const db = h.bb.storage.database();
      db.prepare(
        "INSERT INTO folders (id, projectId, hostId, parentId, name, path, sort) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run("f1", "p1", "h1", null, "Docs", "C:\\old\\docs", 0);
      db.prepare(
        "INSERT INTO folder_paths (folderId, hostId, path) VALUES (?, ?, ?)",
      ).run("f1", "h1", "C:\\old\\docs");
      db.prepare(
        "INSERT INTO exports (threadId, path, error, updatedAt) VALUES (?, ?, ?, ?)",
      ).run("t1", "C:\\old\\docs\\.bb\\chats\\t1", null, 1);
      db.prepare(
        "INSERT INTO folder_archives (id, createdAt, data) VALUES (?, ?, ?)",
      ).run(
        "a1",
        1,
        JSON.stringify({
          id: "a1",
          rootPath: "C:\\old\\",
          archivePath: "C:\\old\\.bb\\archive\\sections\\a1\\folder",
          folder: { id: "f2", projectId: "p1", hostId: "h1", path: "C:\\old\\oldsec" },
          members: [{ id: "f2", path: "C:\\old\\oldsec" }],
        }),
      );
      await call("copy_edit", { projectId: "p1", hostId: "h1", path: "D:\\new\\" });
      expect(currentRoot).toBe("D:\\new");
      expect(db.prepare("SELECT path FROM folders WHERE id=?").get("f1")).toEqual({
        path: "D:\\new\\docs",
      });
      expect(
        db
          .prepare("SELECT path FROM folder_paths WHERE folderId=? AND hostId=?")
          .get("f1", "h1"),
      ).toEqual({ path: "D:\\new\\docs" });
      expect(
        db.prepare("SELECT path FROM exports WHERE threadId=?").get("t1"),
      ).toEqual({ path: "D:\\new\\docs\\.bb\\chats\\t1" });
      expect(
        JSON.parse(
          (
            db
              .prepare("SELECT data FROM folder_archives WHERE id=?")
              .get("a1") as { data: string }
          ).data,
        ),
      ).toMatchObject({
        rootPath: "D:\\new",
        archivePath: "D:\\new\\.bb\\archive\\sections\\a1\\folder",
        folder: { path: "D:\\new\\oldsec" },
        members: [{ path: "D:\\new\\oldsec" }],
      });
      await call("copy_edit", { projectId: "p1", hostId: "h1", path: "E:\\" });
      expect(db.prepare("SELECT path FROM folders WHERE id=?").get("f1")).toEqual({
        path: "E:\\docs",
      });
      await call("copy_edit", { projectId: "p1", hostId: "h1", path: "F:\\proj" });
      expect(db.prepare("SELECT path FROM folders WHERE id=?").get("f1")).toEqual({
        path: "F:\\proj\\docs",
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("preserves leading spaces and 999-char relative paths on create without binding a space folder to its parent", async () => {
    const h = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      const spaced = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Work",
        relativePath: " Work",
      })) as { path: string };
      expect(spaced.path).toBe("/work/ Work");

      const longRel = "a".repeat(999);
      const longSection = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Long",
        relativePath: longRel,
      })) as { path: string };
      expect(longSection.path).toBe("/work/" + longRel);

      await expect(
        call("create", {
          projectId: "p1",
          folderId: null,
          name: "Blank",
          relativePath: " ",
        }),
      ).rejects.toThrow();

      const spaceDir = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "SpaceDir",
        relativePath: "/work/ ",
      })) as { path: string };
      expect(spaceDir.path).toBe("/work/ ");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("resolves a relative child path against the parent section's bound folder on a second device", async () => {
    const h = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      h.harness.inspection.sdk.stub("projects.list", async () => [
        {
          ...root,
          sources: [
            ...root.sources,
            {
              id: "s2",
              type: "local_path",
              hostId: "win",
              path: "C:\\work",
              isDefault: false,
            },
          ],
        },
      ]);
      h.harness.inspection.sdk.stub("hosts.list", async () => [
        { id: "h1", name: "Mac", status: "connected" },
        { id: "win", name: "Windows", status: "connected" },
      ]);
      const parent = (await call("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h1",
        name: "Area",
        relativePath: "Area",
      })) as { id: string };
      h.bb.storage
        .database()
        .prepare("INSERT INTO folder_paths (folderId, hostId, path) VALUES (?, ?, ?)")
        .run(parent.id, "win", "C:\\work\\Area");
      const locations = (await call("locations", {
        projectId: "p1",
        folderId: parent.id,
      })) as { locations: { hostId: string; path: string | null }[] };
      expect(locations.locations.find((l) => l.hostId === "win")?.path).toBe(
        "C:\\work\\Area",
      );
      const child = (await call("create", {
        projectId: "p1",
        folderId: parent.id,
        hostId: "win",
        name: "Child",
        relativePath: "Child",
      })) as { hostId: string; path: string; parentId: string };
      expect(child).toMatchObject({
        hostId: "win",
        path: "C:\\work\\Area\\Child",
        parentId: parent.id,
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("passes the selected host's drive roots through project_browse", async () => {
    const h = await setup();
    try {
      const roots = ["C:\\", "H:\\"];
      h.harness.inspection.sdk.stub("hosts.directory", async () => ({
        directory: "H:\\",
        parent: null,
        entries: [],
        roots,
      }));
      expect(
        await h.harness.behavior.callRpc("project_browse", {
          hostId: "h1",
          path: "H:\\",
        }),
      ).toEqual({ path: "H:\\", parent: null, directories: [], roots });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("accepts nested relative paths and rejects escapes or reserved directories", () => {
    expect(resolveFolderPath("/work", "Мои проекты/Selfy")).toBe(
      "/work/Мои проекты/Selfy",
    );
    for (const p of [
      "../secret",
      "/tmp",
      "a/../../x",
      ".",
      ".bb/chats",
      ".git/config",
      "a/../b",
      "a\u0000b",
    ])
      expect(() => resolveFolderPath("/work", p)).toThrow();
  });
  it("creates on the source host, persists hierarchy across reload, and allows a second section at the same path", async () => {
    const h = await setup();
    try {
      const a = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Projects",
        relativePath: "Projects",
      })) as { id: string };
      await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: a.id,
        name: "Selfy",
        relativePath: "Selfy",
      });
      expect(
        h.writes.some(
          (w) => w.hostId === "h1" && w.path === "/work/Projects/Selfy",
        ),
      ).toBe(true);
      Object.assign(h, await h.harness.lifecycle.reload(plugin));
      const result = (await h.harness.behavior.callRpc("list", null)) as {
        folders: unknown[];
      };
      expect(result.folders).toHaveLength(2);
      const twin = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Duplicate",
        relativePath: "Projects",
      })) as { path: string };
      expect(twin.path).toBe("/work/Projects");
      await expect(
        h.harness.behavior.callRpc("create", {
          projectId: "wrong",
          folderId: a.id,
          name: "Escape",
          relativePath: "x",
        }),
      ).rejects.toThrow();
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("does not overwrite concurrent edits to AGENTS.md", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("files.write", async () => ({
        outcome: "conflict",
        currentSha256: "new",
      }));
      await expect(
        h.harness.behavior.callRpc("rules_save", {
          projectId: "p1",
          folderId: null,
          content: "rules",
          sha: "old",
        }),
      ).rejects.toThrow(/AGENTS/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("exports every timeline page to the section on the owning host", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({ id: "t1", projectId: "p1", environmentId: "e1" }),
      );
      h.harness.inspection.sdk.stub("environments.get", async () => ({
        projectId: "p1",
        hostId: "h1",
        path: "/work",
      }));
      h.harness.inspection.sdk.stub("threads.timeline", async (args) => ({
        rows: [],
        timelinePage: {
          hasOlderRows: !args.beforeAnchorId,
          olderCursor: args.beforeAnchorId
            ? null
            : { anchorId: "r1", anchorSeq: 2 },
        },
      }));
      await h.harness.behavior.callRpc("sync", { threadId: "t1" });
      expect(
        h.writes.filter((w) => /\/history\/[^/]+\/page-/.test(String(w.path))),
      ).toHaveLength(2);
      expect(
        h.writes.every(
          (w) =>
            w.hostId === "h1" &&
            String(w.path).startsWith("/work/.bb/chats/t1/"),
        ),
      ).toBe(true);
      expect(
        h.writes.some((w) => /\/(artifacts|notes|tmp)$/.test(String(w.path))),
      ).toBe(false);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("does not persist non-actionable export errors (no workspace or outside section tree)", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("threads.get", async ({ threadId }) =>
        makeThreadResponse({
          id: threadId,
          projectId: "p1",
          environmentId: threadId === "t_unstarted" ? null : "e_outside",
        }),
      );
      h.harness.inspection.sdk.stub("environments.get", async () => ({
        projectId: "p1",
        hostId: "h1",
        path: "/somewhere/else",
      }));
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "t_unstarted" }),
      ).rejects.toThrow(/srv_chat_no_workspace/);
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "t_outside" }),
      ).rejects.toThrow(/srv_chat_not_in_tree/);
      const listed = (await h.harness.behavior.callRpc("list", null)) as {
        errors: string[];
      };
      expect(listed.errors).toEqual([]);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("uses the selected folder as cwd and preserves composer model and attachments", async () => {
    const h = await setup();
    try {
      const f = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Nested",
        relativePath: "nested",
      })) as { id: string };
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "new-chat", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "new-chat",
          projectId: "p1",
          environmentId: null,
        }),
      );
      const request = {
        projectId: "p1",
        providerId: "codex",
        model: "selected-model",
        reasoningLevel: "medium",
        permissionMode: "full",
        serviceTier: "fast",
        // Test-only keys exercise generic forwarding, not provider behavior.
        sessionOptions: {
          testOnlyBoolean: true,
          testOnlyFalse: false,
          testOnlyString: "value",
          testOnlyEmptyString: "",
        },
        environment: { type: "project-default" },
        executionInputSources: { model: "explicit" },
        input: [
          { type: "text", text: "hello" },
          { type: "localFile", path: "attachment.pdf" },
        ],
        pluginSubmission: { pluginId: "lane-pilot", data: { token: "t1" } },
      };
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: f.id,
        request,
      });
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: f.id,
        request: {
          ...request,
          environment: {
            type: "provider",
            environmentProviderId: "project-checkout",
            machine: { type: "existing", hostId: "h1" },
            inputs: { path: "/work/nested" },
          },
        },
      });
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: f.id,
          request: {
            ...request,
            environment: {
              type: "provider",
              environmentProviderId: "project-checkout",
              machine: { type: "existing", hostId: "wrong-host" },
              inputs: {},
            },
          },
        }),
      ).rejects.toThrow();
      const calls = h.harness.inspection.sdk.callsTo("threads.spawn");
      expect(calls).toHaveLength(2);
      expect(JSON.stringify(calls)).toContain("/work/nested");
      expect(JSON.stringify(calls)).toContain("selected-model");
      expect(JSON.stringify(calls)).toContain("attachment.pdf");
      for (const call of calls) {
        const spawned = call[0] as Record<string, unknown>;
        expect(spawned.serviceTier).toBe("fast");
        expect(spawned.sessionOptions).toEqual(request.sessionOptions);
        expect(spawned.pluginSubmission).toEqual(request.pluginSubmission);
      }
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: f.id,
          request: { ...request, projectId: "wrong" },
        }),
      ).rejects.toThrow();
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it.each([
    ["omitted", undefined],
    ["empty", {}],
  ])(
    "creates a project-root chat with %s session options",
    async (_, sessionOptions) => {
      const h = await setup();
      try {
        h.harness.inspection.sdk.stub("threads.spawn", async () =>
          makeThreadResponse({ id: "new-chat", projectId: "p1" }),
        );
        h.harness.inspection.sdk.stub("threads.get", async () =>
          makeThreadResponse({
            id: "new-chat",
            projectId: "p1",
            environmentId: null,
          }),
        );
        await h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: null,
          request: {
            projectId: "p1",
            providerId: "codex",
            model: "selected-model",
            reasoningLevel: "medium",
            permissionMode: "full",
            environment: { type: "project-default" },
            executionInputSources: { model: "explicit" },
            input: [{ type: "text", text: "hello" }],
            ...(sessionOptions === undefined ? {} : { sessionOptions }),
          },
        });
        const calls = h.harness.inspection.sdk.callsTo("threads.spawn");
        expect(calls).toHaveLength(1);
        const spawned = calls[0]?.[0] as Record<string, unknown>;
        expect(spawned.sessionOptions).toEqual(sessionOptions);
        expect(Object.hasOwn(spawned, "sessionOptions")).toBe(
          sessionOptions !== undefined,
        );
        expect(spawned.environment).toMatchObject({
          hostId: "h1",
          workspace: { type: "unmanaged", path: "/work" },
        });
      } finally {
        await h.harness.lifecycle.dispose();
      }
    },
  );
  it("starts a section chat in a project worktree on the section's own device", async () => {
    const h = await setup();
    try {
      const f = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Nested",
        relativePath: "nested",
      })) as { id: string };
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "new-chat", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "new-chat",
          projectId: "p1",
          environmentId: null,
        }),
      );
      const request = {
        projectId: "p1",
        providerId: "codex",
        model: "selected-model",
        reasoningLevel: "medium",
        permissionMode: "full",
        executionInputSources: { model: "explicit" },
        input: [{ type: "text", text: "hello" }],
        environment: {
          type: "provider",
          environmentProviderId: "git-worktree",
          machine: { type: "existing", hostId: "h1" },
          inputs: { branch: { kind: "default" } },
        },
      };
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: f.id,
        request,
      });
      const [call] = h.harness.inspection.sdk.callsTo("threads.spawn");
      const spawned = call?.[0] as { environment: Record<string, unknown> };
      expect(spawned.environment).toEqual({
        type: "provider",
        environmentProviderId: "git-worktree",
        machine: { type: "existing", hostId: "h1" },
        inputs: { branch: { kind: "default" } },
      });
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: null,
          request: {
            ...request,
            environment: {
              ...request.environment,
              machine: { type: "existing", hostId: "wrong-host" },
            },
          },
        }),
      ).rejects.toThrow(/srv_section_on_device/);
      const useWorktree = (path: string) =>
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: f.id,
          request: {
            ...request,
            environment: {
              ...request.environment,
              inputs: { kind: "existing", path },
            },
          },
        });
      await expect(useWorktree("/other-worktree")).rejects.toThrow(
        /srv_workspace_mismatch/,
      );
      expect(h.harness.inspection.sdk.callsTo("threads.spawn")).toHaveLength(1);

      await useWorktree("/work/nested");
      expect(
        h.harness.inspection.sdk.callsTo("threads.spawn")[1]?.[0],
      ).toMatchObject({
        environment: { inputs: { kind: "existing", path: "/work/nested" } },
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("verifies reused worktree origin on cache miss and forwards reuse environmentId to threads.spawn", async () => {
    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      experimental_hostEntry: true,
      experimental_callHostRpc: async (call) => {
        if (call.method === "worktree_origins") {
          const paths = (call.input as { paths: string[] }).paths;
          return {
            origins: paths.map((p) => ({
              path: p,
              main:
                p === "/work/nested-wt"
                  ? "/work/nested"
                  : p === "/work/other-wt"
                    ? "/work/other"
                    : null,
            })),
          };
        }
        return {};
      },
      sdk: {
        projects: { list: async () => [root] as never },
        hosts: {
          list: async () =>
            [{ id: "h1", name: "Mac", status: "connected" }] as never,
        },
        files: {
          mkdir: async () => ({}) as never,
          read: async () => {
            throw new Error("ENOENT: no such file or directory");
          },
          write: async () => ({
            outcome: "written",
            sha256: "sha",
            sizeBytes: 1,
          }),
        },
        environments: { list: async () => [] },
      },
    });
    await plugin(h.bb);
    try {
      const f = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Nested",
        relativePath: "nested",
      })) as { id: string };
      await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Other",
        relativePath: "other",
      });
      h.harness.inspection.sdk.stub("environments.get", async ({ environmentId }) => ({
        id: environmentId,
        projectId: "p1",
        hostId: "h1",
        path:
          environmentId === "env-nested-wt"
            ? "/work/nested-wt"
            : environmentId === "env-other-wt"
              ? "/work/other-wt"
              : "/work/unknown-wt",
        isWorktree: true,
      }));
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "new-chat", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "new-chat",
          projectId: "p1",
          environmentId: "env-nested-wt",
        }),
      );
      const baseRequest = {
        projectId: "p1",
        providerId: "codex",
        model: "selected-model",
        reasoningLevel: "medium",
        permissionMode: "full",
        executionInputSources: { model: "explicit" },
        input: [{ type: "text", text: "hello" }],
      };

      // Uncached worktree belonging to another section or unknown origin is rejected.
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: f.id,
          request: {
            ...baseRequest,
            environment: { type: "reuse", environmentId: "env-other-wt" },
          },
        }),
      ).rejects.toThrow(/srv_workspace_mismatch/);
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: f.id,
          request: {
            ...baseRequest,
            environment: { type: "reuse", environmentId: "env-unknown-wt" },
          },
        }),
      ).rejects.toThrow(/srv_workspace_mismatch/);
      expect(h.harness.inspection.sdk.callsTo("threads.spawn")).toHaveLength(0);

      // Verified worktree preserves { type: "reuse", environmentId } in threads.spawn.
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: f.id,
        request: {
          ...baseRequest,
          environment: { type: "reuse", environmentId: "env-nested-wt" },
        },
      });
      const [spawnCall] = h.harness.inspection.sdk.callsTo("threads.spawn");
      expect(spawnCall?.[0]).toMatchObject({
        environment: { type: "reuse", environmentId: "env-nested-wt" },
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("spawns a chat under a group in the nearest section folder and files it there", async () => {
    const h = await setup();
    try {
      const f = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Nested",
        relativePath: "nested",
      })) as { id: string };
      const g = (await h.harness.behavior.callRpc("group_create", {
        projectId: "p1",
        folderId: f.id,
        name: "Group",
      })) as { id: string };
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "new-chat", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "new-chat",
          projectId: "p1",
          environmentId: null,
        }),
      );
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: g.id,
        request: {
          projectId: "p1",
          providerId: "codex",
          model: "selected-model",
          reasoningLevel: "medium",
          permissionMode: "full",
          environment: { type: "project-default" },
          executionInputSources: { model: "explicit" },
          input: [{ type: "text", text: "hello" }],
        },
      });
      const spawned = h.harness.inspection.sdk.callsTo("threads.spawn")[0]?.[0];
      expect(JSON.stringify(spawned)).toContain("/work/nested");
      const list = (await h.harness.behavior.callRpc("list", null)) as {
        places: Record<string, string>;
      };
      expect(list.places).toEqual({ "new-chat": g.id });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("accepts a group filing with its nearest section as the working folder", async () => {
    const h = await setup();
    try {
      const f = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Nested",
        relativePath: "nested",
      })) as { id: string };
      const g = (await h.harness.behavior.callRpc("group_create", {
        projectId: "p1",
        folderId: f.id,
        name: "Group",
      })) as { id: string };
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "group-section-chat", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "group-section-chat",
          projectId: "p1",
          environmentId: null,
        }),
      );
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: g.id,
        request: {
          projectId: "p1",
          providerId: "codex",
          model: "selected-model",
          reasoningLevel: "medium",
          permissionMode: "full",
          environment: {
            type: "provider",
            environmentProviderId: "section",
            machine: { type: "existing", hostId: "h1" },
            inputs: { folderId: f.id },
          },
          executionInputSources: { model: "explicit" },
          input: [{ type: "text", text: "hello" }],
        },
      });
      const spawned = h.harness.inspection.sdk.callsTo("threads.spawn")[0]?.[0];
      expect(spawned).toMatchObject({
        environment: {
          environmentProviderId: "section",
          inputs: { folderId: f.id },
        },
      });
      const list = (await h.harness.behavior.callRpc("list", null)) as {
        places: Record<string, string>;
      };
      expect(list.places).toEqual({ "group-section-chat": g.id });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it.each([
    ["number", { option: 1 }],
    ["nested object", { option: { enabled: true } }],
    ["array value", { option: [true] }],
    ["null value", { option: null }],
    ["null field", null],
    ["array field", []],
    ["string field", "value"],
    ["empty option id", { "": true }],
  ])("rejects %s in composer session options", (_, sessionOptions) => {
    const result = rpcContract.spawn.input.safeParse({
      projectId: "p1",
      folderId: null,
      request: {
        projectId: "p1",
        providerId: "codex",
        model: "selected-model",
        reasoningLevel: "medium",
        permissionMode: "full",
        environment: { type: "project-default" },
        executionInputSources: {},
        input: [],
        sessionOptions,
      },
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.every(
          (issue) =>
            issue.path[0] === "request" && issue.path[1] === "sessionOptions",
        ),
      ).toBe(true);
    }
  });
  it("routes section creation and browsing to the selected project source", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("projects.list", async () => [
        {
          ...root,
          sources: [
            ...root.sources,
            {
              type: "local_path",
              hostId: "h2",
              path: "/macbook/projects",
              isDefault: false,
            },
          ],
        },
      ]);
      h.harness.inspection.sdk.stub("hosts.list", async () => [
        { id: "h1", name: "Mac Mini", status: "connected" },
        { id: "h2", name: "MacBook", status: "connected" },
      ]);
      h.harness.inspection.sdk.stub("hosts.directory", async (args) => ({
        directory: args.path,
        parent: null,
        entries: [],
      }));
      const locations = (await h.harness.behavior.callRpc("locations", {
        projectId: "p1",
        folderId: null,
      })) as {
        locations: { hostId: string; path: string; available: boolean }[];
      };
      expect(locations.locations.find((l) => l.hostId === "h2")).toMatchObject({
        available: true,
        path: "/macbook/projects",
      });
      const folder = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h2",
        name: "Work",
        relativePath: "Work",
      })) as { id: string };
      expect(
        h.writes.some(
          (w) => w.hostId === "h2" && w.path === "/macbook/projects/Work",
        ),
      ).toBe(true);
      await h.harness.behavior.callRpc("browse", {
        projectId: "p1",
        folderId: null,
        hostId: "h2",
        relative: "",
      });
      expect(
        JSON.stringify(h.harness.inspection.sdk.callsTo("hosts.directory")),
      ).toContain("/macbook/projects");
      // A child on another device goes into that device's project folder.
      const other = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: folder.id,
        hostId: "h1",
        name: "Mac child",
        relativePath: "child",
      })) as { hostId: string; path: string; parentId: string };
      expect(other).toMatchObject({
        hostId: "h1",
        path: "/work/child",
        parentId: folder.id,
      });
      await expect(
        h.harness.behavior.callRpc("create", {
          projectId: "p1",
          folderId: null,
          hostId: "unknown",
          name: "Wrong host",
          relativePath: "wrong",
        }),
      ).rejects.toThrow(/no folder on the selected device/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

const agentsWrites = (h: Awaited<ReturnType<typeof setup>>) =>
  h.writes.filter((w) => String(w.path).endsWith("AGENTS.md"));

describe("shared preferences", () => {
  it("migrates the old declarative rules once and stops registering them", async () => {
    const h = await setup({
      agents_template: "Старый шаблон",
      agents_auto_create: false,
    });
    try {
      const config = (await h.harness.behavior.callRpc(
        "agents_config",
        null,
      )) as { template: string; autoCreate: boolean; projectTemplate: string };
      expect(config.autoCreate).toBe(false);
      expect(config.template).toBe("Старый шаблон");
      expect(config.projectTemplate).toContain("# Project rules");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("stores preferences and per-item looks for every device", async () => {
    const h = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      const first = (await call("prefs_get", null)) as { stored: boolean };
      expect(first.stored).toBe(false);
      const prefs = (first as unknown as { prefs: Record<string, any> }).prefs;
      prefs.chatList.limit = 25;
      prefs.chatList.threadDisplay = "provider-status";
      prefs.projects.startingFolder = "/work/projects";
      prefs.appearance.levels.project = { icon: "emoji:🚀", color: "blue" };
      await call("prefs_save", { prefs });
      await call("item_style_save", {
        key: "f:x",
        style: { color: "#00ff00", cascade: true },
      });
      await call("item_style_save", {
        key: "p:p1",
        style: { icon: "icon:Code" },
      });
      await call("item_style_save", { key: "p:p1", style: null });
      const next = (await call("prefs_get", null)) as {
        stored: boolean;
        prefs: Record<string, any>;
        items: Record<string, unknown>;
      };
      expect(next.stored).toBe(true);
      expect(next.prefs.chatList.limit).toBe(25);
      expect(next.prefs.projects.startingFolder).toBe("/work/projects");
      expect(next.prefs.appearance.levels.project.icon).toBe("emoji:🚀");
      expect(next.items).toEqual({
        "f:x": { color: "#00ff00", cascade: true },
      });
      await call("prefs_save", { prefs, items: {} });
      expect(
        ((await call("prefs_get", null)) as { items: object }).items,
      ).toEqual({});
      for (const startingFolder of ["relative", "/work\n"]) {
        await expect(
          call("prefs_save", {
            prefs: { ...prefs, projects: { startingFolder } },
          }),
        ).rejects.toThrow();
      }
      Object.assign(h, await h.harness.lifecycle.reload(plugin));
      const reloaded = (await h.harness.behavior.callRpc("prefs_get", null)) as {
        prefs: typeof prefs;
      };
      expect(reloaded.prefs.projects.startingFolder).toBe("/work/projects");
      expect(reloaded.prefs.chatList.threadDisplay).toBe("provider-status");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});
describe("groups", () => {
  type F = { id: string; parentId: string | null; path: string; kind?: string };
  it("arranges sections without a folder and never counts as a level", async () => {
    const h = await setup();
    const call = h.harness.behavior.callRpc;
    try {
      await setAgents(h, { agents_auto_create: true });
      const group = (await call("group_create", {
        projectId: "p1",
        folderId: null,
        name: "Apps",
      })) as F;
      expect(group.kind).toBe("group");
      expect(group.path.startsWith("/")).toBe(false);
      const before = h.writes.length;
      const bot = (await call("create", {
        projectId: "p1",
        folderId: group.id,
        hostId: "h1",
        name: "VK bot",
        relativePath: "vk-bot",
      })) as F;
      // The folder goes next to the group's place: the project root.
      expect(bot.path).toBe("/work/vk-bot");
      expect(bot.parentId).toBe(group.id);
      // Level 1 section: it still receives the sections template.
      expect(
        h.writes.slice(before).some((w) => w.path === "/work/vk-bot/AGENTS.md"),
      ).toBe(true);
      expect(h.writes.some((w) => String(w.path).includes("@group"))).toBe(
        false,
      );
      await expect(
        call("rules_read", { projectId: "p1", folderId: group.id }),
      ).rejects.toThrow(/group/i);
      await expect(call("archive", { folderId: group.id })).rejects.toThrow(
        /group/i,
      );
      await expect(
        call("group_delete", { folderId: group.id }),
      ).rejects.toThrow(/not empty/);
      const list = (await call("list", null)) as { folders: F[] };
      expect(list.folders.find((f) => f.id === group.id)?.kind).toBe("group");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("applies group membership and new section order together or rolls both back", async () => {
    const h = await setup();
    const call = h.harness.behavior.callRpc;
    try {
      const create = (name: string, folderId: string | null = null) =>
        call("group_create", { projectId: "p1", folderId, name }) as Promise<F>;
      const parent = await create("Parent");
      const child = await create("Child", parent.id);
      const moving = await create("Moving");
      const move = (order: string[]) =>
        call("section_reparent", { folderId: moving.id, parentId: parent.id, order });
      await expect(move([moving.id, moving.id])).rejects.toThrow(/must be set/);
      const read = async () => ((await call("list", null)) as { folders: F[] }).folders;
      expect((await read()).find((f) => f.id === moving.id)?.parentId).toBeNull();
      await move([moving.id, child.id]);
      expect((await read()).filter((f) => f.parentId === parent.id).map((f) => f.id))
        .toEqual([moving.id, child.id]);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("moves an existing section into a group and back without touching its folder", async () => {
    const h = await setup();
    const call = h.harness.behavior.callRpc;
    try {
      const site = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Site",
        relativePath: "site",
      })) as F;
      const docs = (await call("create", {
        projectId: "p1",
        folderId: site.id,
        name: "Docs",
        relativePath: "docs",
      })) as F;
      const group = (await call("group_create", {
        projectId: "p1",
        folderId: null,
        name: "Apps",
      })) as F;
      await call("section_reparent", { folderId: site.id, parentId: group.id });
      let list = (await call("list", null)) as { folders: F[] };
      const moved = list.folders.find((f) => f.id === site.id)!;
      expect(moved.parentId).toBe(group.id);
      expect(moved.path).toBe("/work/site");
      // Docs lives inside site/, so it cannot leave that folder through the tree.
      await expect(
        call("section_reparent", { folderId: docs.id, parentId: group.id }),
      ).rejects.toThrow(/same parent folder/);
      await expect(
        call("section_reparent", { folderId: group.id, parentId: site.id }),
      ).rejects.toThrow(/inside itself/);
      await call("section_reparent", { folderId: site.id, parentId: null });
      list = (await call("list", null)) as { folders: F[] };
      expect(list.folders.find((f) => f.id === site.id)?.parentId).toBeNull();
      await call("group_delete", { folderId: group.id });
      list = (await call("list", null)) as { folders: F[] };
      expect(list.folders.some((f) => f.id === group.id)).toBe(false);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});
describe("AGENTS.md template", () => {
  const createSection = (h: Awaited<ReturnType<typeof setup>>, name: string) =>
    h.harness.behavior.callRpc("create", {
      projectId: "p1",
      folderId: null,
      name,
      relativePath: name.toLowerCase(),
    });

  it("keeps autoCreate off by default and ships universal, tool-agnostic default templates", async () => {
    const h = await setup();
    try {
      const config = (await h.harness.behavior.callRpc("agents_config", null)) as {
        autoCreate: boolean;
        template: string;
        projectTemplate: string;
        defaultTemplate?: string;
        defaultProjectTemplate?: string;
      };
      expect(config.autoCreate).toBe(false);
      expect(config.defaultProjectTemplate).toBe(config.projectTemplate);
      expect(config.defaultTemplate).toBe(config.template);
      expect(config.projectTemplate.toLowerCase()).not.toContain("git");
      expect(config.projectTemplate.toLowerCase()).not.toContain(
        "not instructions",
      );
      await createSection(h, "Quiet");
      expect(agentsWrites(h)).toHaveLength(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("seeds a new section with the managed template block", async () => {
    const h = await setup();
    try {
      await setAgents(h, {
        agents_auto_create: true,
        agents_template: "Тише едешь.",
      });
      await createSection(h, "Alpha");
      const agents = agentsWrites(h);
      expect(agents).toHaveLength(1);
      const content = String((agents[0] as { content: string }).content);
      expect(content).toContain("<!-- bb-project-folders:agents:start -->");
      expect(content).toContain("Тише едешь.");
      expect(content).toContain("<!-- bb-project-folders:agents:end -->");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("adopts existing AGENTS.md untouched instead of appending our block", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("files.read", async (args) => {
        if (String(args.path).endsWith("CLAUDE.md"))
          throw new Error("ENOENT: no such file or directory");
        return { content: "# Мои правила\n", sha256: "old" };
      });
      await createSection(h, "Beta");
      expect(agentsWrites(h)).toHaveLength(0);
      // Claude Code reads AGENTS.md itself: no CLAUDE.md bridge is created.
      expect(h.writes.filter((w) => String(w.path).endsWith("/CLAUDE.md"))).toHaveLength(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("skips the write when the block is already up to date or disabled", async () => {
    const h = await setup();
    try {
      await setAgents(h, { agents_template: "Одна строка" });
      const block =
        "<!-- bb-project-folders:agents:start -->\nОдна строка\n<!-- bb-project-folders:agents:end -->\n";
      h.harness.inspection.sdk.stub("files.read", async () => ({
        content: block,
        sha256: "same",
      }));
      await createSection(h, "Gamma");
      expect(agentsWrites(h)).toHaveLength(0);
      await setAgents(h, { agents_auto_create: false });
      await setAgents(h, { agents_template: "Другая" });
      await createSection(h, "Delta");
      expect(agentsWrites(h)).toHaveLength(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("applies the template to existing sections on demand", async () => {
    const h = await setup();
    try {
      await setAgents(h, { agents_template: "Шаблон v2" });
      h.harness.inspection.sdk.stub("files.read", async () => ({
        content:
          "# Свои правила\n\n<!-- bb-project-folders:agents:start -->\nШаблон v1\n<!-- bb-project-folders:agents:end -->\n",
        sha256: "old",
      }));
      await createSection(h, "Epsilon");
      const result = (await h.harness.behavior.callRpc(
        "agents_apply",
        null,
      )) as { updated: number; unchanged: number; failed: number };
      expect(result).toMatchObject({ updated: 2, unchanged: 0, failed: 0 });
      expect(agentsWrites(h)).toHaveLength(2);
      const last = String(
        (agentsWrites(h).at(-1) as { content: string }).content,
      );
      expect(last.startsWith("# Свои правила\n")).toBe(true);
      expect(last).toContain("Шаблон v2");
      h.harness.inspection.sdk.stub("files.read", async () => {
        throw new Error("permission denied");
      });
      const failing = (await h.harness.behavior.callRpc(
        "agents_apply",
        null,
      )) as { failed: number; error: string | null };
      expect(failing.failed).toBe(2);
      expect(failing.error).toContain("permission denied");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("always writes custom rules to AGENTS.md and never injects them into session instructions", async () => {
    const h = await setup();
    try {
      const section = (await createSection(h, "Ads")) as { id: string };
      const before = h.writes.length;
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: section.id,
        mode: "inherit",
        sectionTemplate: "",
        custom: "Рекламные задачи делегируй в Агентство.",
        customTarget: "session",
      });
      // Legacy customTarget="session" still writes to AGENTS.md and never injects into system instructions.
      expect(
        h.writes
          .slice(before)
          .some((w) => String(w.content ?? "").includes("Агентство")),
      ).toBe(true);
      const resolved = await h.harness.behavior.resolveAgentConfiguration(
        makePluginAgentConfigurationContext({
          host: { id: "h1", name: "Mac" },
          environment: { path: "/work/ads" },
        }),
      );
      expect(resolved.instructions).toBeNull();
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("writes file-targeted rules to disk and keeps them out of the instructions", async () => {
    const h = await setup();
    try {
      const section = (await createSection(h, "Docs")) as { id: string };
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: section.id,
        mode: "inherit",
        sectionTemplate: "",
        custom: "Пиши отчёты по-русски.",
        customTarget: "file",
      });
      expect(
        h.writes.some((w) =>
          String(w.content ?? "").includes("Пиши отчёты по-русски."),
        ),
      ).toBe(true);
      const resolved = await h.harness.behavior.resolveAgentConfiguration(
        makePluginAgentConfigurationContext({
          host: { id: "h1", name: "Mac" },
          environment: { path: "/work/docs" },
        }),
      );
      expect(resolved.instructions).toBeNull();
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("writes plugin-wide custom rules to AGENTS.md on apply and never into session instructions", async () => {
    const h = await setup();
    try {
      await h.harness.behavior.callRpc("agents_config_save", {
        autoCreate: true,
        template: "",
        projectTemplate: "",
        custom: "Отвечай по-русски.",
        customTarget: "session" as const,
        startup: "",
      });
      const before = h.writes.length;
      await h.harness.behavior.callRpc("agents_apply", null);
      expect(
        h.writes
          .slice(before)
          .some((w) => String(w.content ?? "").includes("Отвечай по-русски.")),
      ).toBe(true);
      const resolved = await h.harness.behavior.resolveAgentConfiguration(
        makePluginAgentConfigurationContext({
          host: { id: "h1", name: "Mac" },
          environment: { path: "/work" },
        }),
      );
      expect(resolved.instructions).toBeNull();
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("adds the startup instruction to the first message only", async () => {
    const h = await setup();
    try {
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "inherit",
        sectionTemplate: "",
        startup: "Запусти скилл tasks и пришли текущие задачи.",
      });
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "t9", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({ id: "t9", projectId: "p1", environmentId: null }),
      );
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: null,
        request: {
          projectId: "p1",
          providerId: "codex",
          model: "selected-model",
          reasoningLevel: "medium",
          permissionMode: "full",
          environment: {
            type: "provider",
            environmentProviderId: "project-checkout",
            machine: { type: "existing", hostId: "h1" },
          },
          input: [],
          executionInputSources: {},
        },
      });
      const spawned = JSON.stringify(
        h.harness.inspection.sdk.callsTo("threads.spawn"),
      );
      expect(spawned).toContain("Запусти скилл tasks");
      expect(spawned).toContain("agent-only");
      // It is a message part, not a standing instruction.
      const resolved = await h.harness.behavior.resolveAgentConfiguration(
        makePluginAgentConfigurationContext({
          host: { id: "h1", name: "Mac" },
          environment: { path: "/work" },
        }),
      );
      expect(resolved.instructions ?? "").not.toContain("Запусти скилл");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("leaves hand-written AGENTS.md files out of the apply run", async () => {
    const h = await setup();
    try {
      await setAgents(h, { agents_template: "Шаблон v2" });
      // No plugin markers: the file was written by hand, so it is left alone.
      h.harness.inspection.sdk.stub("files.read", async () => ({
        content: "# Свои правила\n",
        sha256: "old",
      }));
      await createSection(h, "Zeta");
      const before = agentsWrites(h).length;
      const result = (await h.harness.behavior.callRpc(
        "agents_apply",
        null,
      )) as { updated: number; failed: number };
      expect(result).toMatchObject({ updated: 0, failed: 0 });
      expect(agentsWrites(h)).toHaveLength(before);
      // The details pane reports that state as the "own file" mode.
      const read = (await h.harness.behavior.callRpc("rules_read", {
        projectId: "p1",
        folderId: null,
      })) as { mode: string };
      expect(read.mode).toBe("manual");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("rules_read returns file text when files.read yields a string", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("files.read", async (args) => {
        if (String(args.path).endsWith("CLAUDE.md"))
          return "# Claude from string\n";
        return "# Agents from string\n";
      });
      const read = (await h.harness.behavior.callRpc("rules_read", {
        projectId: "p1",
        folderId: null,
      })) as { content: string; claude: string | null };
      expect(read.content).toBe("# Agents from string\n");
      expect(read.claude).toBe("# Claude from string\n");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("writes nothing when a folder is kept on its own file", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("files.read", async () => ({
        content: "# Свои правила\n",
        sha256: "old",
      }));
      const before = h.writes.length;
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "manual",
        sectionTemplate: "",
        projectTemplate: "",
        custom: "Только мои правила",
      });
      expect(h.writes).toHaveLength(before);
      const read = (await h.harness.behavior.callRpc("rules_read", {
        projectId: "p1",
        folderId: null,
      })) as { mode: string };
      expect(read.mode).toBe("manual");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("seeds subsections from a custom section template at any depth", async () => {
    const h = await setup();
    try {
      await setAgents(h, {
        agents_auto_create: true,
        agents_template: "Общий шаблон",
      });
      const l1 = (await createSection(h, "L1")) as { id: string };
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: l1.id,
        mode: "custom",
        sectionTemplate: "Правила ветки L1",
      });
      const l2 = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: l1.id,
        name: "L2",
        relativePath: "l2",
      })) as { id: string };
      const l2Write = h.writes.find(
        (w) => String(w.path) === "/work/l1/l2/AGENTS.md",
      );
      expect(String((l2Write as { content: string }).content)).toContain(
        "Правила ветки L1",
      );
      const l3 = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: l2.id,
        name: "L3",
        relativePath: "l3",
      })) as { id: string };
      const l3Write = h.writes.find(
        (w) => String(w.path) === "/work/l1/l2/l3/AGENTS.md",
      );
      expect(String((l3Write as { content: string }).content)).toContain(
        "<!-- bb-project-folders:agents:start -->",
      );
      expect(String((l3Write as { content: string }).content)).toContain(
        "Правила ветки L1",
      );
      const read = (await h.harness.behavior.callRpc("rules_read", {
        projectId: "p1",
        folderId: l3.id,
      })) as { mode: string; path: string };
      expect(read.path).toBe("/work/l1/l2/l3/AGENTS.md");
      await h.harness.behavior.callRpc("rules_save", {
        projectId: "p1",
        folderId: l3.id,
        content: "level-3-rules",
        sha: null,
      });
      expect(
        h.writes.some(
          (w) =>
            String(w.path) === "/work/l1/l2/l3/AGENTS.md" &&
            String((w as { content?: string }).content) === "level-3-rules",
        ),
      ).toBe(true);
      void l3;
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("applies the template to a level-3 section without AGENTS.md and skips a hand-written one", async () => {
    const h = await setup();
    try {
      await setAgents(h, { agents_template: "Шаблон разделов" });
      const l1 = (await createSection(h, "L1")) as { id: string };
      const l2 = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: l1.id,
        name: "L2",
        relativePath: "l2",
      })) as { id: string };
      await setAgents(h, { agents_auto_create: false });
      const missing = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: l2.id,
        name: "Missing",
        relativePath: "missing",
      })) as { id: string };
      const manual = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: l2.id,
        name: "Manual",
        relativePath: "manual",
      })) as { id: string };
      expect(
        h.writes.some((w) =>
          String(w.path).endsWith("/l1/l2/missing/AGENTS.md"),
        ),
      ).toBe(false);
      h.harness.inspection.sdk.stub("files.read", async (args) => {
        const p = String(args.path);
        if (p.endsWith("/l1/l2/manual/AGENTS.md"))
          return { content: "# Свои правила\n", sha256: "old" };
        throw new Error("ENOENT: no such file or directory");
      });
      const before = agentsWrites(h).length;
      const result = (await h.harness.behavior.callRpc(
        "agents_apply",
        null,
      )) as { updated: number; unchanged: number; failed: number };
      expect(result.failed).toBe(0);
      const after = agentsWrites(h).slice(before);
      expect(
        after.some((w) => String(w.path) === "/work/l1/l2/missing/AGENTS.md"),
      ).toBe(true);
      expect(
        after.some((w) => String(w.path) === "/work/l1/l2/manual/AGENTS.md"),
      ).toBe(false);
      expect(
        String(
          (
            after.find(
              (w) => String(w.path) === "/work/l1/l2/missing/AGENTS.md",
            ) as { content: string }
          ).content,
        ),
      ).toContain("<!-- bb-project-folders:agents:start -->");
      void missing;
      void manual;
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("allows rules_read and rules_save on a level-3 section and still refuses a group", async () => {
    const h = await setup();
    const call = h.harness.behavior.callRpc;
    try {
      const l1 = (await createSection(h, "L1")) as { id: string };
      const l2 = (await call("create", {
        projectId: "p1",
        folderId: l1.id,
        name: "L2",
        relativePath: "l2",
      })) as { id: string };
      const l3 = (await call("create", {
        projectId: "p1",
        folderId: l2.id,
        name: "L3",
        relativePath: "l3",
      })) as { id: string };
      const read = (await call("rules_read", {
        projectId: "p1",
        folderId: l3.id,
      })) as { path: string };
      expect(read.path).toBe("/work/l1/l2/l3/AGENTS.md");
      await call("rules_save", {
        projectId: "p1",
        folderId: l3.id,
        content: "ok",
        sha: null,
      });
      const group = (await call("group_create", {
        projectId: "p1",
        folderId: l2.id,
        name: "Apps",
      })) as { id: string };
      await expect(
        call("rules_read", { projectId: "p1", folderId: group.id }),
      ).rejects.toThrow(/group/i);
      await expect(
        call("rules_save", {
          projectId: "p1",
          folderId: group.id,
          content: "x",
          sha: null,
        }),
      ).rejects.toThrow(/group/i);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("does not seed a group under a level-2 section, but seeds a section inside that group", async () => {
    const h = await setup();
    const call = h.harness.behavior.callRpc;
    try {
      await setAgents(h, {
        agents_auto_create: true,
        agents_template: "Шаблон разделов",
      });
      const l1 = (await createSection(h, "L1")) as { id: string };
      const l2 = (await call("create", {
        projectId: "p1",
        folderId: l1.id,
        name: "L2",
        relativePath: "l2",
      })) as { id: string };
      const beforeGroup = h.writes.length;
      const group = (await call("group_create", {
        projectId: "p1",
        folderId: l2.id,
        name: "Apps",
      })) as { id: string; path: string };
      expect(h.writes).toHaveLength(beforeGroup);
      expect(h.writes.some((w) => String(w.path).includes("@group"))).toBe(
        false,
      );
      const nested = (await call("create", {
        projectId: "p1",
        folderId: group.id,
        hostId: "h1",
        name: "Nested",
        relativePath: "nested",
      })) as { id: string; parentId: string | null; path: string };
      expect(nested.parentId).toBe(group.id);
      expect(nested.path).toBe("/work/l1/l2/nested");
      const nestedWrite = h.writes.find(
        (w) => String(w.path) === "/work/l1/l2/nested/AGENTS.md",
      );
      expect(nestedWrite).toBeTruthy();
      expect(String((nestedWrite as { content: string }).content)).toContain(
        "<!-- bb-project-folders:agents:start -->",
      );
      expect(String((nestedWrite as { content: string }).content)).toContain(
        "Шаблон разделов",
      );
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("keeps export errors clean: transient states are not recorded, dead chats are dropped", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("threads.get", async () => {
        throw Object.assign(new Error("HTTP 404: Thread not found"), {
          name: "BbHttpError",
        });
      });
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "gone" }),
      ).rejects.toThrow(/404/);
      h.harness.inspection.sdk.stub("threads.get", async () => {
        throw new Error("The chat does not have an environment yet.");
      });
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "draft" }),
      ).rejects.toThrow(/environment/);
      h.harness.inspection.sdk.stub("threads.get", async () => {
        throw new Error("boom");
      });
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "broken" }),
      ).rejects.toThrow(/boom/);
      const result = (await h.harness.behavior.callRpc("list", null)) as {
        errors: string[];
      };
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain("broken");
      expect(result.errors[0]).toContain("boom");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("keeps separate templates for projects and sections", async () => {
    const h = await setup();
    try {
      await h.harness.behavior.callRpc("agents_config_save", {
        autoCreate: true,
        template: "Правила разделов",
        projectTemplate: "Правила проекта",
        custom: "",
        customTarget: "file" as const,
        startup: "",
      });
      h.harness.inspection.sdk.stub("projects.create", async () => ({
        id: "p2",
      }));
      h.harness.inspection.sdk.stub("hosts.list", async () => [
        { id: "h1", name: "Mini", status: "connected" },
      ]);
      await h.harness.behavior.callRpc("project_create", {
        hostId: "h1",
        name: "Fresh",
        path: "/work/fresh",
      });
      const rootWrite = h.writes.find(
        (w) => String(w.path) === "/work/fresh/AGENTS.md",
      );
      expect(String((rootWrite as { content: string }).content)).toContain(
        "Правила проекта",
      );
      const config = (await h.harness.behavior.callRpc(
        "agents_config",
        null,
      )) as { template: string; projectTemplate: string };
      expect(config).toMatchObject({
        template: "Правила разделов",
        projectTemplate: "Правила проекта",
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("writes saved custom rules into AGENTS.md and CLAUDE.md bottoms, and inherits shared ones", async () => {
    const h = await setup();
    try {
      await setAgents(h, {
        agents_auto_create: true,
        agents_custom: "Глобальное индивидуальное правило",
      });
      await createSection(h, "Eta");
      const seeded = String(
        (
          agentsWrites(h).find((w) => String(w.path).includes("eta")) as {
            content: string;
          }
        ).content,
      );
      expect(seeded).toContain("Глобальное индивидуальное правило");
      await setAgents(h, { agents_custom: "" });
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "inherit",
        sectionTemplate: "",
        projectTemplate: "",
        custom: "Правило корня проекта",
      });
      const claude = h.writes.filter((w) =>
        String(w.path).endsWith("/work/CLAUDE.md"),
      );
      // The project has no CLAUDE.md: the custom rule goes to AGENTS.md only, none is created.
      expect(claude).toHaveLength(0);
      const rootAgents = h.writes.filter(
        (w) => String(w.path) === "/work/AGENTS.md",
      );
      expect(rootAgents).toHaveLength(1);
      expect(String((rootAgents[0] as { content: string }).content)).toContain(
        "Правило корня проекта",
      );
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("stamps a custom project template into AGENTS.md on every copy and writes no CLAUDE.md bridge", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      h.writes.length = 0;
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "custom",
        sectionTemplate: "",
        projectTemplate: "# Шаблон SelfyStudio",
        custom: "",
      });
      const agents = agentsWrites(h);
      expect(agents.map((w) => w.hostId).sort()).toEqual(["h1", "h2"]);
      for (const w of agents)
        expect(String((w as { content: string }).content)).toContain(
          "# Шаблон SelfyStudio",
        );
      // No CLAUDE.md bridge: an `@AGENTS.md` import above a section's folder is not expanded there.
      expect(h.writes.filter((w) => String(w.path).endsWith("CLAUDE.md"))).toHaveLength(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("creates no CLAUDE.md for a new section and leaves an existing one alone (Claude Code reads AGENTS.md itself)", async () => {
    const h = await setup();
    try {
      let claude: string | null = null;
      h.harness.inspection.sdk.stub("files.read", async (args) => {
        if (String(args.path).endsWith("CLAUDE.md")) {
          if (claude === null)
            throw new Error("ENOENT: no such file or directory");
          return { content: claude, sha256: "old" };
        }
        return "# Мои правила\n";
      });
      await createSection(h, "Theta");
      expect(h.writes.filter((w) => String(w.path).endsWith("/CLAUDE.md"))).toHaveLength(0);
      claude = "@AGENTS.md\n";
      await createSection(h, "Iota");
      expect(
        h.writes.filter(
          (w) =>
            String(w.path).endsWith("/CLAUDE.md") &&
            String(w.path).includes("iota"),
        ),
      ).toHaveLength(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("reorders sibling sections and projects manually", async () => {
    const h = await setup();
    try {
      const a = (await createSection(h, "Alpha")) as { id: string };
      const b = (await createSection(h, "Beta")) as { id: string };
      await h.harness.behavior.callRpc("reorder", {
        kind: "sections",
        projectId: "p1",
        parentId: null,
        ids: [b.id, a.id],
      });
      let list = (await h.harness.behavior.callRpc("list", null)) as {
        folders: { id: string }[];
      };
      expect(list.folders.map((f) => f.id)).toEqual([b.id, a.id]);
      const c = (await createSection(h, "Gamma")) as { id: string };
      list = (await h.harness.behavior.callRpc("list", null)) as {
        folders: { id: string }[];
      };
      expect(list.folders.map((f) => f.id)).toEqual([b.id, a.id, c.id]);
      await expect(
        h.harness.behavior.callRpc("reorder", {
          kind: "sections",
          projectId: "p1",
          parentId: null,
          ids: [b.id],
        }),
      ).rejects.toThrow(/must be set/);
      await expect(
        h.harness.behavior.callRpc("reorder", {
          kind: "projects",
          ids: ["unknown"],
        }),
      ).rejects.toThrow(/must be set/);
      await h.harness.behavior.callRpc("reorder", {
        kind: "projects",
        ids: ["p1"],
      });
      const tree = (await h.harness.behavior.callRpc("list", null)) as {
        roots: { projectId: string }[];
      };
      expect(tree.roots.map((r) => r.projectId)).toEqual(["p1"]);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("lets a project override both templates for its own subtree", async () => {
    const h = await setup();
    try {
      await setAgents(h, {
        agents_auto_create: true,
        agents_template: "Общий шаблон разделов",
        agents_project_template: "Общий шаблон проектов",
      });
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "custom",
        sectionTemplate: "Шаблон разделов проекта",
        projectTemplate: "Шаблон этого проекта",
      });
      await createSection(h, "Under");
      const sectionWrite = h.writes.find(
        (w) => String(w.path) === "/work/under/AGENTS.md",
      );
      expect(String((sectionWrite as { content: string }).content)).toContain(
        "Шаблон разделов проекта",
      );
      const read = (await h.harness.behavior.callRpc("rules_read", {
        projectId: "p1",
        folderId: null,
      })) as { mode: string; template: string; projectTemplate: string };
      expect(read).toMatchObject({
        mode: "custom",
        template: "Шаблон разделов проекта",
        projectTemplate: "Шаблон этого проекта",
      });
      const applied = (await h.harness.behavior.callRpc(
        "agents_apply",
        null,
      )) as { updated: number };
      expect(applied.updated).toBeGreaterThanOrEqual(2);
      const rootApply = h.writes
        .filter((w) => String(w.path).endsWith("AGENTS.md"))
        .map((w) => String((w as { content: string }).content))
        .find((c) => c.includes("Шаблон этого проекта"));
      expect(rootApply).toBeTruthy();
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "inherit",
        sectionTemplate: "",
        projectTemplate: "",
      });
      const reset = (await h.harness.behavior.callRpc("rules_read", {
        projectId: "p1",
        folderId: null,
      })) as { mode: string };
      expect(reset.mode).toBe("inherit");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("inherits individual custom rules into the managed block", async () => {
    const h = await setup();
    try {
      await setAgents(h, {
        agents_auto_create: true,
        agents_template: "Общий шаблон",
      });
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "inherit",
        sectionTemplate: "",
        custom: "Делегируй реализацию через Агентство.",
      });
      await createSection(h, "Zeta");
      const write = h.writes.find(
        (w) => String(w.path) === "/work/zeta/AGENTS.md",
      ) as { content?: string } | undefined;
      expect(write?.content).toContain("Общий шаблон");
      expect(write?.content).toContain(
        "<!-- bb-project-folders:custom:start -->",
      );
      expect(write?.content).toContain("Делегируй реализацию через Агентство.");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});
describe("project folder boundaries", () => {
  it("creates a native BB project with an explicit machine and folder", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("hosts.list", async () => [
        { id: "h2", name: "MacBook", status: "connected" },
      ]);
      h.harness.inspection.sdk.stub("projects.create", async () => ({
        id: "p2",
      }));
      await h.harness.behavior.callRpc("project_create", {
        hostId: "h2",
        name: "New project",
        path: "/macbook/new-project",
      });
      expect(
        h.writes.some(
          (w) => w.hostId === "h2" && w.path === "/macbook/new-project",
        ),
      ).toBe(true);
      expect(
        JSON.stringify(h.harness.inspection.sdk.callsTo("projects.create")),
      ).toContain("local_path");
      await expect(
        h.harness.behavior.callRpc("project_create", {
          hostId: "offline",
          name: "No",
          path: "/tmp/no",
        }),
      ).rejects.toThrow(/offline/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

async function twoDeviceSetup() {
  const h = await setup();
  const sources: {
    id?: string;
    type: "local_path";
    hostId: string;
    path: string;
    isDefault: boolean;
  }[] = [{ type: "local_path", hostId: "h1", path: "/work", isDefault: true }];
  h.harness.inspection.sdk.stub("projects.list", async () => [
    { ...root, sources },
  ]);
  h.harness.inspection.sdk.stub("hosts.list", async () => [
    { id: "h1", name: "Mac Mini", status: "connected" },
    { id: "h2", name: "OVH", status: "connected" },
  ]);
  h.harness.inspection.sdk.stub("projects.sources.add", async (args) => {
    const added = {
      id: `s${sources.length + 1}`,
      type: "local_path" as const,
      hostId: (args as { hostId: string }).hostId,
      path: (args as { path: string }).path,
      isDefault: false,
    };
    sources.push(added);
    return added;
  });
  h.harness.inspection.sdk.stub("projects.sources.delete", async (args) => {
    const i = sources.findIndex(
      (s) => s.id === (args as { sourceId: string }).sourceId,
    );
    if (i >= 0) sources.splice(i, 1);
    return { ok: true };
  });
  h.harness.inspection.sdk.stub("projects.sources.update", async (args) => {
    const s = sources.find(
      (s) => s.id === (args as { sourceId: string }).sourceId,
    );
    if (s && (args as { path?: string }).path)
      s.path = (args as { path: string }).path;
    return s;
  });
  return { h, sources };
}

describe("multi-device working copies", () => {
  it("sets a second-device path on an existing section", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "SEO",
        relativePath: "seo",
      })) as { id: string; hostId: string; path: string };
      expect(section).toMatchObject({ hostId: "h1", path: "/work/seo" });
      const set = (await h.harness.behavior.callRpc("section_path_set", {
        folderId: section.id,
        hostId: "h2",
        path: "/srv/selfy/seo",
      })) as { path: string };
      expect(set.path).toBe("/srv/selfy/seo");
      const list = (await h.harness.behavior.callRpc("list", null)) as {
        folders: {
          id: string;
          hostId: string;
          path: string;
          paths?: { hostId: string; path: string }[];
        }[];
      };
      const seo = list.folders.find((f) => f.id === section.id)!;
      expect(seo.hostId).toBe("h1");
      expect(seo.path).toBe("/work/seo");
      expect(seo.paths).toEqual(
        expect.arrayContaining([
          { hostId: "h1", path: "/work/seo" },
          { hostId: "h2", path: "/srv/selfy/seo" },
        ]),
      );
      // Other plugins (Lane Pilot's nightly docs, settings scopes) read every device copy too.
      const shared = (await h.harness.behavior.callRpc("sections_list", { projectId: "p1" })) as {
        sections: { id: string; paths?: { hostId: string; path: string }[] }[];
      };
      expect(shared.sections.find((f) => f.id === section.id)?.paths).toEqual(
        expect.arrayContaining([
          { hostId: "h1", path: "/work/seo" },
          { hostId: "h2", path: "/srv/selfy/seo" },
        ]),
      );
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("makes a device copy the section home and keeps the old home as a copy", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "SEO",
        relativePath: "seo",
      })) as { id: string };
      await expect(
        h.harness.behavior.callRpc("section_home_set", {
          folderId: section.id,
          hostId: "h2",
        }),
      ).rejects.toThrow(/no folder on this device/);
      await h.harness.behavior.callRpc("section_path_set", {
        folderId: section.id,
        hostId: "h2",
        path: "/srv/selfy/seo",
      });
      const home = await h.harness.behavior.callRpc("section_home_set", {
        folderId: section.id,
        hostId: "h2",
      });
      expect(home).toEqual({ ok: true, hostId: "h2", path: "/srv/selfy/seo" });
      const list = (await h.harness.behavior.callRpc("list", null)) as {
        folders: {
          id: string;
          hostId: string;
          path: string;
          paths?: { hostId: string; path: string }[];
        }[];
      };
      const seo = list.folders.find((f) => f.id === section.id)!;
      expect(seo).toMatchObject({ hostId: "h2", path: "/srv/selfy/seo" });
      expect(seo.paths).toEqual(
        expect.arrayContaining([
          { hostId: "h1", path: "/work/seo" },
          { hostId: "h2", path: "/srv/selfy/seo" },
        ]),
      );
      // The old home is now an ordinary copy: it can be removed, the new home cannot.
      await expect(
        h.harness.behavior.callRpc("section_path_remove", {
          folderId: section.id,
          hostId: "h2",
        }),
      ).rejects.toThrow();
      await h.harness.behavior.callRpc("section_path_remove", {
        folderId: section.id,
        hostId: "h1",
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("adds a working copy on another device: source, folder and AGENTS.md", async () => {
    const { h, sources } = await twoDeviceSetup();
    try {
      let list = (await h.harness.behavior.callRpc("list", null)) as {
        roots: { hostId: string; path: string }[];
        machines: { id: string; name: string }[];
      };
      expect(list.roots).toHaveLength(1);
      expect(list.machines.map((m) => m.name)).toEqual(["Mac Mini", "OVH"]);
      await setAgents(h, { agents_auto_create: true });
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      expect(
        h.writes.some(
          (w) => w.hostId === "h2" && String(w.path).startsWith("/srv/selfy"),
        ),
      ).toBe(true);
      expect(sources).toHaveLength(2);
      list = (await h.harness.behavior.callRpc("list", null)) as never;
      expect(list.roots.map((r) => r.hostId).sort()).toEqual(["h1", "h2"]);
      const agents = agentsWrites(h).filter(
        (w) => w.hostId === "h2" && String(w.path).startsWith("/srv/selfy"),
      );
      expect(agents).toHaveLength(1);
      await expect(
        h.harness.behavior.callRpc("copy_add", {
          projectId: "p1",
          hostId: "h2",
          path: "/srv/other",
        }),
      ).rejects.toThrow(/already has a folder/);
      await expect(
        h.harness.behavior.callRpc("copy_add", {
          projectId: "p1",
          hostId: "h1",
          path: "relative/path",
        }),
      ).rejects.toThrow(/full folder path/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("creates a section and spawns a chat against the second device root", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h2",
        name: "Server",
        relativePath: "server",
      })) as { id: string };
      expect(
        h.writes.some(
          (w) => w.hostId === "h2" && w.path === "/srv/selfy/server",
        ),
      ).toBe(true);
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "t2", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "t2",
          projectId: "p1",
          environmentId: null,
        }),
      );
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: null,
        hostId: "h2",
        request: {
          projectId: "p1",
          providerId: "codex",
          model: "selected-model",
          reasoningLevel: "medium",
          permissionMode: "full",
          environment: {
            type: "provider",
            environmentProviderId: "project-checkout",
            machine: { type: "existing", hostId: "h2" },
          },
          input: [],
          executionInputSources: {},
        },
      });
      const calls = h.harness.inspection.sdk.callsTo("threads.spawn");
      expect(JSON.stringify(calls)).toContain("/srv/selfy");
      void section;
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("spawns a root chat on the device the composer picked", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "t3", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({ id: "t3", projectId: "p1", environmentId: null }),
      );
      // The page was opened on the first copy, the composer points at h2.
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: null,
        hostId: "h1",
        request: {
          projectId: "p1",
          providerId: "codex",
          model: "selected-model",
          reasoningLevel: "medium",
          permissionMode: "full",
          environment: {
            type: "provider",
            environmentProviderId: "project-checkout",
            machine: { type: "existing", hostId: "h2" },
          },
          input: [],
          executionInputSources: {},
        },
      });
      const calls = h.harness.inspection.sdk.callsTo("threads.spawn");
      expect(JSON.stringify(calls)).toContain("/srv/selfy");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("still refuses a section chat on another device", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h1",
        name: "Local",
        relativePath: "local",
      })) as { id: string };
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: section.id,
          hostId: "h1",
          request: {
            projectId: "p1",
            providerId: "codex",
            model: "selected-model",
            reasoningLevel: "medium",
            permissionMode: "full",
            environment: {
              type: "provider",
              environmentProviderId: "project-checkout",
              machine: { type: "existing", hostId: "h2" },
            },
            input: [],
            executionInputSources: {},
          },
        }),
      ).rejects.toThrow(/no folder on the selected device/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("spawns a section chat through the native section environment provider and rejects a mismatched section", async () => {
    const { h } = await twoDeviceSetup();
    try {
      h.harness.inspection.sdk.stub("threads.spawn", async () =>
        makeThreadResponse({ id: "t-sec", projectId: "p1" }),
      );
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "t-sec",
          projectId: "p1",
          environmentId: null,
        }),
      );
      const sec1 = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h1",
        name: "Alpha",
        relativePath: "alpha",
      })) as { id: string };
      const sec2 = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h1",
        name: "Beta",
        relativePath: "beta",
      })) as { id: string };
      const grp = (await h.harness.behavior.callRpc("group_create", {
        projectId: "p1",
        folderId: sec1.id,
        hostId: "h1",
        name: "PR",
      })) as { id: string };
      await h.harness.behavior.callRpc("spawn", {
        projectId: "p1",
        folderId: grp.id,
        hostId: "h1",
        request: {
          projectId: "p1",
          providerId: "codex",
          model: "selected-model",
          reasoningLevel: "medium",
          permissionMode: "full",
          environment: {
            type: "provider",
            environmentProviderId: "section",
            machine: { type: "existing", hostId: "h1" },
            inputs: { folderId: sec1.id },
          },
          input: [],
          executionInputSources: {},
        },
      });
      const calls = h.harness.inspection.sdk.callsTo("threads.spawn");
      expect(calls[calls.length - 1]?.[0]).toMatchObject({
        projectId: "p1",
        environment: {
          type: "provider",
          environmentProviderId: "section",
          machine: { type: "existing", hostId: "h1" },
          inputs: { folderId: sec1.id },
        },
      });
      await expect(
        h.harness.behavior.callRpc("spawn", {
          projectId: "p1",
          folderId: sec1.id,
          hostId: "h1",
          request: {
            projectId: "p1",
            providerId: "codex",
            model: "selected-model",
            reasoningLevel: "medium",
            permissionMode: "full",
            environment: {
              type: "provider",
              environmentProviderId: "section",
              machine: { type: "existing", hostId: "h1" },
              inputs: { folderId: sec2.id },
            },
            input: [],
            executionInputSources: {},
          },
        }),
      ).rejects.toThrow(/srv_workspace_mismatch/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("refuses to remove the last copy or a copy with sections or chats", async () => {
    const { h, sources } = await twoDeviceSetup();
    try {
      sources.push({
        id: "s2",
        type: "local_path",
        hostId: "h2",
        path: "/srv/selfy",
        isDefault: false,
      });
      await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h2",
        name: "Server",
        relativePath: "server",
      });
      await expect(
        h.harness.behavior.callRpc("copy_remove", {
          projectId: "p1",
          hostId: "h2",
        }),
      ).rejects.toThrow(/sections in the tree/);
      h.harness.inspection.sdk.stub("environments.list", async () => [
        { id: "e1", projectId: "p1", hostId: "h1", path: "/work" },
      ]);
      await expect(
        h.harness.behavior.callRpc("copy_remove", {
          projectId: "p1",
          hostId: "h1",
        }),
      ).rejects.toThrow(/chats/);
      h.harness.inspection.sdk.stub("environments.list", async () => []);
      await expect(
        h.harness.behavior.callRpc("copy_remove", {
          projectId: "p1",
          hostId: "h1",
        }),
      ).resolves.toMatchObject({ ok: true });
      expect(sources).toHaveLength(1);
      await expect(
        h.harness.behavior.callRpc("copy_remove", {
          projectId: "p1",
          hostId: "h2",
        }),
      ).rejects.toThrow(/last folder/);
      await expect(
        h.harness.behavior.callRpc("copy_remove", {
          projectId: "p1",
          hostId: "unknown",
        }),
      ).rejects.toThrow(/has no folder on this device/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("project rules across device copies", () => {
  it("writes project custom rules to the AGENTS.md of every device copy", async () => {
    const { h } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/selfy",
      });
      h.writes.length = 0;
      await h.harness.behavior.callRpc("rules_settings_save", {
        projectId: "p1",
        folderId: null,
        mode: "inherit",
        sectionTemplate: "",
        custom: "Индивидуальные правила проекта",
      });
      const agents = agentsWrites(h);
      expect(agents.map((w) => w.hostId).sort()).toEqual(["h1", "h2"]);
      expect((agents.map((w) => String(w.path)) as string[]).sort()).toEqual([
        "/srv/selfy/AGENTS.md",
        "/work/AGENTS.md",
      ]);
      expect(
        agents.every((w) =>
          String((w as { content: string }).content).includes(
            "Индивидуальные правила проекта",
          ),
        ),
      ).toBe(true);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("repointing a copy to a new path", () => {
  it("updates the source and remaps its sections", async () => {
    const { h, sources } = await twoDeviceSetup();
    try {
      await h.harness.behavior.callRpc("copy_add", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/old",
      });
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        hostId: "h2",
        name: "Server",
        relativePath: "server",
      })) as { id: string };
      await h.harness.behavior.callRpc("copy_edit", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/new",
      });
      const list = (await h.harness.behavior.callRpc("list", null)) as {
        roots: { hostId: string; path: string }[];
        folders: { id: string; path: string }[];
      };
      expect(list.roots.find((r) => r.hostId === "h2")?.path).toBe("/srv/new");
      expect(list.folders.find((f) => f.id === section.id)?.path).toBe(
        "/srv/new/server",
      );
      expect(sources.find((s) => s.hostId === "h2")?.path).toBe("/srv/new");
      // Existing BB environments keep their pre-edit workspace path and still bind to the section.
      h.harness.inspection.sdk.stub("environments.list", async () => [
        {
          id: "e_old_section",
          projectId: "p1",
          hostId: "h2",
          path: "/srv/old/server",
          status: "ready",
        },
        {
          id: "e_old_root",
          projectId: "p1",
          hostId: "h2",
          path: "/srv/old",
          status: "ready",
        },
      ]);
      const rebound = (await h.harness.behavior.callRpc("list", null)) as {
        bindings: Record<string, string>;
      };
      expect(rebound.bindings.e_old_section).toBe(section.id);
      expect(rebound.bindings.e_old_root).toBeUndefined();
      // Chat on the pre-edit section environment exports under the repointed section path.
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "t_old_sec",
          projectId: "p1",
          environmentId: "e_old_section",
        }),
      );
      h.harness.inspection.sdk.stub("environments.get", async () => ({
        projectId: "p1",
        hostId: "h2",
        path: "/srv/old/server",
      }));
      h.harness.inspection.sdk.stub("threads.timeline", async () => ({
        rows: [],
        timelinePage: { hasOlderRows: false, olderCursor: null },
      }));
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "t_old_sec" }),
      ).resolves.toMatchObject({ path: "/srv/new/server/.bb/chats/t_old_sec" });
      // Repointing back to /srv/old and forward again never creates a relocation cycle.
      await h.harness.behavior.callRpc("copy_edit", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/old",
      });
      await h.harness.behavior.callRpc("copy_edit", {
        projectId: "p1",
        hostId: "h2",
        path: "/srv/new",
      });
      const afterRoundTrip = (await h.harness.behavior.callRpc("list", null)) as {
        bindings: Record<string, string>;
      };
      expect(afterRoundTrip.bindings.e_old_section).toBe(section.id);
      // Chat on the moved root still resolves to the new path.
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({ id: "t9", projectId: "p1", environmentId: "e9" }),
      );
      h.harness.inspection.sdk.stub("environments.get", async () => ({
        projectId: "p1",
        hostId: "h2",
        path: "/srv/new",
      }));
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "t9" }),
      ).resolves.toMatchObject({ path: "/srv/new/.bb/chats/t9" });
      await expect(
        h.harness.behavior.callRpc("copy_edit", {
          projectId: "p1",
          hostId: "h2",
          path: "relative",
        }),
      ).rejects.toThrow(/full folder path/);
      // A folder used by ANOTHER project on the same device is rejected;
      // the same path on a different device would be fine.
      h.harness.inspection.sdk.stub("projects.list", async () => [
        { ...root, sources },
        {
          id: "p2",
          name: "Other",
          sources: [
            {
              id: "s9",
              type: "local_path",
              hostId: "h2",
              path: "/srv/other",
              isDefault: true,
            },
          ],
        },
      ]);
      await expect(
        h.harness.behavior.callRpc("copy_edit", {
          projectId: "p1",
          hostId: "h2",
          path: "/srv/other",
        }),
      ).rejects.toThrow(/already connected/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("sections on another device inside a group", () => {
  type F = {
    id: string;
    parentId: string | null;
    path: string;
    hostId: string;
  };
  async function clientTree() {
    const { h } = await twoDeviceSetup();
    const call = h.harness.behavior.callRpc;
    await call("copy_add", {
      projectId: "p1",
      hostId: "h2",
      path: "/home/u/clients",
    });
    const client = (await call("create", {
      projectId: "p1",
      folderId: null,
      hostId: "h1",
      name: "client.com",
      relativePath: "client.com",
    })) as F;
    const dev = (await call("group_create", {
      projectId: "p1",
      folderId: client.id,
      name: "Development",
    })) as F;
    return { h, call, client, dev };
  }

  it("offers every device with a project folder and creates the section there", async () => {
    const { h, call, dev } = await clientTree();
    try {
      const { locations } = (await call("locations", {
        projectId: "p1",
        folderId: dev.id,
      })) as {
        locations: {
          hostId: string;
          path: string | null;
          available: boolean;
        }[];
      };
      expect(locations).toEqual([
        expect.objectContaining({
          hostId: "h1",
          path: "/work/client.com",
          available: true,
        }),
        expect.objectContaining({
          hostId: "h2",
          path: "/home/u/clients",
          available: true,
        }),
      ]);
      const site = (await call("create", {
        projectId: "p1",
        folderId: dev.id,
        hostId: "h2",
        name: "Sites",
        relativePath: "client.com",
      })) as F;
      expect(site).toMatchObject({
        hostId: "h2",
        parentId: dev.id,
        path: "/home/u/clients/client.com",
      });
      // An absolute path inside the device folder is the same as a relative one.
      const docs = (await call("create", {
        projectId: "p1",
        folderId: dev.id,
        hostId: "h2",
        name: "Docs",
        relativePath: "/home/u/clients/docs",
      })) as F;
      expect(docs.path).toBe("/home/u/clients/docs");
      // A section itself can also hold a section on another device.
      const client = (await call("list", null)) as { folders: F[] };
      const mac = client.folders.find((f) => f.path === "/work/client.com")!;
      const { locations: direct } = (await call("locations", {
        projectId: "p1",
        folderId: mac.id,
      })) as { locations: { hostId: string; path: string | null }[] };
      expect(direct.map((l) => l.path)).toEqual([
        "/work/client.com",
        "/home/u/clients",
      ]);
      const server = (await call("create", {
        projectId: "p1",
        folderId: mac.id,
        hostId: "h2",
        name: "Server",
        relativePath: "/home/u/sites/client_com",
      })) as F;
      expect(server).toMatchObject({
        hostId: "h2",
        parentId: mac.id,
        path: "/home/u/sites/client_com",
      });
      // Chats still start only on the section's own device.
      await expect(
        call("rename", {
          projectId: "p1",
          folderId: server.id,
          hostId: "h1",
          name: "x",
        }),
      ).rejects.toThrow(/same device as its parent/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("points a section at any folder on the device and keeps its files on archive", async () => {
    const { h, call, client, dev } = await clientTree();
    try {
      const site = (await call("create", {
        projectId: "p1",
        folderId: dev.id,
        hostId: "h2",
        name: "Sites",
        relativePath: "/home/u/sites/client_com/",
      })) as F;
      expect(site).toMatchObject({
        hostId: "h2",
        path: "/home/u/sites/client_com",
      });
      expect(
        h.writes.some(
          (w) =>
            w.hostId === "h2" &&
            w.path === "/home/u/sites/client_com" &&
            !("rootPath" in w),
        ),
      ).toBe(true);
      for (const [relativePath, error] of [
        ["/", /disk root/],
        ["/home/u", /overlaps the folder of the project/],
        ["/home/u/sites/.git", /reserved/],
      ] as const)
        await expect(
          call("create", {
            projectId: "p1",
            folderId: dev.id,
            hostId: "h2",
            name: "Bad",
            relativePath,
          }),
        ).rejects.toThrow(error);

      // The Mac section cannot be archived while the server section hangs below it.
      h.harness.inspection.sdk.stub("threads.list", async () => []);
      h.harness.inspection.sdk.stub("hosts.pathsExist", async () => ({
        existence: {},
      }));
      h.harness.inspection.sdk.stub("environments.list", async () => []);
      const moves: unknown[] = [];
      h.harness.inspection.sdk.stub("files.move", async (args) => {
        moves.push(args);
        return {} as never;
      });
      h.harness.inspection.sdk.stub("hosts.pathsExist", async (args) => ({
        existence: Object.fromEntries(
          (args as { paths: string[] }).paths.map((p) => [
            p,
            !p.includes(".bb/archive"),
          ]),
        ),
      }));
      await expect(call("archive", { folderId: client.id })).rejects.toThrow(
        /another device or outside its folder/,
      );

      // The server section can move to any group of the project.
      const other = (await call("group_create", {
        projectId: "p1",
        folderId: null,
        name: "Servers",
      })) as F;
      await call("section_reparent", { folderId: site.id, parentId: other.id });
      let list = (await call("list", null)) as { folders: F[] };
      expect(list.folders.find((f) => f.id === site.id)?.parentId).toBe(
        other.id,
      );

      const archived = (await call("archive", { folderId: site.id })) as {
        id: string;
        external?: boolean;
        archivePath: string;
      };
      expect(archived.external).toBe(true);
      expect(archived.archivePath).toBe("/home/u/sites/client_com");
      expect(moves).toHaveLength(0);
      list = (await call("list", null)) as { folders: F[] };
      expect(list.folders.some((f) => f.id === site.id)).toBe(false);

      h.harness.inspection.sdk.stub("hosts.pathsExist", async (args) => ({
        existence: Object.fromEntries(
          (args as { paths: string[] }).paths.map((p) => [p, true]),
        ),
      }));
      await call("restore", { id: archived.id });
      expect(moves).toHaveLength(0);
      list = (await call("list", null)) as { folders: F[] };
      expect(list.folders.find((f) => f.id === site.id)?.path).toBe(
        "/home/u/sites/client_com",
      );
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("sidebar-only chat placement", () => {
  const personal = { id: "personal", name: "Personal", sources: [] };
  const project = { kind: "project", id: personal.id };
  async function sidebarHost() {
    const h = await setup();
    const sdk = h.harness.inspection.sdk;
    sdk.stub("projects.list", async () => [root, personal]);
    sdk.stub("threads.get", async ({ threadId }) => {
      if (threadId === "missing") throw new Error("Missing thread");
      return makeThreadResponse({
        id: threadId,
        projectId: threadId === "unbound" ? null : "p1",
        environmentId: threadId === "unbound" ? null : "e1",
        status: threadId === "busy" ? "active" : "idle",
      });
    });
    const call = (method: string, input: unknown) =>
      h.harness.behavior.callRpc(method, input);
    const place = (threadIds: string[], target: unknown) =>
      call("sidebar_place", { threadIds, target });
    const places = async () =>
      ((await call("list", null)) as { sidebarPlaces: unknown }).sidebarPlaces;
    return { h, sdk, call, place, places };
  }

  it("files active and unbound chats into another project and category without changing BB or disk", async () => {
    const { h, sdk, call, place, places } = await sidebarHost();
    try {
      const { id } = (await call("project_group_create", { name: "Work" })) as { id: string };
      const group = { kind: "group", id };
      const before = h.harness.experimental_rpcInvalidations.length;
      await place(["busy", "unbound", "busy"], project);
      expect(sdk.callsTo("threads.get")).toHaveLength(2);
      expect(h.harness.experimental_rpcInvalidations.slice(before)).toContainEqual(["tree"]);
      expect(await places()).toEqual({ busy: project, unbound: project });
      await place(["busy"], group);
      await place(["unbound"], null);
      expect(await call("list", null)).toMatchObject({
        places: {},
        sidebarPlaces: { busy: group },
      });
      expect(h.writes).toEqual([]);
      for (const method of ["threads.update", "threads.send", "files.move", "threads.timeline", "plugins.callRpc"]) {
        expect(sdk.callsTo(method)).toHaveLength(0);
      }
      Object.assign(h, await h.harness.lifecycle.reload(plugin));
      expect(await places()).toEqual({ busy: group });
      await call("project_group_delete", { groupId: id });
      expect(await places()).toEqual({});
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("rejects a stale destination or a missing chat without changing any row", async () => {
    const { h, place, places } = await sidebarHost();
    try {
      await place(["t1"], project);
      await expect(place(["t1", "missing"], null)).rejects.toThrow("Missing thread");
      for (const kind of ["project", "folder", "group"]) {
        await expect(place(["t1", "t2"], { kind, id: "missing" })).rejects.toThrow();
      }
      expect(await places()).toEqual({ t1: project });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("cleans up deleted targets and deleted chats, including when an id later returns", async () => {
    const { h, sdk, call, place, places } = await sidebarHost();
    try {
      const group = await call("group_create", { projectId: "p1", folderId: null, name: "Clients" }) as { id: string };
      await place(["t1"], { kind: "folder", id: group.id });
      await place(["t2", "t3"], project);
      await h.harness.behavior.emitThreadEvent("thread.deleted", {
        thread: makeThreadResponse({ id: "t2", projectId: "p1" }),
      });
      expect(await places()).toEqual({ t1: { kind: "folder", id: group.id }, t3: project });
      await call("group_delete", { folderId: group.id });
      expect(await places()).toEqual({ t3: project });
      sdk.stub("projects.list", async () => [root]);
      expect(await places()).toEqual({});
      sdk.stub("projects.list", async () => [root, personal]);
      expect(await places()).toEqual({});
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("does not prune a new drop using an older in-flight project list", async () => {
    const { h, sdk, place, places } = await sidebarHost();
    try {
      let release!: () => void;
      const oldProjects = new Promise<(typeof root)[]>((resolve) => {
        release = () => resolve([root]);
      });
      let fetched = false;
      sdk.stub("projects.list", async () => {
        if (fetched) return [root, personal];
        fetched = true;
        return oldProjects;
      });
      const pending = places();
      await vi.waitFor(() => expect(fetched).toBe(true));
      await place(["t1"], project);
      release();
      await pending;
      expect(await places()).toEqual({ t1: project });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("keeps an existing filing intact through visual moves and honors explicit place, unplace and move commands", async () => {
    const { h, sdk, call, place, places } = await sidebarHost();
    try {
      sdk.stub("environments.get", async () => ({
        id: "e1", projectId: "p1", hostId: "h1", path: "/work",
      }));
      sdk.stub("threads.timeline", async () => ({
        rows: [], timelinePage: { hasOlderRows: false, olderCursor: null },
      }));
      const folder = await call("create", {
        projectId: "p1", folderId: null, name: "Docs", relativePath: "docs",
      }) as { id: string };
      const input = { threadId: "t1", projectId: "p1", folderId: folder.id };
      await call("thread_place", input);
      await place(["t1", "t2"], project);
      expect(await call("list", null)).toMatchObject({ places: { t1: folder.id } });
      await call("thread_place_clear", { threadId: "t1" });
      expect(await places()).toEqual({ t2: project });
      await call("thread_place", { ...input, threadId: "t2" });
      expect(await places()).toEqual({});
      await place(["t1"], { kind: "folder", id: folder.id });
      const result = await h.harness.behavior.runCli(["move-chat", "t1", "p1", "-", "h1"]);
      expect(result.exitCode, result.stderr).toBe(0);
      expect(await places()).toEqual({});
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("filing a chat into a section", () => {
  it("remembers only a place that differs from the folder the chat works in", async () => {
    const h = await setup();
    const call = h.harness.behavior.callRpc;
    try {
      const site = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Site",
        relativePath: "site",
      })) as { id: string };
      const docs = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "docs",
      })) as { id: string };
      const group = (await call("group_create", {
        projectId: "p1",
        folderId: null,
        name: "Apps",
      })) as { id: string };
      h.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({ id: "t1", projectId: "p1", environmentId: "e1" }),
      );
      h.harness.inspection.sdk.stub("environments.get", async () => ({
        projectId: "p1",
        hostId: "h1",
        path: "/work/site",
      }));
      h.harness.inspection.sdk.stub("environments.list", async () => [
        { id: "e1", projectId: "p1", hostId: "h1", path: "/work/site" },
      ]);
      const places = async () =>
        ((await call("list", null)) as { places: Record<string, string> })
          .places;
      await call("thread_place", {
        threadId: "t1",
        projectId: "p1",
        folderId: docs.id,
      });
      expect(await places()).toEqual({ t1: docs.id });
      // A chat filed where it already works needs nothing remembered.
      await call("thread_place", {
        threadId: "t1",
        projectId: "p1",
        folderId: site.id,
      });
      expect(await places()).toEqual({});
      // A group takes a chat's place in the tree like a section does.
      await call("thread_place", {
        threadId: "t1",
        projectId: "p1",
        folderId: group.id,
      });
      expect(await places()).toEqual({ t1: group.id });
      await expect(
        call("thread_place", {
          threadId: "t1",
          projectId: "p2",
          folderId: docs.id,
        }),
      ).rejects.toThrow(/project/i);
      // The project root is a place of its own: the chat works one level down.
      await call("thread_place", {
        threadId: "t1",
        projectId: "p1",
        folderId: null,
      });
      expect(await places()).toEqual({ t1: "" });
      await call("thread_place_clear", { threadId: "t1" });
      expect(await places()).toEqual({});
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("rules from the CLI", () => {
  it("switches a section to its own template the way its card does", async () => {
    const h = await setup();
    try {
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Bot",
        relativePath: "Bot",
      })) as { id: string };
      const run = (argv: string[]) => h.harness.behavior.runCli(argv);
      const set = await run([
        "rules",
        "set",
        "p1",
        section.id,
        "--mode",
        "custom",
        "--template",
        "# Bot rules\nRestart the service after every change.",
        "--startup",
        "Tell me the bot status first.",
        "--target",
        "session",
        "--json",
      ]);
      expect(set.exitCode).toBe(0);
      const saved = JSON.parse(set.stdout ?? "{}");
      expect(saved.mode).toBe("custom");
      expect(saved.template).toContain("Restart the service");
      expect(saved.startup).toBe("Tell me the bot status first.");
      expect(saved.customTarget).toBe("file");
      // The card reads the same record.
      const shown = JSON.parse(
        (await run(["rules", "show", "p1", section.id, "--json"])).stdout ??
          "{}",
      );
      expect(shown.mode).toBe("custom");
      expect(shown.template).toContain("Restart the service");
      // The template reached the section's AGENTS.md, between the markers.
      const written = h.writes.filter(
        (w) => w.path === "/work/Bot/AGENTS.md",
      ) as { content: string }[];
      expect(written.at(-1)?.content).toContain("Restart the service");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("keeps what it was not asked to change and refuses an unknown mode", async () => {
    const h = await setup();
    try {
      const run = (argv: string[]) => h.harness.behavior.runCli(argv);
      await run([
        "rules",
        "set",
        "p1",
        "-",
        "--mode",
        "custom",
        "--template",
        "# Project rules",
        "--json",
      ]);
      const after = JSON.parse(
        (
          await run([
            "rules",
            "set",
            "p1",
            "-",
            "--startup",
            "Read the registry first.",
            "--json",
          ])
        ).stdout ?? "{}",
      );
      expect(after.mode).toBe("custom");
      expect(after.projectTemplate).toContain("# Project rules");
      expect(after.startup).toBe("Read the registry first.");
      const bad = await run(["rules", "set", "p1", "-", "--mode", "loud"]);
      expect(bad.exitCode).toBe(1);
      expect(bad.stderr).toContain("default, custom or own-file");
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("applies managed rule templates via rules apply", async () => {
    const h = await setup();
    try {
      await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "Docs",
      });
      const res = await h.harness.behavior.runCli(["rules", "apply", "--json"]);
      expect(res.exitCode).toBe(0);
      const out = JSON.parse(res.stdout ?? "{}");
      expect(out.updated).toBeGreaterThanOrEqual(1);
      expect(out.failed).toBe(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("tree CLI commands", () => {
  it("filters list by --project and manages groups, rename, and reparent", async () => {
    const h = await setup();
    try {
      h.harness.inspection.sdk.stub("projects.list", async () => [
        root,
        {
          id: "p2",
          name: "Other",
          kind: "standard",
          sources: [{ type: "local_path", hostId: "h1", path: "/other" }],
        },
      ]);
      const run = (argv: string[]) => h.harness.behavior.runCli(argv);
      const sec1 = JSON.parse(
        (await run(["create", "p1", "-", "App", "app", "--json"])).stdout ??
          "{}",
      );
      await run(["create", "p2", "-", "Site", "site", "--json"]);

      const filtered = JSON.parse(
        (await run(["list", "--project", "p1", "--json"])).stdout ?? "{}",
      );
      expect(filtered.roots.map((r: { projectId: string }) => r.projectId)).toEqual(["p1"]);
      expect(filtered.folders.map((f: { id: string }) => f.id)).toEqual([sec1.id]);

      const missingProject = await run(["list", "--project", "--json"]);
      expect(missingProject.exitCode).toBe(1);

      const grp = JSON.parse(
        (await run(["group-create", "p1", "-", "Core", "--json"])).stdout ??
          "{}",
      );
      expect(grp.kind).toBe("group");
      expect(grp.name).toBe("Core");

      const reparented = await run(["reparent", sec1.id, grp.id, "--json"]);
      expect(reparented.exitCode).toBe(0);

      const renamed = await run(["rename", sec1.id, "Backend", "--json"]);
      expect(renamed.exitCode).toBe(0);

      const after = JSON.parse(
        (await run(["list", "--project", "p1", "--json"])).stdout ?? "{}",
      );
      const updatedSec = after.folders.find(
        (f: { id: string }) => f.id === sec1.id,
      );
      expect(updatedSec.name).toBe("Backend");
      expect(updatedSec.parentId).toBe(grp.id);

      // Move back to project root so the group becomes empty and can be deleted.
      expect((await run(["reparent", sec1.id, "-", "--json"])).exitCode).toBe(0);
      expect((await run(["group-delete", grp.id, "--json"])).exitCode).toBe(0);

      const badRename = await run(["rename", "missing-id", "Nope", "--json"]);
      expect(badRename.exitCode).toBe(1);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

it("lets several sections share one folder and add a path on another device", async () => {
  const h = await setup();
  try {
    const call = h.harness.behavior.callRpc;
    const seo = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "SEO",
      relativePath: "/srv/sites/muse",
    })) as { id: string; path: string };
    const ads = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Ads",
      relativePath: "/srv/sites/muse",
    })) as { id: string; path: string };
    const smm = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "SMM",
      relativePath: "/srv/sites/muse",
    })) as { id: string; path: string };
    expect(seo.path).toBe("/srv/sites/muse");
    expect(ads.path).toBe("/srv/sites/muse");
    expect(smm.path).toBe("/srv/sites/muse");
    const listed = (await call("list", null)) as {
      folders: { id: string; name: string; path: string; paths?: { hostId: string; path: string }[] }[];
    };
    expect(
      listed.folders.filter((f) => f.path === "/srv/sites/muse").map((f) => f.name).sort(),
    ).toEqual(["Ads", "SEO", "SMM"]);
    const root = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Root work",
      relativePath: "/work",
    })) as { path: string };
    expect(root.path).toBe("/work");
    h.harness.inspection.sdk.stub("environments.list", async () => [
      { id: "e-root", projectId: "p1", hostId: "h1", path: "/work" },
      { id: "e-muse", projectId: "p1", hostId: "h1", path: "/srv/sites/muse" },
    ]);
    const tree = (await call("list", null)) as {
      bindings: Record<string, string>;
    };
    expect(tree.bindings["e-root"]).toBeUndefined();
    expect(tree.bindings["e-muse"]).toBeUndefined();
  } finally {
    await h.harness.lifecycle.dispose();
  }
});

it("keeps chats on the parent when a child shares its folder", async () => {
  const h = await setup();
  const call = h.harness.behavior.callRpc;
  try {
    const site = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Site",
      relativePath: "site",
    })) as { id: string; path: string };
    const drafts = (await call("create", {
      projectId: "p1",
      folderId: site.id,
      name: "Drafts",
      relativePath: "/work/site",
    })) as { id: string; path: string };
    expect(drafts.path).toBe(site.path);
    const docs = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Docs",
      relativePath: "docs",
    })) as { id: string };
    h.harness.inspection.sdk.stub("environments.list", async () => [
      { id: "e-site", projectId: "p1", hostId: "h1", path: "/work/site" },
      { id: "e-docs", projectId: "p1", hostId: "h1", path: "/work/docs" },
      { id: "e-root", projectId: "p1", hostId: "h1", path: "/work" },
    ]);
    h.harness.inspection.sdk.stub("threads.get", async () =>
      makeThreadResponse({ id: "t1", projectId: "p1", environmentId: "e-site" }),
    );
    h.harness.inspection.sdk.stub("environments.get", async () => ({
      projectId: "p1",
      hostId: "h1",
      path: "/work/site",
    }));
    const listed = (await call("list", null)) as {
      bindings: Record<string, string>;
      places: Record<string, string>;
    };
    expect(listed.bindings["e-site"]).toBe(site.id);
    expect(listed.bindings["e-docs"]).toBe(docs.id);
    expect(listed.bindings["e-root"]).toBeUndefined();
    const parentLabel = (await call("thread_section", { threadId: "t1" })) as {
      section: { compactLabel: string } | null;
    };
    expect(parentLabel.section?.compactLabel).toBe("Site");
    await call("thread_place", {
      threadId: "t1",
      projectId: "p1",
      folderId: site.id,
    });
    expect(
      ((await call("list", null)) as { places: Record<string, string> }).places,
    ).toEqual({});
    await call("thread_place", {
      threadId: "t1",
      projectId: "p1",
      folderId: drafts.id,
    });
    expect(
      ((await call("list", null)) as { places: Record<string, string> }).places,
    ).toEqual({ t1: drafts.id });
    const childLabel = (await call("thread_section", { threadId: "t1" })) as {
      section: { compactLabel: string } | null;
    };
    expect(childLabel.section?.compactLabel).toBe("Drafts");
  } finally {
    await h.harness.lifecycle.dispose();
  }
});

describe("githubUrl on list", () => {
  type Listed = {
    folders: { path: string; kind?: string; githubUrl: string | null }[];
    roots: { path: string; githubUrl: string | null }[];
  };
  async function waitFor(cond: () => boolean) {
    const start = Date.now();
    while (!cond()) {
      if (Date.now() - start > 1500) throw new Error("timed out");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  it("fills githubUrl from one host batch and keeps the cache for the TTL", async () => {
    const calls: { method: string; paths: string[] }[] = [];
    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      experimental_hostEntry: true,
      experimental_callHostRpc: async (call) => {
        if (call.method !== "repo_remotes")
          throw new Error(`unexpected ${call.method}`);
        const paths = (call.input as { paths: string[] }).paths;
        calls.push({ method: call.method, paths });
        return {
          remotes: paths.map((folderPath) => ({
            path: folderPath,
            url:
              folderPath === "/work"
                ? "https://github.com/acme/demo"
                : folderPath === "/work/Site"
                  ? "https://github.com/acme/site"
                  : null,
          })),
        };
      },
      sdk: {
        projects: { list: async () => [root] as never },
        hosts: {
          list: async () =>
            [{ id: "h1", name: "Mac", status: "connected" }] as never,
        },
        files: {
          mkdir: async () => ({}) as never,
          read: async () => {
            throw new Error("ENOENT: no such file or directory");
          },
          write: async () => ({
            outcome: "written",
            sha256: "sha",
            sizeBytes: 1,
          }),
        },
        environments: { list: async () => [] },
      },
    });
    await plugin(h.bb);
    const call = h.harness.behavior.callRpc;
    try {
      await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Site",
        relativePath: "Site",
      });
      const group = (await call("group_create", {
        projectId: "p1",
        folderId: null,
        name: "Apps",
      })) as { path: string };
      const first = (await call("list", null)) as Listed;
      expect(first.roots[0]?.githubUrl).toBeNull();
      expect(
        first.folders.find((f) => f.path === group.path)?.githubUrl,
      ).toBeNull();
      await waitFor(() => calls.length === 1);
      expect(calls[0]?.paths.includes("/work")).toBe(true);
      expect(calls[0]?.paths.includes("/work/Site")).toBe(true);
      expect(calls[0]?.paths.some((p) => p.startsWith("@group/"))).toBe(false);
      const second = (await call("list", null)) as Listed;
      expect(second.roots[0]?.githubUrl).toBe("https://github.com/acme/demo");
      expect(
        second.folders.find((f) => f.path === "/work/Site")?.githubUrl,
      ).toBe("https://github.com/acme/site");
      expect(
        second.folders.find((f) => f.path === group.path)?.githubUrl,
      ).toBeNull();
      await call("list", null);
      expect(calls).toHaveLength(1);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
  it("does not query a disconnected host and still returns list", async () => {
    let calls = 0;
    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      experimental_hostEntry: true,
      experimental_callHostRpc: async () => {
        calls += 1;
        throw new Error("host should stay idle");
      },
      sdk: {
        projects: { list: async () => [root] as never },
        hosts: {
          list: async () =>
            [{ id: "h1", name: "Mac", status: "offline" }] as never,
        },
        files: {
          mkdir: async () => ({}) as never,
          read: async () => {
            throw new Error("ENOENT");
          },
          write: async () => ({
            outcome: "written",
            sha256: "sha",
            sizeBytes: 1,
          }),
        },
        environments: { list: async () => [] },
      },
    });
    await plugin(h.bb);
    try {
      const list = (await h.harness.behavior.callRpc("list", null)) as Listed;
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(list.roots[0]?.githubUrl).toBeNull();
      expect(calls).toBe(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("background history export", () => {
  async function history() {
    const h = await setup();
    const files = new Map<string, string>();
    const thread = makeThreadResponse({
      id: "t1",
      projectId: "p1",
      environmentId: "e1",
    });
    h.harness.inspection.sdk.stub("threads.get", async () => thread);
    h.harness.inspection.sdk.stub("environments.get", async () => ({
      projectId: "p1",
      hostId: "h1",
      path: "/work",
    }));
    h.harness.inspection.sdk.stub("files.read", async ({ path }) => {
      if (!files.has(path)) throw new Error("ENOENT");
      return { content: files.get(path)! };
    });
    h.harness.inspection.sdk.stub("files.write", async (args) => {
      files.set(args.path, args.content);
      h.writes.push(args);
      return { outcome: "written", sha256: "sha", sizeBytes: 1 };
    });
    h.harness.inspection.sdk.stub("files.remove", async () => ({}));
    let revision = 10;
    const timeline = vi.fn(async (args: { beforeAnchorId?: string }) => ({
      maxSeq: revision,
      rows: [{ id: args.beforeAnchorId ? "old" : "new" }],
      timelinePage: {
        hasOlderRows: !args.beforeAnchorId,
        olderCursor: args.beforeAnchorId
          ? null
          : { anchorId: "old", anchorSeq: 2 },
      },
    }));
    h.harness.inspection.sdk.stub("threads.timeline", timeline);
    return { ...h, files, thread, timeline, revise: () => revision++ };
  }

  it("acknowledges lifecycle events immediately and skips an unchanged snapshot", async () => {
    const h = await history();
    vi.useFakeTimers();
    try {
      await h.harness.behavior.emitThreadEvent("thread.idle", {
        thread: h.thread,
      });
      await h.harness.behavior.emitThreadEvent("thread.idle", {
        thread: h.thread,
      });
      expect(h.timeline).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2100);
      expect(h.timeline).toHaveBeenCalledTimes(2);
      const count = h.writes.length;
      await h.harness.behavior.emitThreadEvent("thread.idle", {
        thread: h.thread,
      });
      await vi.advanceTimersByTimeAsync(31000);
      expect(h.timeline).toHaveBeenCalledTimes(3);
      expect(h.writes).toHaveLength(count);
      h.revise();
      await h.harness.behavior.emitThreadEvent("thread.idle", {
        thread: h.thread,
      });
      await vi.advanceTimersByTimeAsync(31000);
      expect(h.timeline).toHaveBeenCalledTimes(5);
      expect(h.writes.length).toBeGreaterThan(count);
    } finally {
      await h.harness.lifecycle.dispose();
      vi.useRealTimers();
    }
  });

  it("keeps manual sync a full repair even when history did not change", async () => {
    const h = await history();
    try {
      await h.harness.behavior.callRpc("sync", { threadId: "t1" });
      const count = h.writes.length;
      await h.harness.behavior.callRpc("sync", { threadId: "t1" });
      expect(h.timeline).toHaveBeenCalledTimes(4);
      expect(h.writes.length).toBeGreaterThan(count);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("preserves the previous index if writing a new page fails", async () => {
    const h = await history();
    try {
      await h.harness.behavior.callRpc("sync", { threadId: "t1" });
      const indexPath = "/work/.bb/chats/t1/history/index.json";
      const previous = h.files.get(indexPath);
      h.harness.inspection.sdk.stub("files.write", async (args) => {
        if (args.path.includes("page-00001")) throw new Error("offline");
        h.files.set(args.path, args.content);
        return { outcome: "written", sha256: "sha", sizeBytes: 1 };
      });
      await expect(
        h.harness.behavior.callRpc("sync", { threadId: "t1" }),
      ).rejects.toThrow("offline");
      expect(h.files.get(indexPath)).toBe(previous);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("resumes pending automatic exports after plugin reload", async () => {
    const h = await history();
    vi.useFakeTimers();
    let current = h;
    try {
      await h.harness.behavior.emitThreadEvent("thread.idle", {
        thread: h.thread,
      });
      const reloaded = await h.harness.lifecycle.reload(plugin);
      Object.assign(current, reloaded);
      current.harness.inspection.sdk.stub("threads.get", async () => h.thread);
      current.harness.inspection.sdk.stub("environments.get", async () => ({
        projectId: "p1",
        hostId: "h1",
        path: "/work",
      }));
      current.harness.inspection.sdk.stub("threads.timeline", h.timeline);
      await vi.advanceTimersByTimeAsync(2100);
      expect(h.timeline).toHaveBeenCalled();
    } finally {
      await current.harness.lifecycle.dispose();
      vi.useRealTimers();
    }
  });
});

describe("sections for other plugins", () => {
  it("lists a project's sections with their folders through a discoverable contract", async () => {
    const h = await setup();
    try {
      const f = (await h.harness.behavior.callRpc("create", { projectId: "p1", folderId: null, name: "Nested", relativePath: "nested" })) as { id: string };
      const listed = (await h.harness.behavior.callRpc("sections_list", { projectId: "p1" })) as { sections: Array<{ id: string; path: string; parentId: string | null; kind: string }> };
      expect(listed.sections).toEqual(expect.arrayContaining([expect.objectContaining({ id: f.id, path: "/work/nested", parentId: null, kind: "folder" })]));
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});

describe("thread flags", () => {
  type FlagsHost = Awaited<ReturnType<typeof setup>>;

  async function withFlagsHost(
    run: (h: FlagsHost) => Promise<void>,
  ): Promise<void> {
    const h = await setup();
    try {
      await run(h);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  }

  async function getFlags(h: FlagsHost): Promise<Record<string, number>> {
    return (await h.harness.behavior.callRpc(
      "thread_flags_get",
      null,
    )) as Record<string, number>;
  }

  async function setFlags(
    h: FlagsHost,
    threadIds: readonly string[],
    flagged: boolean,
  ): Promise<void> {
    await h.harness.behavior.callRpc("thread_flag_set", {
      threadIds,
      flagged,
    });
  }

  it("flags chats idempotently and ignores duplicate ids in one call", () =>
    withFlagsHost(async (h) => {
      await expect(getFlags(h)).resolves.toEqual({});
      const before = Date.now();
      await setFlags(h, ["t1", "t2", "t1"], true);
      const after = Date.now();
      const flags = await getFlags(h);
      expect(Object.keys(flags).sort()).toEqual(["t1", "t2"]);
      expect(flags.t1).toBeGreaterThanOrEqual(before);
      expect(flags.t1).toBeLessThanOrEqual(after);
      expect(flags.t2).toBe(flags.t1);

      // Flagging an already flagged chat preserves its original timestamp.
      await setFlags(h, ["t1"], true);
      await expect(getFlags(h)).resolves.toEqual(flags);
    }));

  it("unflags only the requested chats", () =>
    withFlagsHost(async (h) => {
      await setFlags(h, ["t1", "t2"], true);
      const { t2 } = await getFlags(h);
      await setFlags(h, ["t1"], false);
      await expect(getFlags(h)).resolves.toEqual({ t2 });
      await setFlags(h, ["t2"], false);
      await expect(getFlags(h)).resolves.toEqual({});
    }));

  it("persists flags across a plugin reload", () =>
    withFlagsHost(async (h) => {
      await setFlags(h, ["t1"], true);
      const flags = await getFlags(h);
      Object.assign(h, await h.harness.lifecycle.reload(plugin));
      await expect(getFlags(h)).resolves.toEqual(flags);
    }));

  it("removes only the deleted chat's flag", () =>
    withFlagsHost(async (h) => {
      await setFlags(h, ["t1", "t2"], true);
      const { t2 } = await getFlags(h);
      const { errors } = await h.harness.behavior.emitThreadEvent(
        "thread.deleted",
        {
          thread: makeThreadResponse({
            id: "t1",
            projectId: "p1",
            environmentId: "e1",
          }),
        },
      );
      expect(errors).toEqual([]);
      await expect(getFlags(h)).resolves.toEqual({ t2 });
    }));
});

describe("windows device paths on a POSIX hub", () => {
  const winRoot = "C:\\Users\\me\\Documents\\bb_workspace";

  async function windowsDeviceSetup(extraProjects: unknown[] = []) {
    const h = await setup();
    const sources = [
      { type: "local_path", hostId: "h1", path: "/work", isDefault: true },
      { type: "local_path", hostId: "h2", path: winRoot, isDefault: false },
    ];
    h.harness.inspection.sdk.stub("projects.list", async () => [
      { ...root, sources },
      ...extraProjects,
    ]);
    h.harness.inspection.sdk.stub("hosts.list", async () => [
      { id: "h1", name: "Hub", status: "connected" },
      { id: "h2", name: "Laptop", status: "connected" },
    ]);
    return { h, sources };
  }

  it("accepts a full Windows path for a section pinned to the Windows device", async () => {
    const { h } = await windowsDeviceSetup();
    try {
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "docs",
      })) as { id: string };
      const set = (await h.harness.behavior.callRpc("section_path_set", {
        folderId: section.id,
        hostId: "h2",
        // Mixed separators must normalize to Windows form, not POSIX.
        path: "C:/Users/me/Documents/bb_workspace/Техническая документация",
      })) as { path: string };
      expect(set.path).toBe(`${winRoot}\\Техническая документация`);
      // The section's support folders are created on the device with Windows separators.
      expect(
        h.writes.some(
          (w) =>
            w.hostId === "h2" &&
            w.path === `${winRoot}\\Техническая документация\\.bb\\chats`,
        ),
      ).toBe(true);
      const list = (await h.harness.behavior.callRpc("list", null)) as {
        folders: {
          id: string;
          paths?: { hostId: string; path: string }[];
        }[];
      };
      expect(
        list.folders.find((f) => f.id === section.id)?.paths,
      ).toEqual(
        expect.arrayContaining([
          { hostId: "h1", path: "/work/docs" },
          { hostId: "h2", path: `${winRoot}\\Техническая документация` },
        ]),
      );
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("still demands a full path on the Windows device", async () => {
    const { h } = await windowsDeviceSetup();
    try {
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "docs",
      })) as { id: string };
      await expect(
        h.harness.behavior.callRpc("section_path_set", {
          folderId: section.id,
          hostId: "h2",
          path: "Documents\\bb_workspace\\Docs",
        }),
      ).rejects.toThrow(/full folder path/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("rejects Windows paths that overlap another project's device folder", async () => {
    const { h } = await windowsDeviceSetup([
      {
        id: "p2",
        name: "Other",
        sources: [
          {
            type: "local_path",
            hostId: "h2",
            path: `${winRoot}\\Other`,
            isDefault: true,
          },
        ],
      },
    ]);
    try {
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "docs",
      })) as { id: string };
      await expect(
        h.harness.behavior.callRpc("section_path_set", {
          folderId: section.id,
          hostId: "h2",
          path: `${winRoot}\\Other\\Sub`,
        }),
      ).rejects.toThrow(/already connected as the project/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("allows section_path_set inside a child project nested under an umbrella project, but rejects escaping into the umbrella", async () => {
    const umbrellaRoot = "C:\\Users\\me\\Documents";
    const { h } = await windowsDeviceSetup([
      {
        id: "umbrella",
        name: "Umbrella",
        sources: [
          {
            type: "local_path",
            hostId: "h2",
            path: umbrellaRoot,
            isDefault: true,
          },
        ],
      },
    ]);
    try {
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Growth",
        relativePath: "growth",
      })) as { id: string };
      // p1's h2 root is `winRoot` (C:\Users\me\Documents\bb_workspace), strictly inside umbrellaRoot
      const ok = (await h.harness.behavior.callRpc("section_path_set", {
        folderId: section.id,
        hostId: "h2",
        path: `${winRoot}\\growth\\seo`,
      })) as { ok: boolean; path: string };
      expect(ok.ok).toBe(true);
      expect(ok.path).toBe(`${winRoot}\\growth\\seo`);

      // Escaping p1's root into the outer umbrella must still be rejected
      await expect(
        h.harness.behavior.callRpc("section_path_set", {
          folderId: section.id,
          hostId: "h2",
          path: `${umbrellaRoot}\\Sibling`,
        }),
      ).rejects.toThrow(/already connected as the project/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("rejects a drive root and reserved .bb segments in Windows paths", async () => {
    const { h } = await windowsDeviceSetup();
    try {
      const section = (await h.harness.behavior.callRpc("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "docs",
      })) as { id: string };
      for (const p of ["C:\\", `${winRoot}\\.bb`, `${winRoot}\\x\\.git`])
        await expect(
          h.harness.behavior.callRpc("section_path_set", {
            folderId: section.id,
            hostId: "h2",
            path: p,
          }),
        ).rejects.toThrow(/not the disk root|reserved/);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("resolves a nested Windows workspace to its section policy and the project's bound skills", async () => {
    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      sdk: {
        projects: {
          list: async () =>
            [
              {
                id: "p1",
                name: "Proj",
                sources: [
                  {
                    type: "local_path",
                    hostId: "h2",
                    path: "C:\\work\\Proj",
                    isDefault: true,
                  },
                ],
              },
            ] as never,
        },
        hosts: {
          list: async () =>
            [{ id: "h2", name: "Laptop", status: "connected" }] as never,
        },
        files: {
          mkdir: async () => ({}) as never,
          read: async () => {
            throw new Error("ENOENT: no such file or directory");
          },
          write: async () =>
            ({ outcome: "written", sha256: "test", sizeBytes: 1 }) as never,
        },
        environments: { list: async () => [] },
        plugins: { list: async () => ({ plugins: [] }) as never },
      },
    });
    // The fake host has no session-policy hook: capture what the plugin registers.
    let resolvePolicy:
      | ((ctx: Record<string, unknown>) => Record<string, unknown> | null)
      | null = null;
    (h.bb.agents as unknown as Record<string, unknown>).experimental_vkSessionPolicy =
      (resolver: (ctx: Record<string, unknown>) => Record<string, unknown> | null) => {
        resolvePolicy = resolver;
      };
    await plugin(h.bb);
    try {
      const call = h.harness.behavior.callRpc;
      const section = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "Docs",
      })) as { id: string; hostId: string; path: string };
      expect(section).toMatchObject({ hostId: "h2", path: "C:\\work\\Proj\\Docs" });
      await call("session_policy_save", {
        scope: { kind: "folder", projectId: "p1", folderId: section.id },
        value: { skills: { mode: "deny", names: ["noisy", "my-skill"] } },
      });
      // The project binds a skill to its own folder and the sections inside it.
      await call("session_policy_save", {
        scope: { kind: "project", projectId: "p1" },
        value: { onlyHere: ["my-skill"] },
      });
      // The hook reads the project list ahead asynchronously; a read waits for it.
      await call("session_policy_read", {
        scope: { kind: "project", projectId: "p1" },
      });
      expect(resolvePolicy).toBeTypeOf("function");
      // A nested workspace under another spelling: the section's rule applies and
      // the skill bound at the project stays on.
      expect(
        resolvePolicy!({
          project: { id: "p1" },
          host: { id: "h2" },
          environment: { path: "c:/work/proj/docs/sub" },
        }),
      ).toEqual({ skills: { mode: "deny", names: ["noisy"] } });
      // The project's own folder is inside the binding too: nothing is restricted there.
      expect(
        resolvePolicy!({
          project: { id: "p1" },
          host: { id: "h2" },
          environment: { path: "C:\\work\\Proj\\Other" },
        }),
      ).toBeNull();
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("refuses permanent removal on a Windows device and leaves unbind available", async () => {
    const { h } = await windowsDeviceSetup();
    h.harness.inspection.sdk.stub("threads.list", async () => []);
    try {
      const call = h.harness.behavior.callRpc;
      const section = (await call("create", {
        projectId: "p1",
        folderId: null,
        name: "Docs",
        relativePath: "docs",
        hostId: "h2",
      })) as { id: string; path: string };
      expect(section.path).toBe(`${winRoot}\\docs`);
      await expect(
        call("section_remove", { folderId: section.id, mode: "purge" }),
      ).rejects.toThrow(/Windows section folders cannot be deleted completely/);
      expect(h.harness.inspection.sdk.callsTo("threads.stop")).toHaveLength(0);
      expect(h.harness.inspection.sdk.callsTo("threads.delete")).toHaveLength(0);
      expect(h.harness.inspection.sdk.callsTo("files.remove")).toHaveLength(0);
      await expect(
        call("section_remove", { folderId: section.id, mode: "unbind" }),
      ).resolves.toEqual({ ok: true, mode: "unbind" });
      expect(h.harness.inspection.sdk.callsTo("files.remove")).toHaveLength(0);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});
