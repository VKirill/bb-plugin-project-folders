import {
  buildFolderBreadcrumb,
  collectSubtreeFolderIds,
} from "../../bb-sections/models/mirror-plan";
import type { Folder } from "../../tree-data/contract";

export type CopyTarget = { folder: Folder; root: boolean };
type Source = { projectId: string; parentId: string | null; label: string };
type Branch = { folder: Folder; children: Branch[] };

export function sectionSources(
  roots: readonly Folder[],
  folders: readonly Folder[],
  target: CopyTarget,
): Source[] {
  const sources: Source[] = [];
  const parents = new Set(folders.map((f) => f.parentId));
  const seen = new Set<string>();
  const byId = new Map(folders.map((f) => [f.id, f]));
  // Within a project only offer disjoint branches, never an ancestor of the target.
  const excluded = new Set<string>();
  let current = target.root ? undefined : target.folder;
  while (current && !excluded.has(current.id)) {
    excluded.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  if (!target.root) {
    for (const id of collectSubtreeFolderIds(target.folder.id, folders))
      excluded.add(id);
  }
  for (const root of roots) {
    if (seen.has(root.projectId)) continue;
    seen.add(root.projectId);
    const sameProject = root.projectId === target.folder.projectId;
    if (sameProject && target.root) continue;
    const project = folders.filter((f) => f.projectId === root.projectId);
    if (!sameProject && project.some((f) => !f.parentId))
      sources.push({
        projectId: root.projectId,
        parentId: null,
        label: root.name,
      });
    for (const f of project) {
      if (!parents.has(f.id) || excluded.has(f.id)) continue;
      sources.push({
        projectId: root.projectId,
        parentId: f.id,
        label: root.name + " / " + buildFolderBreadcrumb(f.id, project),
      });
    }
  }
  return sources;
}

export function sectionBranches(
  source: Source,
  folders: readonly Folder[],
): Branch[] {
  const children = new Map<string | null, Folder[]>();
  for (const f of folders) {
    if (f.projectId !== source.projectId) continue;
    const siblings = children.get(f.parentId) ?? [];
    siblings.push(f);
    children.set(f.parentId, siblings);
  }
  const seen = new Set<string | null>([source.parentId]);
  const visit = (id: string | null): Branch[] =>
    (children.get(id) ?? [])
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
      .flatMap((f) => {
        if (seen.has(f.id)) return [];
        seen.add(f.id);
        return [{ folder: f, children: visit(f.id) }];
      });
  return visit(source.parentId);
}

type CreateGroup = (input: {
  projectId: string;
  folderId: string | null;
  hostId?: string;
  name: string;
}) => Promise<Folder>;

/** Reuse matching siblings, including groups from an earlier partial copy. */
export async function copySections(
  target: CopyTarget,
  branches: readonly Branch[],
  folders: readonly Folder[],
  createGroup: CreateGroup,
): Promise<number> {
  const { projectId, hostId } = target.folder;
  const existing = folders.filter((f) => f.projectId === projectId);
  let count = 0;
  const copy = async (rows: readonly Branch[], parentId: string | null) => {
    for (const { folder, children } of rows) {
      const name = folder.name.trim();
      let match = existing.find(
        (f) =>
          f.parentId === parentId &&
          f.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (!match) {
        match = await createGroup({
          projectId,
          folderId: parentId,
          ...(parentId === null ? { hostId } : {}),
          name,
        });
        existing.push(match);
        count++;
      }
      await copy(children, match.id);
    }
  };
  await copy(branches, target.root ? null : target.folder.id);
  return count;
}
