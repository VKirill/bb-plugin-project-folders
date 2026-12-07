export interface NativeBbSection {
  id: string;
  name: string;
  createdAt?: number;
}

export interface NativeBbThread {
  id: string;
  projectId: string;
  sectionId: string | null;
  parentThreadId?: string | null;
  environmentId?: string | null;
}

export interface ExistingFolderNode {
  id: string;
  projectId: string;
  hostId: string;
  parentId: string | null;
  name: string;
  sort: number;
  kind?: "folder" | "group";
}

export interface ProjectRootRef {
  projectId: string;
  hostId: string;
}

export interface ImportedSectionLink {
  bbSectionId: string;
  projectId: string;
  folderId: string;
}

export interface PlannedGroup {
  id: string;
  projectId: string;
  hostId: string;
  parentId: null;
  name: string;
  path: string;
  kind: "group";
  sort: number;
}

export interface PlannedThreadPlace {
  threadId: string;
  projectId: string;
  folderId: string;
}

export interface PlannedThreadImport {
  threadId: string;
  bbSectionId: string;
}

export interface NativeSectionImportPlan {
  newGroups: PlannedGroup[];
  newSectionLinks: ImportedSectionLink[];
  newThreadPlaces: PlannedThreadPlace[];
  newThreadImports: PlannedThreadImport[];
}

export interface PlanNativeSectionImportInput {
  nativeSections: readonly NativeBbSection[];
  threads: readonly NativeBbThread[];
  existingFolders: readonly ExistingFolderNode[];
  projectRoots: readonly ProjectRootRef[];
  existingBindings: Readonly<Record<string, string>>;
  existingPlaces: Readonly<Record<string, string>>;
  existingSectionLinks: readonly ImportedSectionLink[];
  existingThreadImports: ReadonlyMap<string, string>;
  nextId: () => string;
}

const sectionProjectKey = (bbSectionId: string, projectId: string) =>
  `${bbSectionId}\0${projectId}`;

const normalizedName = (name: string) => name.trim().toLowerCase();

/**
 * Resolves whether a thread is a root in its project's visible chat tree.
 * Matches BB's built-in thread-list behavior: a child thread whose live parent
 * sits in the same project travels with that parent via `followParentPlaces`,
 * rather than being pinned separately into `thread_places`.
 */
function hasLiveParentInSameProject(
  thread: NativeBbThread,
  threadById: ReadonlyMap<string, NativeBbThread>,
): boolean {
  const parentId = thread.parentThreadId;
  if (!parentId || parentId === thread.id) return false;
  const parent = threadById.get(parentId);
  if (!parent || parent.projectId !== thread.projectId) return false;
  // Detect cycles: if walking up returns to `thread`, treat the earliest-seen
  // node in the cycle as a root only if it has no outside parent.
  const visited = new Set<string>([thread.id]);
  let cur: NativeBbThread | undefined = parent;
  while (cur) {
    if (visited.has(cur.id)) {
      // Cycle: let only the lexicographically smallest id act as root.
      let minId = thread.id;
      for (const id of visited) if (id < minId) minId = id;
      return thread.id !== minId;
    }
    visited.add(cur.id);
    const nextParentId = cur.parentThreadId;
    if (!nextParentId) return true;
    const next = threadById.get(nextParentId);
    if (!next || next.projectId !== thread.projectId) return true;
    cur = next;
  }
  return true;
}

/**
 * Computes a non-destructive, idempotent import plan that mirrors a user's
 * pre-existing native BB thread sections (`bb thread section`) as folderless
 * groups inside each project.
 *
 * Guarantees:
 * - Never mutates or deletes native BB sections.
 * - Never recreates an imported group the user later deleted.
 * - Never overwrites an existing manual `thread_places` entry or real folder
 *   environment binding.
 * - Never drags back a chat the user already moved out after import.
 * - Never creates empty ghost groups when every thread in a section is already
 *   placed or bound elsewhere.
 */
