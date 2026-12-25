import { expect, it } from "vitest";
import Database from "better-sqlite3";
import { createProjectGroupsRepo } from "./server";
import {
  groupOptions,
  inheritedStyles,
  nestedGroups,
} from "./models/hierarchy";
import { projectGroupKey } from "../../../preferences";

it("moves subtrees atomically and promotes children on delete", () => {
  const db = new Database(":memory:");
  db.exec(
    "CREATE TABLE project_groups(id TEXT PRIMARY KEY,name TEXT,sort INTEGER); CREATE TABLE project_group_members(projectId TEXT PRIMARY KEY,groupId TEXT); CREATE TABLE fork_group_parents(groupId TEXT PRIMARY KEY,parentId TEXT NOT NULL); CREATE TABLE item_styles(key TEXT PRIMARY KEY)",
  );
  const r = createProjectGroupsRepo(db);
  const a = r.createGroup("a"),
    b = r.createGroup("b", a.id),
    c = r.createGroup("c", b.id);
  expect(() => r.renameGroup(a.id, "bad", c.id)).toThrow();
  expect(() => r.createGroup("bad", "missing")).toThrow();
  expect(r.listGroups()).toEqual([a, b, c]);
  expect(groupOptions(r.listGroups(), b.id)).toEqual([a]);
  expect(
    nestedGroups(r.listGroups().map((group) => ({ group })))[0]?.nested[0]
      ?.nested[0]?.group,
  ).toEqual(c);
  const styles = inheritedStyles(r.listGroups(), {
    [projectGroupKey(a.id)]: { hidden: true, notifications: "muted" },
  });
  expect(styles[projectGroupKey(c.id)]).toMatchObject({
    hidden: true,
    notifications: "muted",
  });
  r.assignProject("p", c.id);
  expect(r.deleteGroup(b.id)).toEqual(["p"]);
  expect(r.listGroups()[1]?.parentId).toBe(a.id);
  expect(r.listMembers()).toEqual({ p: c.id });
  r.renameGroup(c.id, "c", null);
  expect(r.listGroups()[1]?.parentId).toBeUndefined();
  db.close();
});
