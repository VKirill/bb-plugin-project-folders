import { groupParents } from "./parents";
import { ancestors } from "../models/hierarchy";
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { projectGroupKey } from "../../../../preferences";
import { userError } from "../../../../user-error";
import type { ProjectGroup } from "../contract";

export function createProjectGroupsRepo(db: Database.Database) {
  const parents = groupParents(db);
  const listGroups = parents.list;
  const listMembers = (): Record<string, string> => {
    const rows = db
      .prepare("SELECT projectId, groupId FROM project_group_members")
      .all() as { projectId: string; groupId: string }[];
    return Object.fromEntries(rows.map((row) => [row.projectId, row.groupId]));
  };

  const getGroup = (groupId: string): ProjectGroup | null =>
    (db
      .prepare("SELECT id, name, sort FROM project_groups WHERE id=?")
      .get(groupId) as ProjectGroup | undefined) ?? null;

  const listGroupProjectIds = (groupId: string): string[] =>
    (
      db
        .prepare("SELECT projectId FROM project_group_members WHERE groupId=?")
        .all(groupId) as { projectId: string }[]
    ).map((row) => row.projectId);

  const createGroup = db.transaction(
    (name: string, parentId?: string | null): ProjectGroup => {
      const trimmed = name.trim();
      const id = `pg_${randomUUID().slice(0, 8)}`;
      const maxRow = db
        .prepare(
          "SELECT COALESCE(MAX(sort), -1) AS maxSort FROM project_groups",
        )
        .get() as { maxSort: number } | undefined;
      const sort = (maxRow?.maxSort ?? -1) + 1;
      db.prepare(
        "INSERT INTO project_groups (id, name, sort) VALUES (?, ?, ?)",
      ).run(id, trimmed, sort);
      parents.set(id, parentId);
      return { id, name: trimmed, sort, ...(parentId ? { parentId } : {}) };
    },
  );

  const renameGroup = db.transaction(
    (groupId: string, name: string, parentId?: string | null): void => {
      const existing = getGroup(groupId);
      if (!existing) throw userError("srv_project_group_not_found");
      db.prepare("UPDATE project_groups SET name=? WHERE id=?").run(
        name.trim(),
        groupId,
      );
      parents.set(groupId, parentId);
    },
  );

  const deleteGroup = (groupId: string): string[] => {
    const existing = getGroup(groupId);
    if (!existing) throw userError("srv_project_group_not_found");
    const groups = listGroups();
    const affectedProjects = groups
      .filter((g) => ancestors(groups, g.id).some((a) => a.id === groupId))
      .flatMap((g) => listGroupProjectIds(g.id));
    db.transaction(() => {
      parents.remove(groupId);
      db.prepare("DELETE FROM project_group_members WHERE groupId=?").run(
        groupId,
      );
      db.prepare("DELETE FROM project_groups WHERE id=?").run(groupId);
      db.prepare("DELETE FROM item_styles WHERE key=?").run(
        projectGroupKey(groupId),
      );
    })();
    return affectedProjects;
  };

  const assignProject = (
    projectId: string,
    groupId: string | null,
  ): string | null => {
    const prevRow = db
      .prepare("SELECT groupId FROM project_group_members WHERE projectId=?")
      .get(projectId) as { groupId: string } | undefined;
    const prevGroupId = prevRow?.groupId ?? null;
    if (groupId === null) {
      db.prepare("DELETE FROM project_group_members WHERE projectId=?").run(
        projectId,
      );
      return prevGroupId;
    }
    if (!getGroup(groupId)) throw userError("srv_project_group_not_found");
    db.prepare(
      "INSERT INTO project_group_members (projectId, groupId) VALUES (?, ?) ON CONFLICT(projectId) DO UPDATE SET groupId=excluded.groupId",
    ).run(projectId, groupId);
    return prevGroupId;
  };

  const reorderGroups = (
    ids: readonly string[],
    move?: { groupId: string; parentId: string | null },
  ): void => {
    const current = listGroups();
    const known = new Set(current.map((g) => g.id));
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (known.has(id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
    for (const g of current) {
      if (!seen.has(g.id)) {
        seen.add(g.id);
        ordered.push(g.id);
      }
    }
    db.transaction(() => {
      if (move) {
        if (!known.has(move.groupId)) throw userError("srv_project_group_not_found");
        parents.set(move.groupId, move.parentId);
      }
      ordered.forEach((id, index) => {
        db.prepare("UPDATE project_groups SET sort=? WHERE id=?").run(
          index,
          id,
        );
      });
    })();
  };

  const removeProjectMembership = (projectId: string): void => {
    db.prepare("DELETE FROM project_group_members WHERE projectId=?").run(
      projectId,
    );
  };

  return {
    listGroups,
    listMembers,
    getGroup,
    listGroupProjectIds,
    createGroup,
    renameGroup,
    deleteGroup,
    assignProject,
    reorderGroups,
    removeProjectMembership,
  };
}
