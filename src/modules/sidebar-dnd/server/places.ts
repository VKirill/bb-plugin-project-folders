import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type Database from "better-sqlite3";
import { userError } from "../../../../user-error";
import type { SidebarPlace } from "../../tree-data/contract";

type Placement = SidebarPlace & { threadId: string };

export function createSidebarPlaces(bb: BbPluginApi, db: Database.Database) {
  const remove = db.prepare("DELETE FROM sidebar_places WHERE threadId=?");
  const upsert = db.prepare(
    "INSERT OR REPLACE INTO sidebar_places (threadId, kind, id) VALUES (?, ?, ?)",
  );
  const clear = (threadId: string) => remove.run(threadId).changes > 0;
  const write = db.transaction((ids: string[], target: SidebarPlace | null) => {
    for (const id of ids) {
      if (target) upsert.run(id, target.kind, target.id);
      else clear(id);
    }
  });

  async function set(threadIds: string[], target: SidebarPlace | null) {
    const ids = [...new Set(threadIds)];
    for (let i = 0; i < ids.length; i += 16) {
      await Promise.all(
        ids.slice(i, i + 16).map(async (threadId) => {
          const thread = await bb.sdk.threads.get({ threadId });
          if (thread.id !== threadId || thread.deletedAt != null)
            throw userError("bb_not_found");
        }),
      );
    }
    if (target?.kind === "group") {
      if (!db.prepare("SELECT 1 FROM project_groups WHERE id=?").get(target.id))
        throw userError("srv_project_group_not_found");
    } else if (target) {
      const projects = await bb.sdk.projects.list();
      const folder =
        target.kind === "folder"
          ? (db
              .prepare("SELECT projectId FROM folders WHERE id=?")
              .get(target.id) as { projectId: string } | undefined)
          : undefined;
      if (target.kind === "folder" && !folder)
        throw userError("srv_section_not_found");
      if (!projects.some((p) => p.id === (folder?.projectId ?? target.id)))
        throw userError("srv_project_not_found");
    }
    write(ids, target);
  }

  function list(): Record<string, SidebarPlace> {
    const rows = db
      .prepare("SELECT threadId, kind, id FROM sidebar_places")
      .all() as Placement[];
    return Object.fromEntries(
      rows.map(({ threadId, kind, id }) => [threadId, { kind, id }]),
    );
  }

  function preparePrune() {
    const rows = db
      .prepare(
        `
      SELECT DISTINCT s.kind, s.id,
        CASE WHEN s.kind = 'folder' THEN f.projectId ELSE s.id END AS projectId
      FROM sidebar_places s
      LEFT JOIN folders f ON s.kind = 'folder' AND f.id = s.id
      WHERE s.kind <> 'group'
    `,
      )
      .all() as (SidebarPlace & { projectId: string | null })[];
    return (projects: readonly { id: string }[]) => {
      if (!rows.length) return false;
      const known = new Set(projects.map((p) => p.id));
      const stale = rows.filter((r) => !r.projectId || !known.has(r.projectId));
      if (!stale.length) return false;
      return db.transaction(() => {
        const drop = db.prepare(
          "DELETE FROM sidebar_places WHERE kind=? AND id=?",
        );
        let removed = 0;
        for (const row of stale) removed += drop.run(row.kind, row.id).changes;
        return removed > 0;
      })();
    };
  }

  return { set, list, preparePrune, clear };
}
