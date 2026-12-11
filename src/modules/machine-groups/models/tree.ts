import { displayProjectOf, placeOf, type ChatThread } from "../../../../chat-list";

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

/** Order machines by manual order first, then connected before offline. */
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

export type MachineProjectScope<TFolder, TThread> = {
  folders: TFolder[];
  threads: TThread[];
};

/** Each rendered group includes its ancestry and each chat appears exactly once. */
export function projectMachineScopes<
  TFolder extends MachineFolder,
  TThread extends MachineThread,
>(params: {
  projectId: string;
  projectRoots: readonly MachineRoot[];
  folders: readonly TFolder[];
  bindings: Record<string, string>;
  places?: Record<string, string>;
  threads: readonly TThread[];
}): Map<string, MachineProjectScope<TFolder, TThread>> {
  const { projectId, projectRoots, folders, bindings, places, threads } =
    params;
  const byHost = new Map<string, MachineProjectScope<TFolder, TThread>>();
  const primaryHostId = projectRoots[0]?.hostId;
  if (!primaryHostId) return byHost;
  for (const root of projectRoots)
    byHost.set(root.hostId, { folders: [], threads: [] });
  const projectFolders = folders.filter((f) => f.projectId === projectId);
  const projectThreads = threads.filter(
    (t) =>
      (displayProjectOf(t, folders, bindings, places) || "") === projectId,
  );
  if (byHost.size === 1) {
    byHost.set(primaryHostId, {
      folders: projectFolders,
      threads: projectThreads,
    });
    return byHost;
  }

  const rootHostIds = new Set(byHost.keys());
  const folderById = new Map(projectFolders.map((f) => [f.id, f]));
  const owner = (f: MachineFolder) =>
    folderOwnerHost(f, folderById, rootHostIds, primaryHostId);
  const membership = new Map<string, Set<string>>();
  const include = (folder: MachineFolder, hostId: string) => {
    const seen = new Set<string>();
    for (let f: MachineFolder | undefined = folder; f && !seen.has(f.id);) {
      seen.add(f.id);
      const hosts = membership.get(f.id) ?? new Set<string>();
      hosts.add(hostId);
      membership.set(f.id, hosts);
      f = f.parentId ? folderById.get(f.parentId) : undefined;
    }
  };

  for (const f of projectFolders) {
    if (f.kind !== "group") include(f, owner(f));
  }
  // Snapshot emptiness before including empty child groups into their ancestors.
  for (const f of projectFolders.filter((f) => !membership.has(f.id))) {
    include(f, owner(f));
  }

  for (const f of projectFolders) {
    for (const hostId of membership.get(f.id) ?? []) {
      byHost.get(hostId)?.folders.push(f);
    }
  }
  for (const t of projectThreads) {
    const place = placeOf(t, bindings, places);
    const folder = place ? folderById.get(place) : undefined;
    const available = folder ? membership.get(folder.id) : undefined;
    const threadHost = t.host?.id;
    let hostId =
      threadHost && rootHostIds.has(threadHost) ? threadHost : primaryHostId;
    if (folder && available && !available.has(hostId)) {
      const preferred = owner(folder);
      hostId = available.has(preferred)
        ? preferred
        : (available.values().next().value ?? hostId);
    }
    byHost.get(hostId)?.threads.push(t);
  }
  return byHost;
}

/** Root placements have no device override: they follow the chat's own host. */
export function rootHostForThread(
  thread: MachineThread,
  projectHosts: readonly MachineRoot[],
): string | undefined {
  const hostId = thread.host?.id;
  return (
    projectHosts.find((root) => root.hostId === hostId)?.hostId ??
    projectHosts[0]?.hostId
  );
}
