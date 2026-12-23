import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { displayProjectOf, placeOf } from "../../../../chat-list";
import { t } from "../../../../i18n";
import { statusLabels, threadStatus } from "../../../../thread-status";
import { ThreadStatusGlyph } from "../../chat-list/ui/thread-status-icon";
import type { ProjectGroup } from "../../project-groups/contract";
import type { Folder } from "../../tree-data/contract";

type Status = ReturnType<typeof threadStatus>;
type Summary = Set<Status>;
const order = ["failed", "waiting", "working", "unread"] as const;

// Start from the sidebar's visibility-filtered threads, independent of which
// branches are mounted or limited by "Show all".
export function branchStatuses(
  threads: readonly PluginSidebarThread[],
  data: {
    folders: readonly Folder[];
    places: Record<string, string>;
    bindings: Record<string, string>;
    projectGroups: readonly (ProjectGroup & { parentId?: string | null })[];
    projectGroupMembers: Record<string, string>;
  },
  personalId?: string,
) {
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const groups = new Map(data.projectGroups.map((g) => [g.id, g]));
  const byId = new Map<string, Summary>();
  const all: Summary = new Set();
  function add(key: string, status: Status) {
    const values = byId.get(key) ?? new Set<Status>();
    if (values.has(status)) return false;
    values.add(status);
    byId.set(key, values);
    return true;
  }
  for (const chat of threads) {
    if (chat.isArchived || chat.isHidden) continue;
    const status = threadStatus(chat);
    if (status === "inactive") continue;
    all.add(status);
    const project =
      displayProjectOf(chat, data.folders, data.bindings, data.places) ??
      personalId ??
      "";
    let section = folders.get(placeOf(chat, data.bindings, data.places) ?? "");
    // The first occurrence already populated every ancestor. This also stops cycles.
    while (
      section &&
      section.projectId === project &&
      add("section:" + section.id, status)
    ) {
      section = folders.get(section.parentId ?? "");
    }
    if (!add("project:" + project, status)) continue;
    let group = groups.get(data.projectGroupMembers[project]);
    while (group && add("group:" + group.id, status))
      group = groups.get(group.parentId ?? "");
  }
  return {
    all,
    project: (id: string) => byId.get("project:" + id),
    section: (id: string) => byId.get("section:" + id),
    group: (id: string) => byId.get("group:" + id),
  };
}

export function CollapsedStatus({
  statuses,
}: {
  statuses?: ReadonlySet<Status>;
}) {
  if (!statuses?.size) return null;
  const active = order.filter((s) => statuses.has(s));
  const label = active.map((s) => t(statusLabels[s])).join(" · ");
  return (
    <span
      className="pf-collapsed-status"
      role="img"
      aria-label={label}
      title={label}
    >
      {active.map((status) => (
        <span
          key={status}
          className="pf-thread-trailing-status"
          data-status-icon={status}
        >
          <ThreadStatusGlyph status={status} />
        </span>
      ))}
    </span>
  );
}