export function planNativeSectionImport(
  input: PlanNativeSectionImportInput,
): NativeSectionImportPlan {
  const empty: NativeSectionImportPlan = {
    newGroups: [],
    newSectionLinks: [],
    newThreadPlaces: [],
    newThreadImports: [],
  };
  if (!input.nativeSections.length || !input.threads.length) return empty;

  const sortedSections = [...input.nativeSections].sort(
    (a, b) =>
      (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
  const sectionById = new Map(sortedSections.map((s) => [s.id, s]));
  const threadById = new Map(input.threads.map((t) => [t.id, t]));

  // Bucket root threads by (projectId -> bbSectionId -> threads[]).
  const buckets = new Map<string, Map<string, NativeBbThread[]>>();
  for (const thread of input.threads) {
    if (!thread.sectionId || !sectionById.has(thread.sectionId)) continue;
    if (hasLiveParentInSameProject(thread, threadById)) continue;
    let bySection = buckets.get(thread.projectId);
    if (!bySection) {
      bySection = new Map();
      buckets.set(thread.projectId, bySection);
    }
    const list = bySection.get(thread.sectionId);
    if (list) list.push(thread);
    else bySection.set(thread.sectionId, [thread]);
  }
  if (!buckets.size) return empty;

  const existingFolderById = new Map(
    input.existingFolders.map((f) => [f.id, f]),
  );
  const linkByKey = new Map(
    input.existingSectionLinks.map((l) => [
      sectionProjectKey(l.bbSectionId, l.projectId),
      l.folderId,
    ]),
  );
  const rootHostByProject = new Map<string, string>();
  for (const root of input.projectRoots)
    if (!rootHostByProject.has(root.projectId))
      rootHostByProject.set(root.projectId, root.hostId);

  const maxSortByProject = new Map<string, number>();
  for (const folder of input.existingFolders) {
    if (folder.parentId !== null) continue;
    const prev = maxSortByProject.get(folder.projectId) ?? -1;
    if (folder.sort > prev) maxSortByProject.set(folder.projectId, folder.sort);
  }

  // Track which top-level folders have already been claimed by a BB section in
  // the same project so two distinct BB sections never merge into one group by
  // accident if names collide after trimming.
  const claimedFolderIds = new Set<string>(
    input.existingSectionLinks.map((l) => l.folderId),
  );

  const newGroups: PlannedGroup[] = [];
  const newSectionLinks: ImportedSectionLink[] = [];
  const newThreadPlaces: PlannedThreadPlace[] = [];
  const newThreadImports: PlannedThreadImport[] = [];

  for (const [projectId, bySection] of buckets) {
    // Process sections in BB creation order so new groups keep deterministic sort.
    for (const section of sortedSections) {
      const sectionThreads = bySection.get(section.id);
      if (!sectionThreads?.length) continue;

      const eligibleForFiling: NativeBbThread[] = [];
      const markSeenOnly: NativeBbThread[] = [];
      for (const thread of sectionThreads) {
        if (input.existingThreadImports.get(thread.id) === section.id) continue;
        const hasManualPlace = input.existingPlaces[thread.id] !== undefined;
        const hasFolderBinding = !!(
          thread.environmentId && input.existingBindings[thread.environmentId]
        );
        if (hasManualPlace || hasFolderBinding) markSeenOnly.push(thread);
        else eligibleForFiling.push(thread);
      }

      for (const thread of markSeenOnly)
        newThreadImports.push({ threadId: thread.id, bbSectionId: section.id });

      if (!eligibleForFiling.length) continue;

      const key = sectionProjectKey(section.id, projectId);
      let targetFolderId: string | null = null;
      if (linkByKey.has(key)) {
        const linkedId = linkByKey.get(key)!;
        // Respect user deletion: if the previously imported group is gone, do
        // not recreate it; only record the threads as seen.
        targetFolderId = existingFolderById.has(linkedId) ? linkedId : null;
      } else {
        const wantName = normalizedName(section.name);
        const reusable = input.existingFolders.find(
          (f) =>
            f.projectId === projectId &&
            f.parentId === null &&
            !claimedFolderIds.has(f.id) &&
            normalizedName(f.name) === wantName,
        );
        if (reusable) {
          targetFolderId = reusable.id;
          claimedFolderIds.add(reusable.id);
          linkByKey.set(key, reusable.id);
          newSectionLinks.push({
            bbSectionId: section.id,
            projectId,
            folderId: reusable.id,
          });
        } else {
          const id = input.nextId();
          const sort = (maxSortByProject.get(projectId) ?? -1) + 1;
          maxSortByProject.set(projectId, sort);
          const group: PlannedGroup = {
            id,
            projectId,
            hostId: rootHostByProject.get(projectId) ?? "",
            parentId: null,
            name: section.name,
            path: `@group/${id}`,
            kind: "group",
            sort,
          };
          newGroups.push(group);
          claimedFolderIds.add(id);
          linkByKey.set(key, id);
          newSectionLinks.push({
            bbSectionId: section.id,
            projectId,
            folderId: id,
          });
          targetFolderId = id;
        }
      }

      for (const thread of eligibleForFiling) {
        if (targetFolderId !== null)
          newThreadPlaces.push({
            threadId: thread.id,
            projectId: thread.projectId,
            folderId: targetFolderId,
          });
        newThreadImports.push({
          threadId: thread.id,
          bbSectionId: section.id,
        });
      }
    }
  }

  return {
    newGroups,
    newSectionLinks,
    newThreadPlaces,
    newThreadImports,
  };
}
