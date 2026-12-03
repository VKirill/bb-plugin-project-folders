import { it, expect } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin from "./server";

async function fixture(extraProjects: unknown[] = []) {
  const root = await mkdtemp(path.join(tmpdir(), "bb-folders-remove-"));
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async () =>
          [
            {
              id: "p1",
              name: "Test",
              sources: [
                {
                  type: "local_path",
                  hostId: "h1",
                  path: root,
                  isDefault: true,
                },
              ],
            },
            ...extraProjects,
          ] as never,
      },
      environments: { list: async () => [] },
      threads: { list: async () => [] },
      hosts: {
        list: async () =>
          [{ id: "h1", name: "Mac", status: "connected" }] as never,
        pathsExist: async (args) => ({
          existence: Object.fromEntries(
            await Promise.all(
              args.paths.map(async (p) => [
                p,
                await stat(p).then(
                  () => true,
                  () => false,
                ),
              ]),
            ),
          ),
        }),
      },
      files: {
        mkdir: async (a) => {
          await mkdir(a.path, { recursive: a.recursive });
          return {} as never;
        },
        write: async (a) => {
          if (a.createParents)
            await mkdir(path.dirname(a.path), { recursive: true });
          await writeFile(a.path, a.content);
          return {
            outcome: "written",
            sha256: "test",
            sizeBytes: a.content.length,
          };
        },
        remove: async (a) => {
          await rm(a.path, { recursive: a.recursive, force: true });
          return {} as never;
        },
      },
    },
  });
  await plugin(h.bb);
  return {
    ...h,
    root,
    close: async () => {
      await h.harness.lifecycle.dispose();
      await rm(root, { recursive: true, force: true });
    },
  };
}

async function idleChat(
  h: Awaited<ReturnType<typeof fixture>>,
  folderPath: string,
) {
  const t = {
    ...makeThreadResponse({
      id: "t1",
      projectId: "p1",
      environmentId: "e1",
      status: "idle",
    }),
    queuedWork: "none",
    activity: {},
    archivedAt: null,
  };
  h.harness.inspection.sdk.stub("environments.list", async () => [
    {
      id: "e1",
      hostId: "h1",
      projectId: "p1",
      path: folderPath,
      status: "ready",
    },
  ]);
  h.harness.inspection.sdk.stub("environments.get", async () => ({
    id: "e1",
    hostId: "h1",
    projectId: "p1",
    path: folderPath,
  }));
  h.harness.inspection.sdk.stub("threads.list", async (a) =>
    a.archived ? [] : [t],
  );
  h.harness.inspection.sdk.stub("threads.get", async () => t);
  h.harness.inspection.sdk.stub("threads.timeline", async () => ({
    rows: [{ message: "saved history" }],
    timelinePage: { hasOlderRows: false, olderCursor: null },
  }));
  for (const method of ["threads.stop", "threads.archive", "threads.delete"])
    h.harness.inspection.sdk.stub(method as never, async () => ({}));
  return t;
}

it("unbinds a section from the tree without moving files and archives its chats", async () => {
  const h = await fixture();
  try {
    const f = (await h.harness.behavior.callRpc("create", {
      projectId: "p1",
      folderId: null,
      name: "Dzen",
      relativePath: "dzen",
    })) as { id: string };
    const note = path.join(h.root, "dzen/keep.txt");
    await writeFile(note, "stay");
    await idleChat(h, path.join(h.root, "dzen"));
    const result = (await h.harness.behavior.callRpc("section_remove", {
      folderId: f.id,
      mode: "unbind",
    })) as { mode: string };
    expect(result.mode).toBe("unbind");
    expect(await readFile(note, "utf8")).toBe("stay");
    const list = (await h.harness.behavior.callRpc("list", null)) as {
      folders: { id: string }[];
    };
    expect(list.folders.map((x) => x.id)).not.toContain(f.id);
    expect(h.harness.inspection.sdk.callsTo("threads.archive")).toHaveLength(1);
    expect(h.harness.inspection.sdk.callsTo("threads.delete")).toHaveLength(0);
    const archives = (await h.harness.behavior.callRpc(
      "archive_list",
      null,
    )) as {
      archives: unknown[];
    };
    expect(archives.archives).toHaveLength(0);
  } finally {
    await h.close();
  }
});

