import { describe, expect, it, vi } from "vitest";
import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin from "../../../../server";

const projectRoot = {
  id: "p1",
  name: "Demo Project",
  sources: [
    { type: "local_path", hostId: "h1", path: "/work/demo", isDefault: true },
  ],
};

function makeHost(options: {
  nativeSections?: { id: string; name: string; createdAt: number; updatedAt: number }[];
  threads?: ReturnType<typeof makeThreadResponse>[];
  withThreadSectionsApi?: boolean;
}) {
  const nativeSections = options.nativeSections ?? [];
  const threads = options.threads ?? [];
  const threadSectionsList = vi.fn(async () => nativeSections);
  const threadsList = vi.fn(async (args?: { offset?: number; limit?: number }) => {
    const offset = args?.offset ?? 0;
    const limit = args?.limit ?? 500;
    return threads.slice(offset, offset + limit);
  });
  const h = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: { list: async () => [projectRoot] as never },
      hosts: {
        list: async () =>
          [{ id: "h1", name: "Mac", status: "connected" }] as never,
      },
      environments: { list: async () => [] },
      threads: {
        list: threadsList as never,
        get: async ({ threadId }: { threadId: string }) => {
          const found = threads.find((t) => t.id === threadId);
          if (!found) throw new Error(`Unknown thread ${threadId}`);
          return found as never;
        },
      },
      ...(options.withThreadSectionsApi === false
        ? {}
        : {
            threadSections: {
              list: threadSectionsList as never,
            } as never,
          }),
    },
  });
  return { h, threadSectionsList, threadsList };
}

