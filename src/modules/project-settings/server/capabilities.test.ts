import { expect, it, vi } from "vitest";
import { projectSettingsHandlers } from "./index";

const project = {
  id: "p1",
  name: "Main App",
  gitRemoteUrl: null,
  createdAt: 0,
  sources: [{ id: "s1", hostId: "h1", path: "/work/main", isDefault: true }],
};

const hosts = [{ id: "h1", name: "Mac", status: "connected" }];

/** A minimal plugin API stand-in; `extra` extends the projects surface. */
const makeBb = (extra: Record<string, unknown>) =>
  ({
    log: { debug: vi.fn() },
    sdk: {
      projects: {
        get: async () => project,
        update: async () => {},
        ...extra,
      },
      hosts: { list: async () => hosts },
    },
  }) as never;

it("degrades gracefully when the host lacks the newer project APIs", async () => {
  const handlers = projectSettingsHandlers(makeBb({}), () => {});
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
      operation: "add",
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

it.each([
  [
    "https://user:example-only@git.example.test/team/repo.git?key=example-only#example-only",
    "https://git.example.test/team/repo.git",
  ],
  ["git@git.example.test:team/repo.git", "git.example.test:team/repo.git"],
  [
    "ssh://git@git.example.test:2222/team/repo.git",
    "ssh://git.example.test:2222/team/repo.git",
  ],
  ["custom::https://user:example-only@git.example.test/repo", null],
])(
  "returns a display-only Git remote for %s",
  async (gitRemoteUrl, display) => {
    const handlers = projectSettingsHandlers(
      makeBb({ get: async () => ({ ...project, gitRemoteUrl }) }),
      () => {},
    );
    expect(
      (await handlers.project_settings_get({ projectId: "p1" })).project
        .gitRemoteUrl,
    ).toBe(display);
  },
);

it("rejects duplicate additions and allows an explicit replacement", async () => {
  const set = vi.fn(async () => {});
  const handlers = projectSettingsHandlers(
    makeBb({
      machineEnvironment: async () => ({
        variables: [{ name: "A_B", note: null }],
        inheritedVariables: [{ name: "INHERITED", note: null }],
      }),
      setMachineEnvironmentVariable: set,
      deleteMachineEnvironmentVariable: async () => {},
    }),
    () => {},
  );
  const add = {
    projectId: "p1",
    name: "A_B",
    value: "new",
    note: null,
    operation: "add" as const,
  };
  await expect(handlers.project_settings_variable_set(add)).rejects.toThrow();
  expect(set).not.toHaveBeenCalled();
  await expect(
    handlers.project_settings_variable_set({
      ...add,
      operation: "replace" as const,
    }),
  ).resolves.toEqual({ ok: true });
  await expect(
    handlers.project_settings_variable_set({
      ...add,
      name: "INHERITED",
    }),
  ).resolves.toEqual({ ok: true });
  expect(set).toHaveBeenCalledTimes(2);
});

it("does not overwrite a variable when two Adds arrive concurrently", async () => {
  const values = new Map<string, string>();
  const write = vi.fn(
    async ({ name, value }: { name: string; value: string }) => {
      values.set(name, value);
    },
  );
  const handlers = projectSettingsHandlers(
    makeBb({
      machineEnvironment: async () => ({
        variables: [...values.keys()].map((name) => ({ name, note: null })),
        inheritedVariables: [],
      }),
      setMachineEnvironmentVariable: write,
      deleteMachineEnvironmentVariable: async () => {},
    }),
    () => {},
  );
  const add = {
    projectId: "p1",
    name: "EXAMPLE",
    value: "first",
    note: null,
    operation: "add" as const,
  };
  const outcomes = await Promise.allSettled([
    handlers.project_settings_variable_set(add),
    handlers.project_settings_variable_set({ ...add, value: "second" }),
  ]);
  expect(outcomes.map((item) => item.status)).toEqual([
    "fulfilled",
    "rejected",
  ]);
  expect(write).toHaveBeenCalledTimes(1);
  expect(values.get("EXAMPLE")).toBe("first");
});

it("changes the default source without changing its path", async () => {
  const update = vi.fn(async () => {});
  const handlers = projectSettingsHandlers(
    makeBb({
      sources: { add: async () => {}, delete: async () => {}, update },
    }),
    () => {},
  );
  await handlers.project_settings_source_set_default({
    projectId: "p1",
    sourceId: "s1",
  });
  expect(update).toHaveBeenCalledExactlyOnceWith({
    projectId: "p1",
    sourceId: "s1",
    isDefault: true,
    type: "local_path",
  });
});
