import { describe, expect, it, vi } from "vitest";
import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin from "../../../../server";
import { folderKey, projectKey, type FolderNotificationChoice } from "../../../../preferences";

const projectRoot = {
  id: "p1",
  name: "Test Project",
  sources: [
    { type: "local_path", hostId: "h1", path: "/work", isDefault: true },
  ],
};

interface FakeThreadRecord {
  id: string;
  projectId: string;
  environmentId: string | null;
  parentThreadId: string | null;
  archivedAt: number | null;
}

async function setupWithNotifications(options?: {
  pushAvailable?: boolean;
  initialLevels?: Record<string, FolderNotificationChoice>;
  threads?: FakeThreadRecord[];
  environments?: Array<{ id: string; projectId: string; hostId: string; path: string }>;
}) {
  const pushAvailable = options?.pushAvailable ?? true;
  const ownLevels = new Map<string, FolderNotificationChoice>(
    Object.entries(options?.initialLevels ?? {}),
  );
  const threads: FakeThreadRecord[] = [...(options?.threads ?? [])];
  const environments = [...(options?.environments ?? [])];
  const setCalls: Array<{ threadId: string; level: FolderNotificationChoice }> = [];

  const callRpc = vi.fn(async (req: {
    pluginId: string;
    method: string;
    input: unknown;
  }) => {
    if (req.pluginId !== "push-notifications") {
      throw Object.assign(new Error("Plugin not found"), { status: 404 });
    }
    if (!pushAvailable) {
      throw Object.assign(new Error("Plugin push-notifications not running"), {
        status: 404,
      });
    }
    if (req.method === "threadNotifications.list") {
      const { threadIds } = req.input as { threadIds: string[] };
      const result: Record<string, { own: FolderNotificationChoice }> = {};
      for (const id of threadIds) {
        result[id] = { own: ownLevels.get(id) ?? "inherit" };
      }
      return { threads: result };
    }
    if (req.method === "threadNotifications.set") {
      const { threadId, level } = req.input as {
        threadId: string;
        level: FolderNotificationChoice;
      };
      setCalls.push({ threadId, level });
      if (level === "inherit") ownLevels.delete(threadId);
      else ownLevels.set(threadId, level);
      return {
        threadId,
        own: level,
        effective: level === "inherit" ? "input-only" : level,
      };
    }
    throw new Error(`Unexpected RPC method: ${req.method}`);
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
      files: {
        mkdir: async () => ({}) as never,
        read: async () => {
          throw new Error("ENOENT");
        },
        write: async () => ({ outcome: "written", sha256: "sha", sizeBytes: 1 }),
      },
      environments: {
        list: async () =>
          environments.map((env) => ({
            ...env,
            name: null,
            branchName: null,
            isWorktree: false,
            providerId: null,
          })) as never,
      },
      threads: {
        list: async (query?: { projectId?: string; archived?: boolean; limit?: number; offset?: number }) => {
          const filtered = threads.filter((t) => {
            if (query?.projectId && t.projectId !== query.projectId) return false;
            if (query?.archived === false && t.archivedAt != null) return false;
            return true;
          });
          const offset = query?.offset ?? 0;
          const limit = query?.limit ?? 100;
          return filtered.slice(offset, offset + limit).map((t) =>
            makeThreadResponse({
              id: t.id,
              projectId: t.projectId,
              environmentId: t.environmentId,
              parentThreadId: t.parentThreadId,
              archivedAt: t.archivedAt,
            }),
          ) as never;
        },
        get: async ({ threadId }: { threadId: string }) => {
          const found = threads.find((t) => t.id === threadId);
          if (!found) throw new Error(`Thread not found: ${threadId}`);
          return makeThreadResponse({
            id: found.id,
            projectId: found.projectId,
            environmentId: found.environmentId,
            parentThreadId: found.parentThreadId,
            archivedAt: found.archivedAt,
          }) as never;
        },
      },
      plugins: {
        callRpc: callRpc as never,
      },
    },
  });

  await plugin(h.bb);
  return { ...h, ownLevels, setCalls, callRpc, threads, environments };
}