describe("native BB thread sections preservation", () => {
  it("imports pre-existing native BB sections as groups on first list without mutating BB core", async () => {
    const t1 = {
      ...makeThreadResponse({ id: "thr_1", projectId: "p1", title: "API auth" }),
      sectionId: "sec_be",
    };
    const t2 = {
      ...makeThreadResponse({ id: "thr_2", projectId: "p1", title: "UI button" }),
      sectionId: "sec_fe",
    };
    const t3 = {
      ...makeThreadResponse({ id: "thr_3", projectId: "p1", title: "General" }),
      sectionId: null,
    };
    const tPersonal = {
      ...makeThreadResponse({
        id: "thr_p1",
        projectId: "p_personal",
        title: "Inbox task",
      }),
      sectionId: "sec_inbox",
    };

    const { h } = makeHost({
      nativeSections: [
        { id: "sec_be", name: "Backend", createdAt: 100, updatedAt: 100 },
        { id: "sec_fe", name: "Frontend", createdAt: 200, updatedAt: 200 },
        { id: "sec_inbox", name: "Inbox", createdAt: 300, updatedAt: 300 },
        { id: "sec_empty", name: "Empty", createdAt: 400, updatedAt: 400 },
      ],
      threads: [t1, t2, t3, tPersonal],
    });

    await plugin(h.bb);
    const list1 = (await h.harness.behavior.callRpc("list", null)) as {
      folders: {
        id: string;
        projectId: string;
        hostId: string;
        name: string;
        kind?: string;
        path: string;
      }[];
      places: Record<string, string>;
    };

    expect(
      list1.folders
        .filter((f) => f.projectId === "p1")
        .map((f) => [f.name, f.kind]),
    ).toEqual([
      ["Backend", "group"],
      ["Frontend", "group"],
    ]);
    expect(
      list1.folders
        .filter((f) => f.projectId === "p_personal")
        .map((f) => [f.name, f.kind]),
    ).toEqual([["Inbox", "group"]]);
    const beGroup = list1.folders.find((f) => f.name === "Backend")!;
    const feGroup = list1.folders.find((f) => f.name === "Frontend")!;
    const inboxGroup = list1.folders.find((f) => f.name === "Inbox")!;

    expect(beGroup.hostId).toBe("h1");
    expect(beGroup.path).toBe(`@group/${beGroup.id}`);
    expect(inboxGroup.hostId).toBe("");
    expect(list1.places).toEqual({
      thr_1: beGroup.id,
      thr_2: feGroup.id,
      thr_p1: inboxGroup.id,
    });

    // Moving a chat back to the project root stays respected on subsequent lists.
    await h.harness.behavior.callRpc("thread_place_clear", { threadId: "thr_1" });
    const list2 = (await h.harness.behavior.callRpc("list", null)) as typeof list1;
    expect(list2.places.thr_1).toBeUndefined();
    expect(list2.places.thr_2).toBe(feGroup.id);

    // Deleting an imported group stays respected and is never recreated.
    await h.harness.behavior.callRpc("group_delete", { folderId: feGroup.id });
    const list3 = (await h.harness.behavior.callRpc("list", null)) as typeof list1;
    expect(list3.folders.some((f) => f.name === "Frontend")).toBe(false);
    expect(list3.places.thr_2).toBeUndefined();
  });

  it("degrades cleanly when running on an older BB without sdk.threadSections", async () => {
    const { h } = makeHost({ withThreadSectionsApi: false });
    await plugin(h.bb);
    const listed = (await h.harness.behavior.callRpc("list", null)) as {
      folders: unknown[];
      places: Record<string, string>;
    };
    expect(listed.folders).toEqual([]);
    expect(listed.places).toEqual({});
  });

  it("deduplicates concurrent list calls so groups are never created twice", async () => {
    const t1 = {
      ...makeThreadResponse({ id: "thr_1", projectId: "p1", title: "API" }),
      sectionId: "sec_be",
    };
    const { h } = makeHost({
      nativeSections: [
        { id: "sec_be", name: "Backend", createdAt: 100, updatedAt: 100 },
      ],
      threads: [t1],
    });
    await plugin(h.bb);
    const [a, b] = (await Promise.all([
      h.harness.behavior.callRpc("list", null),
      h.harness.behavior.callRpc("list", null),
    ])) as [{ folders: { name: string }[] }, { folders: { name: string }[] }];
    expect(a.folders.filter((f) => f.name === "Backend")).toHaveLength(1);
    expect(b.folders.filter((f) => f.name === "Backend")).toHaveLength(1);
  });

  it("mirrors created sections, groups, renames, chat placements, and removals back to native BB state", async () => {
    let secSeq = 0;
    const nativeSections: {
      id: string;
      name: string;
      createdAt: number;
      updatedAt: number;
    }[] = [];
    const threads = [
      {
        ...makeThreadResponse({ id: "thr_1", projectId: "p1", title: "API work" }),
        sectionId: null as string | null,
      },
      {
        ...makeThreadResponse({ id: "thr_2", projectId: "p2", title: "Blog API" }),
        sectionId: null as string | null,
      },
    ];
    const projects = [
      projectRoot,
      {
        id: "p2",
        name: "Blog",
        sources: [
          { type: "local_path", hostId: "h1", path: "/work/blog", isDefault: true },
        ],
      },
    ];

    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      sdk: {
        projects: { list: async () => projects as never },
        hosts: {
          list: async () =>
            [{ id: "h1", name: "Mac", status: "connected" }] as never,
        },
        environments: { list: async () => [] },
        files: {
          mkdir: async () => ({}) as never,
          read: async () => {
            throw new Error("ENOENT");
          },
          write: async () => ({ outcome: "written", sha256: "s", sizeBytes: 1 }),
        },
        threads: {
          list: (async (args?: {
            sectionId?: string;
            archived?: boolean;
            offset?: number;
            limit?: number;
          }) => {
            if (args?.archived === true) return [];
            const filtered = args?.sectionId
              ? threads.filter((t) => t.sectionId === args.sectionId)
              : threads;
            return filtered.slice(args?.offset ?? 0, (args?.offset ?? 0) + (args?.limit ?? 500));
          }) as never,
          get: async ({ threadId }: { threadId: string }) => {
            const found = threads.find((t) => t.id === threadId);
            if (!found) throw new Error(`Unknown thread ${threadId}`);
            return found as never;
          },
          update: (async ({
            threadId,
            sectionId,
          }: {
            threadId: string;
            sectionId?: string | null;
          }) => {
            const found = threads.find((t) => t.id === threadId);
            if (found && sectionId !== undefined) found.sectionId = sectionId;
            return found;
          }) as never,
        },
        threadSections: {
          list: async () => [...nativeSections],
          create: async ({ name }: { name: string }) => {
            if (
              nativeSections.some(
                (s) => s.name.toLowerCase() === name.toLowerCase(),
              )
            ) {
              throw new Error(`Duplicate section name: ${name}`);
            }
            const created = {
              id: `sec_${++secSeq}`,
              name,
              createdAt: secSeq * 100,
              updatedAt: secSeq * 100,
            };
            nativeSections.push(created);
            return created;
          },
          update: async ({ id, name }: { id: string; name: string }) => {
            const sec = nativeSections.find((s) => s.id === id);
            if (!sec) throw new Error(`Missing section ${id}`);
            sec.name = name;
            return { id, name, updatedThreadCount: 0 };
          },
          delete: async ({ id }: { id: string }) => {
            const idx = nativeSections.findIndex((s) => s.id === id);
            if (idx >= 0) nativeSections.splice(idx, 1);
            for (const t of threads) if (t.sectionId === id) t.sectionId = null;
            return { id, name: "", updatedThreadCount: 0 };
          },
        } as never,
      },
    });

    await plugin(h.bb);
    const call = h.harness.behavior.callRpc;

    // 1. Create folder section, nested child section, group, and same-named section in project p2.
    const backend = (await call("create", {
      projectId: "p1",
      folderId: null,
      hostId: "h1",
      name: "Backend",
      relativePath: "backend",
    })) as { id: string };
    const auth = (await call("create", {
      projectId: "p1",
      folderId: backend.id,
      hostId: "h1",
      name: "Auth",
      relativePath: "auth",
    })) as { id: string };
    const designGroup = (await call("group_create", {
      projectId: "p1",
      folderId: null,
      name: "Design",
    })) as { id: string };
    const blogBackend = (await call("create", {
      projectId: "p2",
      folderId: null,
      hostId: "h1",
      name: "Backend",
      relativePath: "backend",
    })) as { id: string };

    expect(nativeSections.map((s) => s.name)).toEqual([
      "Backend",
      "Backend / Auth",
      "Design",
      "Blog / Backend",
    ]);

    // 2. Filing chats mirrors sectionId to BB core, and list stays idempotent with zero duplicates.
    await call("thread_place", {
      threadId: "thr_1",
      projectId: "p1",
      folderId: auth.id,
    });
    await call("thread_place", {
      threadId: "thr_2",
      projectId: "p2",
      folderId: blogBackend.id,
    });
    expect(threads.find((t) => t.id === "thr_1")!.sectionId).toBe(
      nativeSections.find((s) => s.name === "Backend / Auth")!.id,
    );
    expect(threads.find((t) => t.id === "thr_2")!.sectionId).toBe(
      nativeSections.find((s) => s.name === "Blog / Backend")!.id,
    );

    const listed = (await call("list", null)) as {
      folders: { id: string }[];
      sectionIds?: Record<string, string>;
    };
    expect(listed.folders).toHaveLength(4);
    expect(listed.sectionIds?.[auth.id]).toBe(
      nativeSections.find((s) => s.name === "Backend / Auth")!.id,
    );
    expect(listed.sectionIds?.[designGroup.id]).toBe(
      nativeSections.find((s) => s.name === "Design")!.id,
    );

    const resolved = (await call("section_bb_id", {
      folderId: auth.id,
    })) as { bbSectionId: string | null };
    expect(resolved.bbSectionId).toBe(
      nativeSections.find((s) => s.name === "Backend / Auth")!.id,
    );

    // 3. Renaming parent updates both parent and nested descendant breadcrumbs in BB core.
    await call("rename", {
      projectId: "p1",
      folderId: backend.id,
      name: "Platform",
    });
    expect(nativeSections.map((s) => s.name)).toEqual([
      "Platform",
      "Platform / Auth",
      "Design",
      "Blog / Backend",
    ]);

    // 4. Moving chat into Design group and then deleting Design group clears sectionId & removes empty BB section.
    await call("thread_place", {
      threadId: "thr_1",
      projectId: "p1",
      folderId: designGroup.id,
    });
    expect(threads.find((t) => t.id === "thr_1")!.sectionId).toBe(
      nativeSections.find((s) => s.name === "Design")!.id,
    );
    await call("group_delete", { folderId: designGroup.id });
    expect(threads.find((t) => t.id === "thr_1")!.sectionId).toBeNull();
    expect(nativeSections.some((s) => s.name === "Design")).toBe(false);
  });
});