it("purges files and deletes chats", async () => {
  const h = await fixture();
  try {
    const f = (await h.harness.behavior.callRpc("create", {
      projectId: "p1",
      folderId: null,
      name: "Gone",
      relativePath: "gone",
    })) as { id: string };
    const note = path.join(h.root, "gone/file.txt");
    await writeFile(note, "bye");
    await idleChat(h, path.join(h.root, "gone"));
    await h.harness.behavior.callRpc("section_remove", {
      folderId: f.id,
      mode: "purge",
    });
    expect(
      await stat(path.join(h.root, "gone")).then(
        () => true,
        () => false,
      ),
    ).toBe(false);
    expect(h.harness.inspection.sdk.callsTo("threads.delete")).toHaveLength(1);
  } finally {
    await h.close();
  }
});

it("refuses to purge a folder that holds another BB project, and unbind still works", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bb-folders-nested-"));
  const nested = path.join(root, "dzen");
  await mkdir(nested, { recursive: true });
  await writeFile(path.join(nested, "keep.txt"), "stay");
  const p1 = {
    id: "p1",
    name: "Content",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h1",
        path: root,
        isDefault: true,
      },
    ],
  };
  const p2 = {
    id: "p2",
    name: "Dzen",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h1",
        path: nested,
        isDefault: true,
      },
    ],
  };
  let projects: unknown[] = [p1];
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async () => projects as never,
      },
      environments: { list: async () => [] },
      threads: { list: async () => [] },
      hosts: {
        list: async () =>
          [{ id: "h1", name: "Mac", status: "connected" }] as never,
        pathsExist: async (args) => ({
          existence: Object.fromEntries(
            await Promise.all(
              args.paths.map(async (p) => [
                p,
                await stat(p).then(
                  () => true,
                  () => false,
                ),
              ]),
            ),
          ),
        }),
      },
      files: {
        mkdir: async (a) => {
          await mkdir(a.path, { recursive: a.recursive });
          return {} as never;
        },
        write: async (a) => {
          await writeFile(a.path, a.content);
          return {
            outcome: "written",
            sha256: "test",
            sizeBytes: a.content.length,
          };
        },
        remove: async (a) => {
          await rm(a.path, { recursive: a.recursive, force: true });
          return {} as never;
        },
      },
    },
  });
  await plugin(h.bb);
  try {
    const f = (await h.harness.behavior.callRpc("create", {
      projectId: "p1",
      folderId: null,
      name: "Dzen",
      relativePath: "dzen",
    })) as { id: string };
    projects = [p1, p2];
    await expect(
      h.harness.behavior.callRpc("section_remove", {
        folderId: f.id,
        mode: "purge",
      }),
    ).rejects.toThrow(/another BB project/);
    await h.harness.behavior.callRpc("section_remove", {
      folderId: f.id,
      mode: "unbind",
    });
    expect(await readFile(path.join(nested, "keep.txt"), "utf8")).toBe("stay");
  } finally {
    await h.harness.lifecycle.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

it("guards a Windows-device purge by normalized path: nested project and shared section", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bb-folders-win-"));
  const winRoot = "C:\\work\\Content";
  const winSection = `${winRoot}\\Dzen`;
  const p1 = {
    id: "p1",
    name: "Content",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h1",
        path: root,
        isDefault: true,
      },
      { type: "local_path" as const, hostId: "h2", path: winRoot, isDefault: false },
    ],
  };
  // Another BB project inside the section's folder, spelled differently.
  const p2 = {
    id: "p2",
    name: "Nested",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h2",
        path: "c:/work/content/DZEN/Nested",
        isDefault: true,
      },
    ],
  };
  let projects: unknown[] = [p1];
  // The section's folder exists on the device.
  const existing = new Set([winSection]);
  const removed: { hostId: string; path: string; recursive?: boolean }[] = [];
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async () => projects as never,
      },
      environments: { list: async () => [] },
      threads: { list: async () => [] },
      hosts: {
        list: async () =>
          [
            { id: "h1", name: "Mac", status: "connected" },
            { id: "h2", name: "Laptop", status: "connected" },
          ] as never,
        pathsExist: async (args) =>
          ({
            existence: Object.fromEntries(
              args.paths.map((p: string) => [p, existing.has(p)]),
            ),
          }) as never,
      },
      // No real disk sits behind the device's Windows paths.
      files: {
        mkdir: async () => ({}) as never,
        read: async () => {
          throw new Error("ENOENT: no such file or directory");
        },
        write: async () =>
          ({ outcome: "written", sha256: "test", sizeBytes: 1 }) as never,
        remove: async (a) => {
          removed.push({ hostId: a.hostId, path: a.path, recursive: a.recursive });
          return {} as never;
        },
      },
    },
  });
  await plugin(h.bb);
  const call = h.harness.behavior.callRpc;
  try {
    const f = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Dzen",
      relativePath: "Dzen",
      hostId: "h2",
    })) as { id: string; hostId: string; path: string };
    expect(f).toMatchObject({ hostId: "h2", path: winSection });

    // A project nested in the folder under another spelling: no purge.
    projects = [p1, p2];
    await expect(
      call("section_remove", { folderId: f.id, mode: "purge" }),
    ).rejects.toThrow(/another BB project/);
    expect(removed).toHaveLength(0);
    projects = [p1];

    // A second section registers the same folder with another spelling — its
    // home stays on the first host, the folder is only a secondary location
    // from section_path_set: still no purge.
    const twin = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Twin",
      relativePath: "twin",
    })) as { id: string };
    await call("section_path_set", {
      folderId: twin.id,
      hostId: "h2",
      path: "c:/work/Content/Dzen",
    });
    await expect(
      call("section_remove", { folderId: f.id, mode: "purge" }),
    ).rejects.toThrow(/Another section also uses the folder/);
    expect(removed).toHaveLength(0);
    await call("section_remove", { folderId: twin.id, mode: "unbind" });

    // A section whose only device copy sits INSIDE the folder loses its files
    // with the purge: refused the same way.
    const inner = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Inner",
      relativePath: "inner",
    })) as { id: string };
    await call("section_path_set", {
      folderId: inner.id,
      hostId: "h2",
      path: `${winSection}/Inner`,
    });
    await expect(
      call("section_remove", { folderId: f.id, mode: "purge" }),
    ).rejects.toThrow(/Another section also uses the folder/);
    expect(removed).toHaveLength(0);
    await call("section_remove", { folderId: inner.id, mode: "unbind" });

    // The section's own subsection goes with it: one recursive removal of
    // the section folder on the device.
    const sub = (await call("create", {
      projectId: "p1",
      folderId: f.id,
      name: "Sub",
      relativePath: "sub",
      hostId: "h2",
    })) as { id: string; hostId: string; path: string };
    expect(sub).toMatchObject({
      hostId: "h2",
      path: `${winSection}\\sub`,
    });
    await call("section_remove", { folderId: f.id, mode: "purge" });
    expect(removed).toEqual([{ hostId: "h2", path: winSection, recursive: true }]);
    const left = (await call("list", null)) as { folders: { id: string }[] };
    expect(left.folders.map((x) => x.id)).not.toContain(sub.id);
  } finally {
    await h.harness.lifecycle.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
it("refuses to purge a section registered on its own project root, before any side effects", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bb-folders-win-root-"));
  const winRoot = "C:\\work\\Content";
  const p1 = {
    id: "p1",
    name: "Content",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h1",
        path: root,
        isDefault: true,
      },
      { type: "local_path" as const, hostId: "h2", path: winRoot, isDefault: false },
    ],
  };
  const existing = new Set([winRoot]);
  const removed: { hostId: string; path: string; recursive?: boolean }[] = [];
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async () => [p1] as never,
      },
      environments: { list: async () => [] },
      threads: { list: async () => [] },
      hosts: {
        list: async () =>
          [
            { id: "h1", name: "Mac", status: "connected" },
            { id: "h2", name: "Laptop", status: "connected" },
          ] as never,
        pathsExist: async (args) =>
          ({
            existence: Object.fromEntries(
              args.paths.map((p: string) => [p, existing.has(p)]),
            ),
          }) as never,
      },
      // No real disk sits behind the device's Windows paths.
      files: {
        mkdir: async () => ({}) as never,
        read: async () => {
          throw new Error("ENOENT: no such file or directory");
        },
        write: async () =>
          ({ outcome: "written", sha256: "test", sizeBytes: 1 }) as never,
        remove: async (a) => {
          removed.push({ hostId: a.hostId, path: a.path, recursive: a.recursive });
          return {} as never;
        },
      },
    },
  });
  await plugin(h.bb);
  const call = h.harness.behavior.callRpc;
  try {
    const f = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Dzen",
      relativePath: "Dzen",
      hostId: "h2",
    })) as { id: string; hostId: string; path: string };
    expect(f).toMatchObject({ hostId: "h2", path: `${winRoot}\\Dzen` });
    // The section is re-registered on the project root itself and made its home.
    await call("section_path_set", {
      folderId: f.id,
      hostId: "h2",
      path: winRoot,
    });
    await call("section_home_set", { folderId: f.id, hostId: "h2" });
    // Purging the project root is refused, however it is spelled, and nothing
    // happens to the chats or the files before the guard.
    await expect(
      call("section_remove", { folderId: f.id, mode: "purge" }),
    ).rejects.toThrow(/strictly inside the project/);
    expect(removed).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("threads.stop")).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("threads.archive")).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("threads.delete")).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("files.remove")).toHaveLength(0);
  } finally {
    await h.harness.lifecycle.dispose();
    await rm(root, { recursive: true, force: true });
  }
});


