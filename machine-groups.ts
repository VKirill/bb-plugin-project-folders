import { placeOf, type ChatThread } from "./chat-list";

export type MachineInfo = {
  id: string;
  name: string;
  connected: boolean;
};

export type MachineRoot = {
  id: string;
  projectId: string;
  hostId: string;
  name: string;
};

export type MachineFolder = {
  id: string;
  projectId: string;
  hostId: string;
  parentId: string | null;
  kind?: string;
};

export type MachineThread = ChatThread & {
  host?: { id: string; name?: string } | null;
};

export type MachineGroup<TRoot extends MachineRoot> = {
  id: string;
  name: string;
  connected: boolean;
  roots: TRoot[];
};

/**
 * Group visible project roots by their device (`hostId`).
 * Connected machines come first (preserving BB's machine order within each
 * bucket), and projects keep their saved order inside each machine.
 */
/** Order machines by manual `machineOrder` first, then connected before offline. */
export function orderMachines(
  machines: readonly MachineInfo[],
  machineOrder: readonly string[] = [],
): MachineInfo[] {
  const rank = new Map(machineOrder.map((id, index) => [id, index]));
  return [...machines]
    .map((m, index) => ({ m, index }))
    .sort((a, b) => {
      const ra = rank.get(a.m.id);
      const rb = rank.get(b.m.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      if (a.m.connected !== b.m.connected) return a.m.connected ? -1 : 1;
      return a.index - b.index;
    })
    .map((x) => x.m);
}

export function groupRootsByMachine<TRoot extends MachineRoot>(
  roots: readonly TRoot[],
  machines: readonly MachineInfo[],
  machineOrder: readonly string[] = [],
): MachineGroup<TRoot>[] {
  const byHost = new Map<string, TRoot[]>();
  for (const root of roots) {
    const bucket = byHost.get(root.hostId);
    if (bucket) bucket.push(root);
    else byHost.set(root.hostId, [root]);
  }
  if (!byHost.size) return [];

  const groups: MachineGroup<TRoot>[] = [];
  const seen = new Set<string>();
  const orderedMachines = orderMachines(machines, machineOrder);
  for (const machine of orderedMachines) {
    const machineRoots = byHost.get(machine.id);
    if (!machineRoots?.length || seen.has(machine.id)) continue;
    seen.add(machine.id);
    groups.push({
      id: machine.id,
      name: machine.name,
      connected: machine.connected,
      roots: machineRoots,
    });
  }
  for (const [hostId, machineRoots] of byHost) {
    if (seen.has(hostId)) continue;
    groups.push({
      id: hostId,
      name: hostId,
      connected: false,
      roots: machineRoots,
    });
  }
  return groups;
}

/**
 * Resolve which project root copy owns a real section. A section nested inside
 * another real section stays under its parent's owning copy so nested trees are
 * never split apart; top-level sections (and sections inside groups) belong to
 * their own host copy, falling back to the primary copy.
 */
function folderOwnerHost(
  folder: MachineFolder,
  folderById: ReadonlyMap<string, MachineFolder>,
  rootHostIds: ReadonlySet<string>,
  primaryHostId: string,
): string {
  let owner: MachineFolder = folder;
  const visited = new Set<string>([folder.id]);
  let parentId = folder.parentId;
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = folderById.get(parentId);
    if (!parent) break;
    if (parent.kind !== "group") owner = parent;
    parentId = parent.parentId;
  }
  return rootHostIds.has(owner.hostId) ? owner.hostId : primaryHostId;
}

/**
 * Sections and groups belonging to one machine copy of a project.
 * Single-copy projects keep every section and group untouched.
 */
export function foldersForProjectHost<TFolder extends MachineFolder>(params: {
  projectId: string;
  hostId: string;
  projectRoots: readonly MachineRoot[];
  folders: readonly TFolder[];
}): TFolder[] {
  const { projectId, hostId, projectRoots, folders } = params;
  const projectFolders = folders.filter((f) => f.projectId === projectId);
  if (projectRoots.length <= 1) return projectFolders;

  const rootHostIds = new Set(projectRoots.map((r) => r.hostId));
  const primaryHostId = projectRoots[0]!.hostId;
  const folderById = new Map(projectFolders.map((f) => [f.id, f]));

  const included = new Set<string>();
  const groupsWithAnySection = new Set<string>();

  for (const f of projectFolders) {
    if (f.kind === "group") continue;
    const owner = folderOwnerHost(f, folderById, rootHostIds, primaryHostId);
    // Mark ancestor groups that hold any real section (on any machine).
    const seen = new Set<string>();
    for (let pid = f.parentId; pid && !seen.has(pid); ) {
      seen.add(pid);
      const p = folderById.get(pid);
      if (!p) break;
      if (p.kind === "group") groupsWithAnySection.add(p.id);
      pid = p.parentId;
    }
    if (owner !== hostId) continue;
    included.add(f.id);
    // Pull in every ancestor group leading to this section.
    const ancSeen = new Set<string>();
    for (let pid = f.parentId; pid && !ancSeen.has(pid); ) {
      ancSeen.add(pid);
      const p = folderById.get(pid);
      if (!p) break;
      if (p.kind === "group") included.add(p.id);
      pid = p.parentId;
    }
  }

  // Empty groups (no real sections anywhere) stay with their own host copy.
  for (const f of projectFolders) {
    if (f.kind !== "group" || groupsWithAnySection.has(f.id)) continue;
    const owner = rootHostIds.has(f.hostId) ? f.hostId : primaryHostId;
    if (owner !== hostId) continue;
    included.add(f.id);
    const ancSeen = new Set<string>();
    for (let pid = f.parentId; pid && !ancSeen.has(pid); ) {
      ancSeen.add(pid);
      const p = folderById.get(pid);
      if (!p) break;
      if (p.kind === "group") included.add(p.id);
      pid = p.parentId;
    }
  }

  return projectFolders.filter((f) => included.has(f.id));
}

/**
 * Threads belonging to one machine copy of a project. Every thread of a
 * multi-machine project is assigned to exactly one machine copy: threads in a
 * real section stay with that section's owning machine; root and group threads
 * match `thread.host.id` (falling back to the primary copy).
 */
export function threadsForProjectHost<TThread extends MachineThread>(params: {
  projectId: string;
  hostId: string;
  projectRoots: readonly MachineRoot[];
  folders: readonly MachineFolder[];
  bindings: Record<string, string>;
  places?: Record<string, string>;
  threads: readonly TThread[];
}): TThread[] {
  const { projectId, hostId, projectRoots, folders, bindings, places, threads } =
    params;
  const projectThreads = threads.filter((t) => t.projectId === projectId);
  if (projectRoots.length <= 1) return projectThreads;

  const rootHostIds = new Set(projectRoots.map((r) => r.hostId));
  const primaryHostId = projectRoots[0]!.hostId;
  const folderById = new Map(
    folders.filter((f) => f.projectId === projectId).map((f) => [f.id, f]),
  );

  return projectThreads.filter((t) => {
    const placedId = placeOf(t, bindings, places);
    if (placedId) {
      const folder = folderById.get(placedId);
      if (folder && folder.kind !== "group") {
        return (
          folderOwnerHost(folder, folderById, rootHostIds, primaryHostId) ===
          hostId
        );
      }
    }
    const threadHost = t.host?.id;
    const owner =
      threadHost && rootHostIds.has(threadHost) ? threadHost : primaryHostId;
    return owner === hostId;
  });
}
