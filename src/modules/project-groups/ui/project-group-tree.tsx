import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { ItemStyles } from "../../../../preferences";
import type { ProjectGroup } from "../contract";
import { nestedGroups, type NestedProjectGroup } from "../models/hierarchy";
import {
  isProjectGroupHidden,
  type ProjectGroupBucket,
} from "../models/grouping";

export interface ProjectGroupTreeBranchContext<
  TRoot extends { projectId: string },
> {
  readonly branch: NestedProjectGroup<ProjectGroupBucket<TRoot>>;
  readonly group: ProjectGroup;
  readonly roots: readonly TRoot[];
  readonly index: number;
  readonly siblings: readonly NestedProjectGroup<ProjectGroupBucket<TRoot>>[];
  readonly depth: number;
  readonly hidden: boolean;
  readonly closed: boolean;
  readonly childGroups: readonly ReactNode[];
  readonly renderedRoots: readonly ReactNode[];
  readonly renderedChats: ReactNode;
}

export interface ProjectGroupTreeProjectContext {
  readonly group: ProjectGroup;
  readonly depth: number;
}

export interface ProjectGroupTreeProps<TRoot extends { projectId: string }> {
  readonly entries: readonly ProjectGroupBucket<TRoot>[];
  readonly items: ItemStyles;
  readonly showHidden: boolean;
  readonly isClosed: (group: ProjectGroup) => boolean;
  readonly childrenClassName?: string;
  readonly childrenStyle?: CSSProperties;
  readonly empty?: ReactNode;
  readonly keepBranch?: (
    context: ProjectGroupTreeBranchContext<TRoot>,
  ) => boolean;
  readonly renderHeading: (
    context: ProjectGroupTreeBranchContext<TRoot>,
  ) => ReactNode;
  readonly renderChats?: (group: ProjectGroup) => ReactNode;
  readonly renderProject: (
    root: TRoot,
    context: ProjectGroupTreeProjectContext,
  ) => ReactNode;
}

export function ProjectGroupTree<TRoot extends { projectId: string }>({
  entries,
  items,
  showHidden,
  isClosed,
  childrenClassName,
  childrenStyle,
  empty,
  keepBranch,
  renderHeading,
  renderChats,
  renderProject,
}: ProjectGroupTreeProps<TRoot>) {
  const treeGroups = nestedGroups(entries);

  function renderBranch(
    branch: NestedProjectGroup<ProjectGroupBucket<TRoot>>,
    index: number,
    siblings: readonly NestedProjectGroup<ProjectGroupBucket<TRoot>>[],
    depth: number,
  ): ReactNode {
    const { group, roots, nested } = branch;
    const hidden = isProjectGroupHidden(group.id, items);
    if (hidden && !showHidden) {
      const visibleChildren = nested
        .map((child, childIndex) =>
          renderBranch(child, childIndex, nested, depth + 1),
        )
        .filter(Boolean);
      if (visibleChildren.length === 0) return null;
      return <Fragment key={`pg:${group.id}`}>{visibleChildren}</Fragment>;
    }
    const closed = isClosed(group);
    const renderedChats = closed ? null : renderChats?.(group);
    const childGroups = closed
      ? []
      : nested
          .map((child, childIndex) =>
            renderBranch(child, childIndex, nested, depth + 1),
          )
          .filter(Boolean);
    const renderedRoots = closed
      ? []
      : roots
          .map((root) => renderProject(root, { group, depth }))
          .filter(Boolean);
    const context: ProjectGroupTreeBranchContext<TRoot> = {
      branch,
      group,
      roots,
      index,
      siblings,
      depth,
      hidden,
      closed,
      childGroups,
      renderedRoots,
      renderedChats,
    };
    if (keepBranch && !keepBranch(context)) return null;

    return (
      <div
        className={"pf-project-group" + (hidden ? " pf-hidden" : "")}
        key={`pg:${group.id}`}
        data-project-group-id={group.id}
      >
        {renderHeading(context)}
        {!closed && (renderedChats || childGroups.length > 0 || renderedRoots.length > 0) && (
          <div className={childrenClassName} style={childrenStyle}>
            {renderedChats}
            {childGroups}
            {renderedRoots}
          </div>
        )}
      </div>
    );
  }

  const rendered = treeGroups
    .map((branch, index) => renderBranch(branch, index, treeGroups, 0))
    .filter(Boolean);
  if (rendered.length === 0) return <>{empty}</>;
  return <>{rendered}</>;
}
