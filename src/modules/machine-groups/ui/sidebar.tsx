import { Suspense, useState, type CSSProperties, type ReactNode } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import { lazyComponent } from "../../../shared/ui/lazy";
import {
  groupRootsByMachine,
  projectMachineScopes,
  type MachineInfo,
  type MachineProjectScope,
} from "../models/tree";
import { MachineHeading } from "./machine-heading";
import { useMachineAutoIcons } from "./use-machine-auto-icons";
import { useMachineItems } from "./machine-items";

const LazyMachineAppearanceDialog = lazyComponent(() =>
  import("../../machine-appearance/ui/machine-appearance").then((m) => ({
    default: m.MachineAppearanceDialog,
  })),
);

type Scope = MachineProjectScope<Folder, PluginSidebarThread>;

export function MachineSidebar(props: {
  roots: Folder[];
  machines: MachineInfo[];
  folders: Folder[];
  threads: readonly PluginSidebarThread[];
  bindings: Record<string, string>;
  places: Record<string, string>;
  childrenStyle: CSSProperties;
  isClosed: (id: string) => boolean;
  onToggle: (id: string, closed: boolean) => void;
  onConfigure: (hostId: string) => void;
  renderStatus?: (threads: readonly PluginSidebarThread[]) => ReactNode;
  renderProject: (root: Folder, scope: Scope, machineMatched?: boolean) => ReactNode;
  filtering?: boolean;
  searchNeedle?: string;
  empty?: ReactNode;
}) {
  const { prefs, items, isHidden, look, toggleHidden } = useMachineItems();
  const applyAutoIcon = useMachineAutoIcons(props.threads);
  const [styling, setStyling] = useState<{
    hostId: string;
    name: string;
  } | null>(null);
  const copies = new Map<string, Folder[]>();
  for (const root of props.roots) {
    const group = copies.get(root.projectId);
    if (group) group.push(root);
    else copies.set(root.projectId, [root]);
  }
  const projects = new Map<string, Map<string, Scope>>();
  for (const [projectId, projectRoots] of copies) {
    projects.set(
      projectId,
      projectMachineScopes({ ...props, projectId, projectRoots }),
    );
  }

  const renderedMachines = groupRootsByMachine(
    props.roots,
    props.machines,
    prefs.view.machineOrder,
  )
    .map((machine) => {
      const hidden = isHidden(machine.id);
      if (hidden && !prefs.view.showHidden) return null;
      const key = "machine:" + machine.id;
      const closed = !props.filtering && props.isClosed(key);
      const machineMatched = Boolean(
        props.searchNeedle &&
          machine.name.toLowerCase().includes(props.searchNeedle),
      );
      const roots = machine.roots.flatMap((root) => {
        const scope = projects.get(root.projectId)?.get(machine.id);
        return scope ? [{ root, scope }] : [];
      });
      const renderedProjects = closed
        ? []
        : roots
            .map(({ root, scope }) =>
              props.renderProject(root, scope, machineMatched),
            )
            .filter(Boolean);
      if (props.filtering && renderedProjects.length === 0) return null;
      const unread =
        prefs.chatList.boldUnread &&
        roots.some(({ scope }) =>
          scope.threads.some((t) => !t.isArchived && !!t.isUnread),
        );

      return (
        <div
          className={"pf-machine" + (hidden ? " pf-hidden" : "")}
          key={key}
          data-machine-id={machine.id}
        >
          <MachineHeading
            name={machine.name}
            connected={machine.connected}
            closed={closed}
            statusIcons={closed && props.renderStatus?.(roots.flatMap(({ scope }) => scope.threads))}
            unread={unread}
            hidden={hidden}
            look={applyAutoIcon(machine.id, look(machine.id), prefs, items)}
            onToggle={() => !props.filtering && props.onToggle(key, closed)}
            onStyle={() =>
              setStyling({ hostId: machine.id, name: machine.name })
            }
            onConfigure={() => props.onConfigure(machine.id)}
            onToggleHidden={() => toggleHidden(machine.id)}
          />
          {!closed && (
            <div className="pf-children" style={props.childrenStyle}>
              {renderedProjects}
            </div>
          )}
        </div>
      );
    })
    .filter(Boolean);

  return (
    <>
      {props.filtering && renderedMachines.length === 0 && props.empty
        ? props.empty
        : renderedMachines}
      {styling && (
        <Suspense fallback={null}>
          <LazyMachineAppearanceDialog
            target={styling}
            onClose={() => setStyling(null)}
          />
        </Suspense>
      )}
    </>
  );
}
