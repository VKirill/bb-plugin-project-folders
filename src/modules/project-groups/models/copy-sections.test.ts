import { expect, it, vi } from "vitest";
import type { Folder } from "../../tree-data/contract";
import { copySections, sectionBranches, sectionSources } from "./copy-sections";

function folder(
  id: string,
  projectId: string,
  parentId: string | null = null,
): Folder {
  return {
    id,
    name: id,
    projectId,
    parentId,
    hostId: "local",
    kind: "group",
    path: "@group/" + id,
  };
}

const roots = [folder("a", "a"), folder("b", "b")];
const target = { root: true, folder: { ...roots[1], hostId: "remote" } };

it("offers each source once across devices, excluding overlapping branches", () => {
  const sub = folder("sub", "b", "parent");
  const folders = [
    folder("Design", "a"),
    folder("parent", "b"),
    sub,
    folder("child", "b", "sub"),
    folder("leaf", "b", "child"),
    folder("sibling", "b", "parent"),
    folder("task", "b", "sibling"),
  ];
  const sources = sectionSources(
    [...roots, { ...roots[0], hostId: "other" }],
    folders,
    {
      root: false,
      folder: sub,
    },
  );
  expect(sources.map((source) => source.label)).toEqual([
    "a",
    "b / parent / sibling",
  ]);
  expect(
    sectionBranches(sources[1], folders).map((branch) => branch.folder.name),
  ).toEqual(["task"]);
  expect(sectionSources(roots, [], target)).toEqual([]);
});

it("copies in source order and can retry a partial copy without duplicating siblings", async () => {
  const folders = [
    { ...folder("Last", "a"), sort: 2 },
    { ...folder("First", "a"), sort: 1 },
    folder("Nested", "a", "First"),
  ];
  const branches = sectionBranches(
    sectionSources(roots, folders, target)[0],
    folders,
  );
  const added: Folder[] = [];
  const create = vi.fn(
    async ({
      name,
      folderId,
      projectId,
    }: {
      name: string;
      folderId: string | null;
      projectId: string;
    }) => {
      if (name === "Nested" && added.length === 1 && fail)
        throw new Error("offline");
      const result = { ...folder("new-" + name, projectId, folderId), name };
      added.push(result);
      return result;
    },
  );
  let fail = true;
  await expect(copySections(target, branches, folders, create)).rejects.toThrow(
    "offline",
  );
  expect(added.map((f) => f.name)).toEqual(["First"]);
  expect(create).toHaveBeenNthCalledWith(1, {
    projectId: "b",
    folderId: null,
    hostId: "remote",
    name: "First",
  });
  fail = false;
  expect(
    await copySections(target, branches, [...folders, ...added], create),
  ).toBe(2);
  expect(added.map((f) => [f.name, f.parentId])).toEqual([
    ["First", null],
    ["Nested", "new-First"],
    ["Last", null],
  ]);
  expect(
    await copySections(target, branches, [...folders, ...added], create),
  ).toBe(0);
  expect(create).toHaveBeenCalledTimes(4);
});

it("merges only same-name siblings under the selected destination group", async () => {
  const group = folder("target", "b");
  const folders = [
    folder("Review", "a"),
    folder("Tests", "a", "Review"),
    group,
    { ...folder("same", "b", "target"), name: " review " },
    folder("Tests", "b"),
  ];
  const dest = { folder: group, root: false };
  const branches = sectionBranches(
    sectionSources(roots, folders, dest)[0],
    folders,
  );
  const create = vi.fn(async () => folder("new", "b", "same"));
  expect(await copySections(dest, branches, folders, create)).toBe(1);
  expect(create).toHaveBeenCalledWith({
    projectId: "b",
    folderId: "same",
    name: "Tests",
  });
});
