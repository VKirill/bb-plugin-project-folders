import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import plugin from "../../../server";
import {
  GROUP_ICON,
  projectGroupKey,
  projectKey,
  type ItemStyles,
} from "../../../preferences";
import { resolveFolderNotification, resolveProjectGroupNotification } from "../notifications/models/cascade";
import { filterVisibleRecentThreads } from "../sidebar-view/models/section-visibility";
import {
  isProjectGroupHidden,
  isProjectHiddenByGroup,
  partitionProjectsByGroup,
  resolveProjectGroupStyle,
} from "./models/grouping";
import {
  collectNestedRoots,
  inheritedStyles,
  nestedGroups,
  nextProjectGroupHidden,
} from "./models/hierarchy";

describe("project-groups pure helpers", () => {
  it("returns all roots ungrouped when no project groups exist", () => {
    const roots = [{ projectId: "p1" }, { projectId: "p2" }];
    const res = partitionProjectsByGroup(roots, [], {});
    expect(res.grouped).toEqual([]);
    expect(res.ungrouped).toEqual(roots);
  });

  it("partitions projects by group sort order and keeps orphan assignments ungrouped", () => {
    const roots = [{ projectId: "p1" }, { projectId: "p2" }, { projectId: "p3" }];
    const groups = [
      { id: "g2", name: "Personal", sort: 2 },
      { id: "g1", name: "Work", sort: 0 },
    ];
    const members = { p1: "g1", p2: "missing", p3: "g2" };
    const res = partitionProjectsByGroup(roots, groups, members);
    expect(res.grouped.map((b) => [b.group.id, b.roots.map((r) => r.projectId)])).toEqual([
      ["g1", ["p1"]],
      ["g2", ["p3"]],
    ]);
    expect(res.ungrouped.map((r) => r.projectId)).toEqual(["p2"]);
  });

  it("resolves default and custom style + hidden flags for project groups", () => {
    expect(resolveProjectGroupStyle("g1", {})).toEqual({
      icon: GROUP_ICON,
      color: undefined,
      fill: "none",
    });
    const items: ItemStyles = {
      [projectGroupKey("g1")]: {
        icon: "icon:Briefcase",
        color: "indigo",
        fill: "badge",
        hidden: true,
      },
    };
    expect(resolveProjectGroupStyle("g1", items)).toEqual({
      icon: "icon:Briefcase",
      color: "indigo",
      fill: "badge",
    });
    expect(isProjectGroupHidden("g1", items)).toBe(true);
    expect(isProjectHiddenByGroup("p1", items, { p1: "g1" })).toBe(true);
    expect(isProjectHiddenByGroup("p2", items, { p1: "g1" })).toBe(false);
  });

  it("lets an explicitly visible subgroup override a hidden parent", () => {
    const groups = [
      { id: "parent", name: "Parent", sort: 0 },
      { id: "child", name: "Child", sort: 1, parentId: "parent" },
    ];
    const items: ItemStyles = {
      [projectGroupKey("parent")]: { hidden: true },
      [projectGroupKey("child")]: { hidden: false },
    };

    const effective = inheritedStyles(groups, items);
    expect(isProjectGroupHidden("child", effective)).toBe(false);
    expect(nextProjectGroupHidden(groups, "child", items)).toBe(true);
    expect(
      nextProjectGroupHidden(groups, "child", {
        [projectGroupKey("parent")]: { hidden: true },
      }),
    ).toBe(false);
    expect(
      nextProjectGroupHidden(groups, "child", {
        [projectGroupKey("parent")]: { hidden: true },
        [projectGroupKey("child")]: { hidden: true },
      }),
    ).toBe(false);
    expect(
      nextProjectGroupHidden(groups, "child", {
        [projectGroupKey("child")]: { hidden: true },
      }),
    ).toBeUndefined();
    expect(nextProjectGroupHidden(groups, "child", {})).toBe(true);
  });

  it("collects project roots from every nested subgroup branch", () => {
    const groups = [
      { id: "parent", name: "Parent", sort: 0 },
      { id: "child", name: "Child", sort: 1, parentId: "parent" },
    ];
    const tree = nestedGroups([
      { group: groups[0], roots: [{ projectId: "p1" }] },
      { group: groups[1], roots: [{ projectId: "p2" }] },
    ]);

    expect(collectNestedRoots(tree[0]).map((root) => root.projectId)).toEqual([
      "p1",
      "p2",
    ]);
  });

  it("keeps the parent notification mode visible when a subgroup has its own rule", () => {
    const groups = [
      { id: "parent", name: "Parent", sort: 0 },
      { id: "child", name: "Child", sort: 1, parentId: "parent" },
    ];
    const items: ItemStyles = {
      [projectGroupKey("parent")]: { notifications: "muted" },
      [projectGroupKey("child")]: { notifications: "all" },
    };

    expect(resolveProjectGroupNotification("child", items, groups)).toEqual({
      own: "all",
      inheritedFrom: "muted",
      effective: "all",
      source: "self",
    });
    expect(
      resolveProjectGroupNotification(
        "child",
        { [projectGroupKey("parent")]: { notifications: "muted" } },
        groups,
      ),
    ).toEqual({
      own: "inherit",
      inheritedFrom: "muted",
      effective: "muted",
      source: "ancestor",
    });
  });

  it("resolves hierarchical notifications from a top-level project group", () => {
    const items: ItemStyles = {
      [projectGroupKey("g1")]: { notifications: "muted" },
      [projectKey("p2")]: { notifications: "all" },
    };
    const members = { p1: "g1", p2: "g1" };
    expect(resolveProjectGroupNotification("g1", items)).toEqual({
      own: "muted",
      inheritedFrom: null,
      effective: "muted",
      source: "self",
    });
    expect(
      resolveFolderNotification({ projectId: "p1", folderId: null }, [], items, members),
    ).toEqual({
      own: "inherit",
      inheritedFrom: "muted",
      effective: "muted",
      source: "ancestor",
    });
    expect(
      resolveFolderNotification(
        { projectId: "p1", folderId: "f1" },
        [{ id: "f1", projectId: "p1", parentId: null }],
        items,
        members,
      ),
    ).toEqual({
      own: "inherit",
      inheritedFrom: "muted",
      effective: "muted",
      source: "ancestor",
    });
    expect(
      resolveFolderNotification({ projectId: "p2", folderId: null }, [], items, members),
    ).toEqual({
      own: "all",
      inheritedFrom: "muted",
      effective: "all",
      source: "self",
    });
  });

  it("hides chats belonging to a hidden project group in Recent Chats mode", () => {
    const items: ItemStyles = {
      [projectGroupKey("g1")]: { hidden: true },
    };
    const threads = [
      { id: "t1", projectId: "p1", isArchived: false },
      { id: "t2", projectId: "p2", isArchived: false },
    ];
    expect(
      filterVisibleRecentThreads(threads, {
        folders: [],
        bindings: {},
        items,
        showHidden: false,
        projectGroupMembers: { p1: "g1" },
      }).map((t) => t.id),
    ).toEqual(["t2"]);
    expect(
      filterVisibleRecentThreads(threads, {
        folders: [],
        bindings: {},
        items,
        showHidden: true,
        projectGroupMembers: { p1: "g1" },
      }).map((t) => t.id),
    ).toEqual(["t1", "t2"]);
  });
});