it("refuses to purge a section registered on its own project root (POSIX), before any side effects", async () => {
  const h = await fixture();
  try {
    const f = (await h.harness.behavior.callRpc("create", {
      projectId: "p1",
      folderId: null,
      name: "Gone",
      relativePath: "gone",
    })) as { id: string };
    await writeFile(path.join(h.root, "keep.txt"), "stay");
    await h.harness.behavior.callRpc("section_path_set", {
      folderId: f.id,
      hostId: "h1",
      path: h.root,
    });
    await expect(
      h.harness.behavior.callRpc("section_remove", {
        folderId: f.id,
        mode: "purge",
      }),
    ).rejects.toThrow(/strictly inside the project/);
    expect(h.harness.inspection.sdk.callsTo("files.remove")).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("threads.archive")).toHaveLength(0);
    expect(await readFile(path.join(h.root, "keep.txt"), "utf8")).toBe("stay");
  } finally {
    await h.close();
  }
});

it("refuses to purge a Windows section stored under a reserved folder name, before any side effects", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bb-folders-win-reserved-"));
  const winRoot = "C:\\work\\Content";
  const p1 = {
    id: "p1",
    name: "Content",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h1",
        path: root,
        isDefault: true,
      },
      { type: "local_path" as const, hostId: "h2", path: winRoot, isDefault: false },
    ],
  };
  const removed: unknown[] = [];
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async () => [p1] as never,
      },
      environments: { list: async () => [] },
      threads: { list: async () => [] },
      hosts: {
        list: async () =>
          [
            { id: "h1", name: "Mac", status: "connected" },
            { id: "h2", name: "Laptop", status: "connected" },
          ] as never,
        pathsExist: async () => ({ existence: {} }) as never,
      },
      files: {
        mkdir: async () => ({}) as never,
        read: async () => {
          throw new Error("ENOENT: no such file or directory");
        },
        write: async () =>
          ({ outcome: "written", sha256: "test", sizeBytes: 1 }) as never,
        remove: async (a) => {
          removed.push(a);
          return {} as never;
        },
      },
    },
  });
  await plugin(h.bb);
  const call = h.harness.behavior.callRpc;
  try {
    // A folder registered before the rule matched names the way Windows does.
    h.bb.storage
      .database()
      .prepare(
        "INSERT INTO folders (id, projectId, hostId, parentId, name, path, sort, kind) VALUES (?,?,?,?,?,?,?,?)",
      )
      .run(
        "f-reserved",
        "p1",
        "h2",
        null,
        "Hidden",
        "C:\\work\\Content\\.BB\\x",
        0,
        "folder",
      );
    await expect(
      call("section_remove", { folderId: "f-reserved", mode: "purge" }),
    ).rejects.toThrow(/reserved/);
    expect(removed).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("threads.stop")).toHaveLength(0);
    expect(h.harness.inspection.sdk.callsTo("threads.archive")).toHaveLength(0);
    // Without deleting files the section still leaves the tree.
    expect(
      await call("section_remove", { folderId: "f-reserved", mode: "unbind" }),
    ).toEqual({ ok: true, mode: "unbind" });
    expect(removed).toHaveLength(0);
  } finally {
    await h.harness.lifecycle.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

it("unbind archives the section's own workspace chat and keeps the chat in a retained secondary folder", async () => {
  const h = await fixture();
  try {
    const call = h.harness.behavior.callRpc;
    const root = h.root;
    h.harness.inspection.sdk.stub("hosts.list", async () =>
      [
        { id: "h1", name: "Mac", status: "connected" },
        { id: "h2", name: "Laptop", status: "connected" },
      ] as never,
    );
    h.harness.inspection.sdk.stub("projects.list", async () =>
      [
        {
          id: "p1",
          name: "Test",
          sources: [
            { type: "local_path", hostId: "h1", path: root, isDefault: true },
            { type: "local_path", hostId: "h2", path: "C:\\work\\Content" },
          ],
        },
      ] as never,
    );
    // The other section's home sits on the device; no disk behind that path here.
    h.harness.inspection.sdk.stub("files.mkdir", async () => ({}) as never);
    const dzen = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Dzen",
      relativePath: "dzen",
    })) as { id: string };
    const keep = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Keep",
      relativePath: "Keep",
      hostId: "h2",
    })) as { id: string; hostId: string };
    expect(keep.hostId).toBe("h2");
    // Its secondary location is a folder inside the section being unbound.
    const inner = path.join(root, "dzen", "inner");
    await call("section_path_set", {
      folderId: keep.id,
      hostId: "h1",
      path: inner,
    });
    const thread = (id: string, environmentId: string) => ({
      ...makeThreadResponse({ id, projectId: "p1", environmentId, status: "idle" }),
      queuedWork: "none",
      activity: {},
      archivedAt: null,
    });
    const t1 = thread("t1", "e1"),
      t2 = thread("t2", "e2");
    h.harness.inspection.sdk.stub("environments.list", async () => [
      { id: "e1", hostId: "h1", projectId: "p1", path: path.join(root, "dzen"), status: "ready" },
      { id: "e2", hostId: "h1", projectId: "p1", path: inner, status: "ready" },
    ]);
    h.harness.inspection.sdk.stub("environments.get", async (a) =>
      [
        { id: "e1", hostId: "h1", projectId: "p1", path: path.join(root, "dzen") },
        { id: "e2", hostId: "h1", projectId: "p1", path: inner },
      ].find((e) => e.id === (a as { environmentId: string }).environmentId),
    );
    h.harness.inspection.sdk.stub("threads.list", async (a) =>
      a.archived ? [] : ([t1, t2] as never),
    );
    h.harness.inspection.sdk.stub("threads.get", async (a) =>
      [t1, t2].find((t) => t.id === (a as { threadId: string }).threadId),
    );
    h.harness.inspection.sdk.stub("threads.timeline", async () => ({
      rows: [],
      timelinePage: { hasOlderRows: false, olderCursor: null },
    }));
    for (const method of ["threads.stop", "threads.archive", "threads.delete"])
      h.harness.inspection.sdk.stub(method as never, async () => ({}));
    await call("section_remove", { folderId: dzen.id, mode: "unbind" });
    const archived = h.harness.inspection.sdk
      .callsTo("threads.archive")
      .map((a) => (a[0] as { threadId: string }).threadId);
    expect(archived).toEqual(["t1"]);
    expect(h.harness.inspection.sdk.callsTo("threads.delete")).toHaveLength(0);
    const list = (await call("list", null)) as { folders: { id: string }[] };
    expect(list.folders.map((x) => x.id)).not.toContain(dzen.id);
    expect(list.folders.map((x) => x.id)).toContain(keep.id);
  } finally {
    await h.close();
  }
});

