import { expect, it } from "vitest";
import { projectSettingsHandlers, redactGitRemote } from "./index";

const project = {
  id: "p1",
  name: "Main App",
  gitRemoteUrl: "https://user:secret@github.com/a/b.git",
  createdAt: 0,
  sources: [{ id: "s1", hostId: "h1", path: "/work/main", isDefault: true }],
};

const hosts = [{ id: "h1", name: "Mac", status: "connected" }];

/** A minimal plugin API stand-in; `extra` extends the projects surface. */
const makeBb = (extra: Record<string, unknown>) =>
  ({
    sdk: {
      projects: {
        get: async () => project,
        update: async () => {},
        ...extra,
      },
      hosts: { list: async () => hosts },
    },
  }) as never;

/** Records copy-workflow calls instead of running the real workflows. */
const makeCopy = (calls: string[]) => ({
  copy_add: async (input: { hostId: string; path: string }) => {
    calls.push(`add:${input.hostId}:${input.path}`);
    return { ok: true as const };
  },
  copy_edit: async (input: { hostId: string; path: string }) => {
    calls.push(`edit:${input.hostId}:${input.path}`);
    return { ok: true as const };
  },
  copy_remove: async (input: { hostId: string }) => {
    calls.push(`remove:${input.hostId}`);
    return { ok: true as const };
  },
});

it("degrades gracefully when the host lacks the newer project APIs", async () => {
  const handlers = projectSettingsHandlers(
    makeBb({}),

    () => {},
    () => makeCopy([]),
  );
  const result = await handlers.project_settings_get({ projectId: "p1" });
  expect(result.capabilities).toEqual({
    folders: false,
    defaults: false,
    environment: false,
  });
  // Reads still work: folders and machines stay visible, read-only.
  expect(result.sources).toHaveLength(1);
  expect(result.machines).toHaveLength(1);
  expect(result.defaults).toBeNull();
  expect(result.variables).toEqual([]);
  await expect(
    handlers.project_settings_variable_set({
      projectId: "p1",
      name: "A_B",
      value: "1",
      note: null,
    }),
  ).rejects.toThrow();
});

it("reports full capabilities when the host exposes the APIs", async () => {
  const handlers = projectSettingsHandlers(
    makeBb({
      sources: {
        add: async () => {},
        update: async () => {},
        delete: async () => {},
      },
      defaultExecutionOptions: async () => ({
        model: "m",
        permissionMode: "auto",
        providerId: "p",
        reasoningLevel: "medium",
        serviceTier: "standard",
      }),
      machineEnvironment: async () => ({
        builtInGit: null,
        variables: [{ name: "A_B", note: null }],
        inheritedVariables: [],
      }),
      setMachineEnvironmentVariable: async () => {},
      deleteMachineEnvironmentVariable: async () => {},
    }),

    () => {},
    () => makeCopy([]),
  );
  const result = await handlers.project_settings_get({ projectId: "p1" });
  expect(result.capabilities).toEqual({
    folders: true,
    defaults: true,
    environment: true,
  });
  expect(result.defaults?.model).toBe("m");
  expect(result.variables).toEqual([{ name: "A_B", note: null }]);
});

it("redacts embedded credentials from the git remote", async () => {
  const handlers = projectSettingsHandlers(
    makeBb({}),

    () => {},
    () => makeCopy([]),
  );
  const result = await handlers.project_settings_get({ projectId: "p1" });
  expect(result.project.gitRemoteUrl).toBe("https://github.com/a/b.git");
});

it("routes folder mutations through the copy workflows", async () => {
  const calls: string[] = [];
  const handlers = projectSettingsHandlers(
    makeBb({
      sources: {
        add: async () => {},
        update: async () => {},
        delete: async () => {},
      },
    }),

    () => {},
    () => makeCopy(calls),
  );
  await handlers.project_settings_source_add({
    projectId: "p1",
    hostId: "h1",
    path: "/work/new",
  });
  await handlers.project_settings_source_update({
    projectId: "p1",
    sourceId: "s1",
    path: "/work/moved",
  });
  // The default-only action stays out of copy_edit.
  await handlers.project_settings_source_update({
    projectId: "p1",
    sourceId: "s1",
    isDefault: true,
  });
  await handlers.project_settings_source_remove({
    projectId: "p1",
    sourceId: "s1",
  });
  expect(calls).toEqual([
    "add:h1:/work/new",
    "edit:h1:/work/moved",
    "remove:h1",
  ]);
});

it("redacts credentials without touching plain or scp-style remotes", () => {
  expect(redactGitRemote("https://x-access-token@github.com/a/b.git")).toBe(
    "https://github.com/a/b.git",
  );
  expect(redactGitRemote("https://github.com/a/b.git")).toBe(
    "https://github.com/a/b.git",
  );
  expect(redactGitRemote("git@github.com:a/b.git")).toBe(
    "git@github.com:a/b.git",
  );
  expect(redactGitRemote(null)).toBeNull();
});
