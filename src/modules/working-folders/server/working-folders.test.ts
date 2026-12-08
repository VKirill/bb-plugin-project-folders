import { expect, it, vi } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import plugin from "../../../../server";
import { parseUserError } from "../../../../user-error";

const scope = { projectId: "p1", hostId: "h2" };
const project = {
  id: scope.projectId,
  name: "Test",
  sources: [
    {
      id: "s1",
      type: "local_path",
      hostId: "h1",
      path: "/first",
      isDefault: true,
    },
    {
      id: "s2",
      type: "local_path",
      hostId: "h2",
      path: "/second",
      isDefault: false,
    },
  ],
};

async function setup(withNative = true) {
  const native = {
    list: vi.fn(async () => [{ id: "extra", path: "/docs" }]),
    add: vi.fn(async ({ path }: { path: string }) => ({ id: "new", path })),
    remove: vi.fn(async () => ({ ok: true })),
  };
  const host = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: { list: async () => [project] as never },
      hosts: { list: async () => [{ id: "h2", status: "connected" }] as never },
    },
  });
  // The fake SDK's path proxy returns callable stubs even for absent members;
  // model the real runtime's plain project area for the capability probe.
  const sdk = host.bb.sdk;
  const sources = withNative ? { experimental_folders: native } : {};
  const projects = { list: sdk.projects.list, sources };
  Object.defineProperty(host.bb, "sdk", {
    value: new Proxy(sdk, {
      get(target, key, receiver) {
        return key === "projects"
          ? projects
          : Reflect.get(target, key, receiver);
      },
    }),
  });
  await plugin(host.bb);
  return { call: host.harness.behavior.callRpc, native };
}

async function errorId(result: Promise<unknown>) {
  try {
    await result;
  } catch (error) {
    if (error instanceof Error) return parseUserError(error.message)?.id;
    throw error;
  }
  throw new Error("Expected an RPC error");
}

it("keeps the plugin working without the native working folders API", async () => {
  const { call } = await setup(false);
  await expect(
    call("project_working_folders_capability", null),
  ).resolves.toEqual({ available: false });
  await expect(call("project_working_folders", scope)).resolves.toEqual({
    available: false,
    folders: [],
  });
  expect(
    await errorId(
      call("project_working_folder_add", { ...scope, path: "/docs" }),
    ),
  ).toBe("srv_working_folders_unavailable");
  expect(
    await errorId(
      call("project_working_folder_remove", { ...scope, folderId: "extra" }),
    ),
  ).toBe("srv_working_folders_unavailable");
});

it("uses the selected checkout for native reads and mutations", async () => {
  const { call, native } = await setup();
  const checkout = { projectId: "p1", sourceId: "s2" };
  await expect(
    call("project_working_folders_capability", null),
  ).resolves.toEqual({ available: true });
  await expect(call("project_working_folders", scope)).resolves.toEqual({
    available: true,
    folders: [
      { id: "main:s2", path: "/second", kind: "main" },
      { id: "extra", path: "/docs", kind: "external" },
    ],
  });
  await expect(
    call("project_working_folder_add", { ...scope, path: "/docs/../notes" }),
  ).resolves.toEqual({ id: "new", path: "/notes", kind: "external" });
  await expect(
    call("project_working_folder_remove", { ...scope, folderId: "extra" }),
  ).resolves.toEqual({ ok: true });
  expect(native.list).toHaveBeenCalledExactlyOnceWith(checkout);
  expect(native.add).toHaveBeenCalledExactlyOnceWith({
    ...checkout,
    path: "/notes",
  });
  expect(native.remove).toHaveBeenCalledExactlyOnceWith({
    ...checkout,
    folderId: "extra",
  });
  await expect(
    call("project_working_folders", { ...scope, hostId: "missing" }),
  ).resolves.toEqual({ available: false, folders: [] });
});

it("reports native path conflicts through catalogued errors", async () => {
  const { call, native } = await setup();
  native.add.mockRejectedValueOnce(
    new Error("Folder /second is the main folder"),
  );
  expect(
    await errorId(
      call("project_working_folder_add", { ...scope, path: "/second" }),
    ),
  ).toBe("srv_working_folder_root");
  native.add.mockRejectedValueOnce(
    new Error("Folder /second/docs is inside the main folder /second"),
  );
  expect(
    await errorId(
      call("project_working_folder_add", { ...scope, path: "/second/docs" }),
    ),
  ).toBe("srv_working_folder_inside");
  native.add.mockRejectedValueOnce(
    new Error("Folder / contains the main folder /second"),
  );
  expect(
    await errorId(call("project_working_folder_add", { ...scope, path: "/" })),
  ).toBe("srv_working_folder_ancestor");
});
