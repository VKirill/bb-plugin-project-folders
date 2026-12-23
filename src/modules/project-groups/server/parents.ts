import type Database from "better-sqlite3";
import { ancestors } from "../models/hierarchy";
import type { ProjectGroup } from "../contract";
import { userError } from "../../../../user-error";

export function groupParents(db: Database.Database) {
  // Keep the upstream migration sequence untouched.
  db.exec(
    "CREATE TABLE IF NOT EXISTS fork_group_parents(groupId TEXT PRIMARY KEY, parentId TEXT NOT NULL)",
  );
  function list(): ProjectGroup[] {
    const rows = db
      .prepare(
        "SELECT g.id,g.name,g.sort,p.parentId FROM project_groups g LEFT JOIN fork_group_parents p ON p.groupId=g.id ORDER BY g.sort,g.id",
      )
      .all() as (ProjectGroup & { parentId: string | null })[];
    return rows.map(({ parentId, ...g }) =>
      parentId ? { ...g, parentId } : g,
    );
  }
  function set(id: string, parentId?: string | null) {
    if (parentId === undefined) return;
    if (parentId === null) {
      db.prepare("DELETE FROM fork_group_parents WHERE groupId=?").run(id);
      return;
    }
    const chain = ancestors(list(), parentId);
    if (!chain.length) throw userError("srv_project_group_not_found");
    if (chain.some((g) => g.id === id))
      throw userError("srv_project_group_cycle");
    db.prepare("INSERT OR REPLACE INTO fork_group_parents VALUES (?,?)").run(
      id,
      parentId,
    );
  }
  function remove(id: string) {
    const parent = list().find((g) => g.id === id)?.parentId;
    if (parent)
      db.prepare(
        "UPDATE fork_group_parents SET parentId=? WHERE parentId=?",
      ).run(parent, id);
    db.prepare(
      "DELETE FROM fork_group_parents WHERE groupId=? OR parentId=?",
    ).run(id, id);
  }
  return { list, set, remove };
}
