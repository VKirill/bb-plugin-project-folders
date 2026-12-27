import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { followParentPlaces } from "../../../../chat-list";
import type { SidebarPlace } from "../../tree-data/contract";
import type { useTreeWithThreads } from "../../tree-data";

type Tree = ReturnType<typeof useTreeWithThreads>["data"];

export function projectSidebarThreads(
  source: readonly PluginSidebarThread[],
  projects: readonly { id: string }[],
  data: Tree,
  targets: Record<string, SidebarPlace>,
  groupByMachine: boolean,
) {
  const projectIds = new Set([
    ...projects.map((p) => p.id),
    ...data.roots.map((root) => root.projectId),
  ]);
  const folderProjects = new Map(data.folders.map((f) => [f.id, f.projectId]));
  const members = { ...data.projectGroupMembers };
  const groups = new Set<string>();
  if (!groupByMachine) {
    for (const group of data.projectGroups) {
      groups.add(group.id);
      members[`pg:${group.id}`] = group.id;
    }
  }
  const owners: Record<string, string> = {};
  for (const id of Object.keys(data.filed)) owners[id] = "";
  for (const id of Object.keys(targets)) owners[id] = id;
  const inherited = followParentPlaces(source, owners);
  const places = { ...data.places };
  const projected = new Map<string, SidebarPlace>();
  const threads = source.map((thread) => {
    const target = targets[inherited[thread.id] ?? ""];
    if (!target) return thread;
    let projectId: string;
    if (target.kind === "group") {
      if (!groups.has(target.id)) return thread;
      projectId = `pg:${target.id}`;
    } else {
      const id =
        target.kind === "folder" ? folderProjects.get(target.id) : target.id;
      if (!id || !projectIds.has(id)) return thread;
      projectId = id;
    }
    places[thread.id] = target.kind === "folder" ? target.id : "";
    projected.set(thread.id, target);
    return projectId === thread.projectId ? thread : { ...thread, projectId };
  });
  return {
    threads,
    projected,
    data: {
      ...data,
      places,
      projectGroupMembers: members,
      sidebarPlaces: targets,
    },
  };
}
