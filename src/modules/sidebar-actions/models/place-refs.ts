import type { ComposerInsertPart } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import { buildFolderBreadcrumb } from "../../bb-sections/models/mirror-plan";

export type PlaceRefTarget =
  | {
      readonly kind: "project";
      readonly projectId: string;
      readonly label: string;
    }
  | {
      readonly kind: "section";
      readonly sectionId: string;
      readonly label: string;
    };

export function placeRefText(target: PlaceRefTarget): string {
  return target.kind === "project"
    ? `@project:${target.projectId}`
    : `@section:${target.sectionId}`;
}

export function placeDisplayLabel(
  folder: Pick<Folder, "id" | "name">,
  root: boolean,
  allFolders: readonly Pick<Folder, "id" | "parentId" | "name">[],
): string {
  if (root) return folder.name.trim();
  const breadcrumb = buildFolderBreadcrumb(folder.id, allFolders).trim();
  return breadcrumb || folder.name.trim();
}

export function buildPlaceMentionParts(
  target: PlaceRefTarget,
): ComposerInsertPart[] {
  const fallback = placeRefText(target);
  const label = target.label.trim() || fallback;
  if (target.kind === "project") {
    return [
      {
        kind: "project",
        projectId: target.projectId,
        label,
        from: 0,
        to: label.length,
      },
    ];
  }
  return [
    {
      kind: "section",
      sectionId: target.sectionId,
      label,
      from: 0,
      to: label.length,
    },
  ];
}
