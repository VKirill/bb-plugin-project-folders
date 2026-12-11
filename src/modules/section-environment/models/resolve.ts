import { z } from "zod";
import type { Folder } from "../../../../server";

export const sectionEnvironmentSchema = z.object({
  folderId: z.string().min(1).optional(),
});

export type SectionEnvironmentInputs = z.infer<typeof sectionEnvironmentSchema>;

export interface SectionEnvironmentResolutionDeps {
  readonly folders: () => readonly Folder[];
  readonly isGroup: (folder: Folder) => boolean;
  readonly bindFolder: (folder: Folder, hostId: string) => Folder | null;
  readonly projectMoving: (projectId: string) => boolean;
  readonly sectionArchiving: (hostId: string, path: string) => boolean;
}

export type SectionEnvironmentResolution =
  | { readonly folder: Folder }
  | { readonly message: string };

export function resolveSectionEnvironmentFolder(
  args: {
    inputs: SectionEnvironmentInputs;
    projectId: string;
    hostId: string;
    fallbackFolderId?: string;
    previousPath?: string | null;
    canonicalPath?: (hostId: string, path: string) => string;
  },
  deps: SectionEnvironmentResolutionDeps,
): SectionEnvironmentResolution {
  const {
    inputs,
    projectId,
    hostId,
    fallbackFolderId,
    previousPath,
    canonicalPath,
  } = args;

  const chosen = inputs.folderId ?? fallbackFolderId;
  let folder: Folder | undefined;

  if (chosen) {
    folder = deps.folders().find((item) => item.id === chosen);
    if (!folder) return { message: "This section no longer exists." };
  } else if (previousPath) {
    const target = canonicalPath
      ? canonicalPath(hostId, previousPath)
      : previousPath;
    for (const candidate of deps.folders()) {
      if (candidate.projectId !== projectId || deps.isGroup(candidate)) {
        continue;
      }
      const bound = deps.bindFolder(candidate, hostId);
      if (!bound) continue;
      const boundPath = canonicalPath
        ? canonicalPath(hostId, bound.path)
        : bound.path;
      if (boundPath === target) {
        folder = candidate;
        break;
      }
    }
    if (!folder) return { message: "This section no longer exists." };
  } else {
    return {
      message: "Choose a section of this project for the chat to work in.",
    };
  }

  if (folder.projectId !== projectId) {
    return { message: "This section belongs to another project." };
  }
  if (deps.isGroup(folder)) {
    return {
      message:
        "A group has no folder of its own. Choose a section inside it.",
    };
  }
  const bound = deps.bindFolder(folder, hostId);
  if (!bound) {
    return {
      message:
        "This section has no folder on this device. Set a path in the section card.",
    };
  }
  if (deps.projectMoving(folder.projectId)) {
    return {
      message: "The project or section is moving. Finish that first.",
    };
  }
  if (deps.sectionArchiving(bound.hostId, bound.path)) {
    return { message: "This section is being archived." };
  }
  return { folder: bound };
}

export type SectionAvailabilityResult =
  | { readonly status: "available" }
  | { readonly status: "setup-required"; readonly message: string }
  | { readonly status: "unavailable"; readonly message: string };

export function resolveSectionAvailability(
  args: {
    projectId: string;
    hostId: string;
    projectArchiving: boolean;
  },
  deps: SectionEnvironmentResolutionDeps,
): SectionAvailabilityResult {
  const { projectId, hostId, projectArchiving } = args;
  if (deps.projectMoving(projectId)) {
    return {
      status: "unavailable",
      message: "The project or section is moving. Finish that first.",
    };
  }
  if (projectArchiving) {
    return {
      status: "unavailable",
      message: "This section is being archived.",
    };
  }
  const hasBoundSection = deps.folders().some((folder) => {
    if (folder.projectId !== projectId || deps.isGroup(folder)) return false;
    return deps.bindFolder(folder, hostId) !== null;
  });
  if (!hasBoundSection) {
    return {
      status: "setup-required",
      message:
        "This section has no folder on this device. Set a path in the section card.",
    };
  }
  return { status: "available" };
}

export interface AdditionalPathEntry {
  readonly path: string;
  readonly replaces?: string | null;
}

/**
 * Returns the candidate replaced paths (in priority order) carried on an
 * environment's `additionalPaths[].replaces`, so a worktree or multi-repo
 * checkout replacing a section folder still maps to that section.
 */
export function replacedAdditionalPaths(
  additionalPaths: readonly AdditionalPathEntry[] | null | undefined,
): string[] {
  if (!additionalPaths || additionalPaths.length === 0) return [];
  const out: string[] = [];
  for (const entry of additionalPaths) {
    if (typeof entry.replaces === "string" && entry.replaces.length > 0) {
      out.push(entry.replaces);
    }
  }
  return out;
}
