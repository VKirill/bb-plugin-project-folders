import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { SECTION_ENVIRONMENT_ID } from "../../../../section-tree";
import type { Folder } from "../../../../server";
import {
  resolveSectionAvailability,
  resolveSectionEnvironmentFolder,
  sectionEnvironmentSchema,
} from "../models/resolve";

export interface RegisterSectionEnvironmentDeps {
  readonly bb: BbPluginApi;
  readonly folders: () => readonly Folder[];
  readonly isGroup: (folder: Folder) => boolean;
  readonly bindFolder: (folder: Folder, hostId: string) => Folder | null;
  readonly canonicalPath: (hostId: string, path: string) => string;
  readonly projectMoving: (projectId: string) => boolean;
  readonly projectArchiving: (projectId: string) => boolean;
  readonly sectionArchiving: (hostId: string, path: string) => boolean;
  readonly getPendingFolderId: (
    projectId: string,
    hostId: string,
  ) => string | undefined;
  readonly clearPendingFolderId: (projectId: string, hostId: string) => void;
}

export function registerSectionEnvironmentProvider(
  deps: RegisterSectionEnvironmentDeps,
): void {
  const { bb } = deps;
  const resolutionDeps = {
    folders: deps.folders,
    isGroup: deps.isGroup,
    bindFolder: deps.bindFolder,
    projectMoving: deps.projectMoving,
    sectionArchiving: deps.sectionArchiving,
  };

  bb.experimental_environments.register({
    apiVersion: 2,
    id: SECTION_ENVIRONMENT_ID,
    displayName: "Project section",
    description: "Work in the folder of a section of this project.",
    icon: "Folder",
    requires: { projectCheckout: true },
    inputs: sectionEnvironmentSchema,
    availability: ({ project, host }) => {
      const result = resolveSectionAvailability(
        {
          projectId: project.id,
          hostId: host.id,
          projectArchiving: deps.projectArchiving(project.id),
        },
        resolutionDeps,
      );
      bb.log.debug(
        `section-env availability ${JSON.stringify({
          projectId: project.id,
          hostId: host.id,
          folderId: null,
          status: result.status,
          reuse: false,
        })}`,
      );
      return result;
    },
    validate: ({ project, host, inputs }) => {
      const found = resolveSectionEnvironmentFolder(
        {
          inputs,
          projectId: project.id,
          hostId: host.id,
          fallbackFolderId: deps.getPendingFolderId(project.id, host.id),
        },
        resolutionDeps,
      );
      if ("folder" in found) {
        return { action: "accept" as const };
      }
      bb.log.info(
        `section-env validate refused ${JSON.stringify({
          projectId: project.id,
          hostId: host.id,
          folderId: inputs.folderId ?? null,
          message: found.message,
        })}`,
      );
      return { action: "refuse" as const, message: found.message };
    },
    locate: ({ host, inputs }) => {
      if (!inputs.folderId) {
        bb.log.debug(
          `section-env locate ${JSON.stringify({
            projectId: null,
            hostId: host.id,
            folderId: null,
            reuse: false,
          })}`,
        );
        return null;
      }
      const candidate = deps
        .folders()
        .find((item) => item.id === inputs.folderId);
      if (!candidate) return null;
      const found = resolveSectionEnvironmentFolder(
        {
          inputs,
          projectId: candidate.projectId,
          hostId: host.id,
        },
        resolutionDeps,
      );
      if (!("folder" in found)) {
        bb.log.debug(
          `section-env locate ${JSON.stringify({
            projectId: candidate.projectId,
            hostId: host.id,
            folderId: inputs.folderId,
            reuse: false,
          })}`,
        );
        return null;
      }
      bb.log.debug(
        `section-env locate ${JSON.stringify({
          projectId: found.folder.projectId,
          hostId: host.id,
          folderId: found.folder.id,
          reuse: true,
        })}`,
      );
      return {
        path: found.folder.path,
        reuse: true,
      };
    },
    create: async ({ project, host, inputs }) => {
      const found = resolveSectionEnvironmentFolder(
        {
          inputs,
          projectId: project.id,
          hostId: host.id,
          fallbackFolderId: deps.getPendingFolderId(project.id, host.id),
        },
        resolutionDeps,
      );
      if (!("folder" in found)) {
        bb.log.info(
          `section-env create refused ${JSON.stringify({
            projectId: project.id,
            hostId: host.id,
            folderId: inputs.folderId ?? null,
            message: found.message,
          })}`,
        );
        return { status: "failed" as const, message: found.message };
      }
      deps.clearPendingFolderId(project.id, host.id);
      bb.log.debug(
        `section-env create ${JSON.stringify({
          projectId: project.id,
          hostId: host.id,
          folderId: found.folder.id,
          reuse: false,
        })}`,
      );
      // Never call setup() or branchName(): the folder belongs to the user's
      // project section, not to an isolated provider-owned workspace (R2).
      return {
        status: "created" as const,
        path: found.folder.path,
        ownsPath: false,
      };
    },
    restore: async ({ project, host, inputs, previous }) => {
      const found = resolveSectionEnvironmentFolder(
        {
          inputs,
          projectId: project.id,
          hostId: host.id,
          previousPath: previous?.environment?.path ?? null,
          canonicalPath: deps.canonicalPath,
        },
        resolutionDeps,
      );
      if (!("folder" in found)) {
        bb.log.info(
          `section-env restore refused ${JSON.stringify({
            projectId: project.id,
            hostId: host.id,
            folderId: inputs.folderId ?? null,
            message: found.message,
          })}`,
        );
        return { status: "failed" as const, message: found.message };
      }
      bb.log.debug(
        `section-env restore ${JSON.stringify({
          projectId: project.id,
          hostId: host.id,
          folderId: found.folder.id,
          reuse: true,
        })}`,
      );
      return {
        status: "created" as const,
        path: found.folder.path,
        ownsPath: false,
      };
    },
    remove: async () => ({ status: "removed" as const }),
  });
}