it("a registration landing under the device lock makes the concurrent purge refuse", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bb-folders-win-race-"));
  const winRoot = "C:\\work\\Content";
  const winSection = `${winRoot}\\Dzen`;
  const p1 = {
    id: "p1",
    name: "Content",
    sources: [
      {
        type: "local_path" as const,
        hostId: "h1",
        path: root,
        isDefault: true,
      },
      { type: "local_path" as const, hostId: "h2", path: winRoot, isDefault: false },
    ],
  };
  const removed: unknown[] = [];
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async () => [p1] as never,
      },
      environments: { list: async () => [] },
      threads: { list: async () => [] },
      hosts: {
        list: async () =>
          [
            { id: "h1", name: "Mac", status: "connected" },
            { id: "h2", name: "Laptop", status: "connected" },
          ] as never,
        pathsExist: async () => ({ existence: {} }) as never,
      },
      files: {
        mkdir: async () => ({}) as never,
        read: async () => {
          throw new Error("ENOENT: no such file or directory");
        },
        write: async () =>
          ({ outcome: "written", sha256: "test", sizeBytes: 1 }) as never,
        remove: async (a) => {
          removed.push(a);
          return {} as never;
        },
      },
    },
  });
  await plugin(h.bb);
  const call = h.harness.behavior.callRpc;
  try {
    const f = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Dzen",
      relativePath: "Dzen",
      hostId: "h2",
    })) as { id: string };
    const keep = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Keep",
      relativePath: "Keep",
      hostId: "h1",
    })) as { id: string };
    // The registration takes the device lock and blocks mid-write: the
    // conflicting folder is inside the section about to be purged.
    let releaseGate: () => void;
    const gate = new Promise<void>((r) => {
      releaseGate = r;
    });
    let gated = false;
    h.harness.inspection.sdk.stub("files.mkdir", async (a) => {
      if (
        (a as { hostId?: string }).hostId === "h2" &&
        String((a as { path?: string }).path).endsWith(".bb\\chats") &&
        !gated
      ) {
        gated = true;
        await gate;
      }
      return {} as never;
    });
    const conflict = call("section_path_set", {
      folderId: keep.id,
      hostId: "h2",
      path: "c:/work/content/DZEN/inner",
    });
    conflict.catch(() => {});
    await new Promise((r) => setTimeout(r, 30));
    // The purge queues behind the same device lock; when its turn comes, the
    // registration is already in the tables.
    const purge = call("section_remove", { folderId: f.id, mode: "purge" });
    purge.catch(() => {});
    await new Promise((r) => setTimeout(r, 30));
    releaseGate();
    await conflict;
    await expect(purge).rejects.toThrow(/Another section also uses the folder/);
    expect(removed).toHaveLength(0);
  } finally {
    await h.harness.lifecycle.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

