import type { ExistingFolderNode } from "./import-plan";

const normalized = (value: string) => value.trim().toLowerCase();

/**
 * Builds the human-readable breadcrumb path of a folder or group inside its
 * project (e.g. "Backend / Auth"), safe against malformed parent cycles.
 */
export function buildFolderBreadcrumb(
  folderId: string,
  allFolders: readonly Pick<ExistingFolderNode, "id" | "parentId" | "name">[],
): string {
  const byId = new Map(allFolders.map((f) => [f.id, f]));
  const parts: string[] = [];
  const visited = new Set<string>();
  for (
    let cur = byId.get(folderId);
    cur && !visited.has(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  ) {
    visited.add(cur.id);
    const label = cur.name.trim();
    if (label) parts.unshift(label);
  }
  return parts.join(" / ");
}

/**
 * Returns `folderId` followed by all of its descendants in parent-before-child
 * order, safe against parent cycles.
 */
export function collectSubtreeFolderIds(
  folderId: string,
  allFolders: readonly Pick<ExistingFolderNode, "id" | "parentId">[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const queue = [folderId];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    for (const f of allFolders) {
      if (f.parentId === id && !seen.has(f.id)) queue.push(f.id);
    }
  }
  return out;
}

/**
 * Picks a globally unique name for BB's `thread_sections` table (which has a
 * unique index on `name`). Prefers the plain breadcrumb ("Backend" or
 * "Backend / Auth"), falls back to "<Project> / <Breadcrumb>" on collision,
 * and adds a numeric suffix only if that collides too.
 */
export function pickUniqueNativeSectionName(params: {
  breadcrumb: string;
  projectName?: string | null;
  takenNames: ReadonlySet<string>;
}): string {
  const base = params.breadcrumb.trim() || "Section";
  if (!params.takenNames.has(normalized(base))) return base;

  const project = params.projectName?.trim() ?? "";
  const scoped = project ? `${project} / ${base}` : base;
  if (!params.takenNames.has(normalized(scoped))) return scoped;

  for (let i = 2; i < 1000; i++) {
    const candidate = `${scoped} (${i})`;
    if (!params.takenNames.has(normalized(candidate))) return candidate;
  }
  return `${scoped} (${Date.now()})`;
}