describe("project-groups server RPC lifecycle", () => {
  const projects = [
    {
      id: "p1",
      name: "Alpha",
      sources: [{ id: "s1", type: "local_path", hostId: "h1", path: "/work/a", isDefault: true }],
    },
    {
      id: "p2",
      name: "Beta",
      sources: [{ id: "s2", type: "local_path", hostId: "h1", path: "/work/b", isDefault: true }],
    },
  ];

  async function setup() {
    const remoteLevels = new Map<string, string>();
    const callRpc = vi.fn(
      async ({
        method,
        input,
      }: {
        pluginId: string;
        method: string;
        input: Record<string, unknown>;
      }) => {
        if (method === "threadNotifications.list") {
          const ids = input.threadIds as string[];
          return {
            threads: Object.fromEntries(
              ids.map((id) => [id, { own: remoteLevels.get(id) ?? "inherit" }]),
            ),
          };
        }
        if (method === "threadNotifications.set") {
          const threadId = input.threadId as string;
          const level = input.level as string;
          remoteLevels.set(threadId, level);
          return { ok: true };
        }
        throw new Error(`Unexpected method ${method}`);
      },
    );

    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      sdk: {
        projects: { list: async () => projects as never },
        hosts: {
          list: async () => [{ id: "h1", name: "Mac", status: "connected" }] as never,
        },
        environments: { list: async () => [] },
        threads: {
          list: async ({ projectId }: { projectId?: string }) =>
            (projectId === "p1"
              ? [{ id: "t1", projectId: "p1", environmentId: null, archivedAt: null }]
              : projectId === "p2"
                ? [{ id: "t2", projectId: "p2", environmentId: null, archivedAt: null }]
                : []) as never,
        },
        plugins: { callRpc: callRpc as never },
      },
    });
    await plugin(h.bb);
    return { h, remoteLevels, callRpc };
  }

  it("commits nested group placement with its order and rolls back cycles", async () => {
    const { h } = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      const create = async (name: string) =>
        (await call("project_group_create", { name }) as { id: string }).id;
      const parent = await create("Parent");
      const child = await create("Child");
      const sibling = await create("Sibling");
      const read = async () => ((await call("list", null)) as {
        projectGroups: { id: string; parentId?: string }[];
      }).projectGroups;
      const ids = [sibling, parent, child];
      await call("project_group_reorder", { ids, move: { groupId: child, parentId: parent } });
      const current = await read();
      expect(current.map((g) => g.id)).toEqual(ids);
      expect(current.at(-1)?.parentId).toBe(parent);
      await expect(call("project_group_reorder", {
        ids: [parent, child, sibling],
        move: { groupId: parent, parentId: child },
      })).rejects.toThrow();
      expect(await read()).toEqual(current);
      await call("project_group_reorder", { ids, move: { groupId: child, parentId: null } });
      expect((await read()).at(-1)?.parentId).toBeUndefined();
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("validates the project order before assigning and refreshes the ordered roots", async () => {
    const { h } = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      const { id } = await call("project_group_create", { name: "Team" }) as { id: string };
      const assign = (order: string[]) =>
        call("project_group_assign", { projectId: "p2", groupId: id, order });
      const read = async () => await call("list", null) as {
        roots: { projectId: string }[];
        projectGroupMembers: Record<string, string>;
      };
      await expect(assign(["p2", "p2"])).rejects.toThrow();
      await expect(assign(["p2"])).rejects.toThrow();
      expect((await read()).projectGroupMembers).toEqual({});
      await assign(["p2", "p1"]);
      const result = await read();
      expect(result.projectGroupMembers.p2).toBe(id);
      expect(result.roots.map((root) => root.projectId)).toEqual(["p2", "p1"]);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("creates, renames, reorders, assigns, notifies, and deletes project groups cleanly", async () => {
    const { h, remoteLevels } = await setup();
    try {
      const call = h.harness.behavior.callRpc;
      const g1 = (await call("project_group_create", { name: "Work" })) as {
        id: string;
        name: string;
        sort: number;
      };
      const g2 = (await call("project_group_create", { name: "Personal" })) as {
        id: string;
        name: string;
        sort: number;
      };
      await call("project_group_rename", { groupId: g1.id, name: "Clients" });
      await call("project_group_reorder", { ids: [g2.id, g1.id] });
      await call("project_group_assign", { projectId: "p1", groupId: g1.id });
      await call("project_group_assign", { projectId: "p2", groupId: g1.id });
      await call("item_style_save", {
        key: projectGroupKey(g1.id),
        style: { color: "indigo", icon: "icon:Briefcase" },
      });

      const listed = (await call("list", null)) as {
        projectGroups: { id: string; name: string; sort: number }[];
        projectGroupMembers: Record<string, string>;
      };
      expect(listed.projectGroups.map((g) => g.name)).toEqual(["Personal", "Clients"]);
      expect(listed.projectGroupMembers).toEqual({ p1: g1.id, p2: g1.id });

      // Explicit project override on p2 is preserved when muting the group.
      await call("folder_notifications_set", {
        projectId: "p2",
        folderId: null,
        level: "all",
      });
      const notif = (await call("project_group_notifications_set", {
        groupId: g1.id,
        level: "muted",
      })) as { applied: number };
      expect(notif.applied).toBe(1);
      expect(remoteLevels.get("t1")).toBe("muted");
      expect(remoteLevels.get("t2")).toBe("all");

      // Deleting the group returns projects to top level and resets inherited mute on t1.
      await call("project_group_delete", { groupId: g1.id });
      expect(remoteLevels.get("t1")).toBe("inherit");
      const afterDelete = (await call("list", null)) as {
        projectGroups: { id: string }[];
        projectGroupMembers: Record<string, string>;
      };
      expect(afterDelete.projectGroups.map((g) => g.id)).toEqual([g2.id]);
      expect(afterDelete.projectGroupMembers).toEqual({});
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });

  it("records the nested-group parent schema as a storage migration", async () => {
    const { h } = await setup();
    try {
      const rows = h.bb.storage
        .database()
        .prepare("SELECT statement_hash FROM _bb_migrations")
        .all() as { statement_hash: string | null }[];
      const statement =
        "CREATE TABLE IF NOT EXISTS fork_group_parents(groupId TEXT PRIMARY KEY, parentId TEXT NOT NULL)";
      const expected = createHash("sha256").update(statement).digest("hex");
      expect(rows.some((row) => row.statement_hash === expected)).toBe(true);
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});
