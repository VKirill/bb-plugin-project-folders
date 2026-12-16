import { expect, it } from "vitest";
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
    sdk: {
      projects: {
        get: async () => project,
        update: async () => {},
        ...extra,
      },
      hosts: { list: async () => hosts },
    },
  }) as never;

const connectedHost = async (id: string) => ({ id });

it("degrades gracefully when the host lacks the newer project APIs", async () => {
  const handlers = projectSettingsHandlers(makeBb({}), connectedHost, () => {});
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
    connectedHost,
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