describe("hierarchical folder notifications server sync", () => {
  it("cascades project/section notification levels while preserving lower overrides and manual chat overrides", async () => {
    const h = await setupWithNotifications({
      initialLevels: {
        t_manual: "all",
      },
      threads: [
        { id: "t_root", projectId: "p1", environmentId: "e_root", parentThreadId: null, archivedAt: null },
        { id: "t_manual", projectId: "p1", environmentId: "e_root", parentThreadId: null, archivedAt: null },
        { id: "t_sub_inherit", projectId: "p1", environmentId: "e_sub_a", parentThreadId: null, archivedAt: null },
        { id: "t_sub_override", projectId: "p1", environmentId: "e_sub_b", parentThreadId: null, archivedAt: null },
        { id: "t_child", projectId: "p1", environmentId: "e_root", parentThreadId: "t_root", archivedAt: null },
      ],
      environments: [
        { id: "e_root", projectId: "p1", hostId: "h1", path: "/work" },
        { id: "e_sub_a", projectId: "p1", hostId: "h1", path: "/work/Alpha" },
        { id: "e_sub_b", projectId: "p1", hostId: "h1", path: "/work/Beta" },
      ],
    });
    const call = h.harness.behavior.callRpc;

    const alpha = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Alpha",
      relativePath: "Alpha",
    })) as { id: string };
    const beta = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "Beta",
      relativePath: "Beta",
    })) as { id: string };

    // Explicit rule on Beta: "all".
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: beta.id,
      level: "all",
    });
    expect(h.ownLevels.get("t_sub_override")).toBe("all");

    // Mute the whole project: should mute t_root & t_sub_inherit, skip t_sub_override (Beta override),
    // preserve t_manual (manual override), and skip t_child (same cascade scope as parent t_root).
    const muteResult = (await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "muted",
    })) as { ok: true; available: boolean; applied: number; preserved: number };

    expect(muteResult).toEqual({
      ok: true,
      available: true,
      applied: 2,
      preserved: 1,
    });
    expect(h.ownLevels.get("t_root")).toBe("muted");
    expect(h.ownLevels.get("t_sub_inherit")).toBe("muted");
    expect(h.ownLevels.get("t_sub_override")).toBe("all");
    expect(h.ownLevels.get("t_manual")).toBe("all");
    expect(h.ownLevels.has("t_child")).toBe(false);

    // User manually changes t_sub_inherit to "all" directly in BB.
    h.ownLevels.set("t_sub_inherit", "all");

    // Changing project to "input-only" updates t_root (still managed) and preserves t_sub_inherit + t_manual.
    const nextResult = (await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "input-only",
    })) as { ok: true; available: boolean; applied: number; preserved: number };

    expect(nextResult).toEqual({
      ok: true,
      available: true,
      applied: 1,
      preserved: 2,
    });
    expect(h.ownLevels.get("t_root")).toBe("input-only");
    expect(h.ownLevels.get("t_sub_inherit")).toBe("all");
    expect(h.ownLevels.get("t_manual")).toBe("all");

    // Resetting project back to "inherit" restores t_root back to inherit.
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "inherit",
    });
    expect(h.ownLevels.has("t_root")).toBe(false);
    expect(h.ownLevels.get("t_sub_override")).toBe("all");
    expect(h.ownLevels.get("t_sub_inherit")).toBe("all");

    // Resetting Beta back to "inherit" clears Beta's rule too.
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: beta.id,
      level: "inherit",
    });
    expect(h.ownLevels.has("t_sub_override")).toBe(false);
    expect(alpha.id).toBeTruthy();
  });

  it("auto-applies folder rule on thread.created and updates on thread_place / thread_place_clear / section_reparent", async () => {
    const h = await setupWithNotifications({
      threads: [
        { id: "t1", projectId: "p1", environmentId: "e_root", parentThreadId: null, archivedAt: null },
      ],
      environments: [
        { id: "e_root", projectId: "p1", hostId: "h1", path: "/work" },
      ],
    });
    const call = h.harness.behavior.callRpc;

    const grp = (await call("group_create", {
      projectId: "p1",
      folderId: null,
      name: "Quiet Group",
    })) as { id: string };
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: grp.id,
      level: "muted",
    });

    // Filing t1 into the muted group mutes it.
    await call("thread_place", {
      threadId: "t1",
      projectId: "p1",
      folderId: grp.id,
    });
    expect(h.ownLevels.get("t1")).toBe("muted");

    // Unplacing t1 back to project root (unmuted) restores inherit.
    await call("thread_place_clear", { threadId: "t1" });
    expect(h.ownLevels.has("t1")).toBe(false);

    // Muting project root and emitting thread.created auto-mutes the new thread.
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "muted",
    });
    const createdThread = makeThreadResponse({
      id: "t_new",
      projectId: "p1",
      environmentId: "e_root",
      parentThreadId: null,
      archivedAt: null,
    });
    h.threads.push({
      id: "t_new",
      projectId: "p1",
      environmentId: "e_root",
      parentThreadId: null,
      archivedAt: null,
    });
    await h.harness.behavior.emitThreadEvent("thread.created", {
      thread: createdThread,
    });
    // Flush async void handler.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(h.ownLevels.get("t_new")).toBe("muted");

    // Reparenting a section under an explicit rule syncs its threads.
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "inherit",
    });
    const sec = (await call("create", {
      projectId: "p1",
      folderId: null,
      name: "ChildSec",
      relativePath: "ChildSec",
    })) as { id: string };
    await call("thread_place", {
      threadId: "t1",
      projectId: "p1",
      folderId: sec.id,
    });
    expect(h.ownLevels.has("t1")).toBe(false);

    await call("section_reparent", { folderId: sec.id, parentId: grp.id });
    expect(h.ownLevels.get("t1")).toBe("muted");
  });

  it("preserves stored notifications when Appearance resets or saves item styles", async () => {
    const h = await setupWithNotifications();
    const call = h.harness.behavior.callRpc;

    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "muted",
    });
    await call("item_style_save", {
      key: projectKey("p1"),
      style: { color: "blue", icon: "icon:Folder" },
    });
    const afterStyle = (await call("prefs_get", null)) as {
      items: Record<string, { color?: string; notifications?: string }>;
    };
    expect(afterStyle.items[projectKey("p1")]).toMatchObject({
      color: "blue",
      notifications: "muted",
    });

    // Appearance reset sends style: null — notifications must remain intact.
    await call("item_style_save", {
      key: projectKey("p1"),
      style: null,
    });
    const afterReset = (await call("prefs_get", null)) as {
      items: Record<string, { color?: string; notifications?: string }>;
    };
    expect(afterReset.items[projectKey("p1")]).toEqual({
      notifications: "muted",
    });
  });

  it("restores chats when a backup import removes their project group rule", async () => {
    const h = await setupWithNotifications({
      threads: [
        { id: "t1", projectId: "p1", environmentId: "e_root", parentThreadId: null, archivedAt: null },
      ],
      environments: [
        { id: "e_root", projectId: "p1", hostId: "h1", path: "/work" },
      ],
    });
    const call = h.harness.behavior.callRpc;

    const child = (await call("project_group_create", {
      name: "Clients",
    })) as { id: string };
    await call("project_group_assign", { projectId: "p1", groupId: child.id });
    const beforeRule = await call("backup_export", null);

    const parent = (await call("project_group_create", {
      name: "Work",
    })) as { id: string };
    await call("project_group_rename", {
      groupId: child.id,
      parentId: parent.id,
      name: "Clients",
    });
    await call("project_group_notifications_set", {
      groupId: parent.id,
      level: "muted",
    });
    expect(h.ownLevels.get("t1")).toBe("muted");

    await call("backup_import", { backup: beforeRule, mode: "replace" });
    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(h.ownLevels.has("t1")).toBe(false);
  });

  it("degrades gracefully when push-notifications plugin is unavailable", async () => {
    const h = await setupWithNotifications({
      pushAvailable: false,
      threads: [
        { id: "t1", projectId: "p1", environmentId: "e_root", parentThreadId: null, archivedAt: null },
      ],
    });
    const call = h.harness.behavior.callRpc;
    const result = (await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "muted",
    })) as { ok: true; available: boolean; applied: number; preserved: number };

    expect(result).toEqual({
      ok: true,
      available: false,
      applied: 0,
      preserved: 0,
    });
  });

  it("keeps item_styles notifications in backup_export while omitting transient managed_thread_notifications", async () => {
    const h = await setupWithNotifications({
      threads: [
        { id: "t1", projectId: "p1", environmentId: "e_root", parentThreadId: null, archivedAt: null },
      ],
    });
    const call = h.harness.behavior.callRpc;
    await call("folder_notifications_set", {
      projectId: "p1",
      folderId: null,
      level: "muted",
    });
    const exported = (await call("backup_export", null)) as {
      tables: Record<string, unknown[]>;
    };
    expect(exported.tables).not.toHaveProperty("managed_thread_notifications");
    expect(exported.tables.item_styles).toBeDefined();
    expect(
      (exported.tables.item_styles as Array<{ key: string; data: string }>).some(
        (row) => row.key === projectKey("p1") && row.data.includes("muted"),
      ),
    ).toBe(true);
    expect(folderKey("x")).toBe("f:x");
  });
});
