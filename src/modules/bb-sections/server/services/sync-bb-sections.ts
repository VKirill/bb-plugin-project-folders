import { randomUUID } from "node:crypto";
import { listAll } from "../../../../../list-all";
import {
  planNativeSectionImport,
  type NativeBbSection,
  type NativeBbThread,
  type ProjectRootRef,
} from "../../models/import-plan";
import {
  buildFolderBreadcrumb,
  collectSubtreeFolderIds,
  pickUniqueNativeSectionName,
} from "../../models/mirror-plan";
import type { BbSectionImportStore } from "../repositories/sqlite-import-store";

export interface BbSectionSdkLike {
  threadSections?: {
    list?: () => Promise<readonly NativeBbSection[]>;
    create?: (args: { name: string }) => Promise<NativeBbSection>;
    update?: (args: { id: string; name: string }) => Promise<unknown>;
    delete?: (args: { id: string }) => Promise<unknown>;
  };
  projects?: {
    list?: () => Promise<readonly { id: string; name: string }[]>;
  };
  threads: {
    list: (args: {
      archived?: boolean;
      sectionId?: string;
      limit: number;
      offset?: number;
    }) => Promise<NativeBbThread[]>;
    update?: (args: {
      threadId: string;
      sectionId?: string | null;
    }) => Promise<unknown>;
  };
}

export interface BbSectionSyncLogger {
  warn?: (message: string) => void;
}

export interface BbSectionSyncService {
  sync(params: {
    projectRoots: readonly ProjectRootRef[];
    bindings: Readonly<Record<string, string>>;
  }): Promise<boolean>;
  mirrorFolderCreated(folderId: string): Promise<string | null>;
  mirrorThreadPlace(params: {
    threadId: string;
    projectId: string;
    folderId: string | null;
  }): Promise<void>;
  mirrorFolderRenamed(folderId: string): Promise<void>;
  mirrorFoldersRemoved(
    members: readonly { id: string; projectId: string }[],
    threadIdsToClear?: readonly string[],
  ): Promise<void>;
  deleteProjectLinks(projectId: string): void;
  listSectionIds(): Record<string, string>;
}

const normalizedName = (name: string) => name.trim().toLowerCase();

export function createBbSectionSyncService(deps: {
  sdk: BbSectionSdkLike;
  store: BbSectionImportStore;
  log?: BbSectionSyncLogger;
  nextId?: () => string;
}): BbSectionSyncService {
  const nextId = deps.nextId ?? (() => randomUUID());
  let inFlight: Promise<boolean> | null = null;

  const projectNameOf = async (projectId: string): Promise<string | null> => {
    const projectsApi = deps.sdk.projects;
    if (typeof projectsApi?.list !== "function") return null;
    try {
      const list = await projectsApi.list();
      return list.find((p) => p.id === projectId)?.name ?? null;
    } catch {
      return null;
    }
  };

  /**
   * Ensures a plugin folder or group has a mirrored native BB section in
   * `thread_sections` and is linked in `bb_section_imports`.
   */
  const ensureNativeSection = async (
    folderId: string,
  ): Promise<string | null> => {
    const threadSections = deps.sdk.threadSections;
    if (
      typeof threadSections?.list !== "function" ||
      typeof threadSections?.create !== "function"
    ) {
      return null;
    }
    const allFolders = deps.store.readFolders();
    const folder = allFolders.find((f) => f.id === folderId);
    if (!folder) return null;

    try {
      const nativeSections = await threadSections.list();
      const existingLink = deps.store.findLinkByFolderId(folderId);
      if (
        existingLink &&
        nativeSections.some((s) => s.id === existingLink.bbSectionId)
      ) {
        return existingLink.bbSectionId;
      }

      const breadcrumb = buildFolderBreadcrumb(folderId, allFolders);
      const takenNames = new Set(
        nativeSections.map((s) => normalizedName(s.name)),
      );
      const projectName = await projectNameOf(folder.projectId);
      const desiredName = pickUniqueNativeSectionName({
        breadcrumb,
        projectName,
        takenNames,
      });

      const created = await threadSections.create({ name: desiredName });
      deps.store.saveSectionLink({
        bbSectionId: created.id,
        projectId: folder.projectId,
        folderId: folder.id,
      });
      return created.id;
    } catch (error) {
      deps.log?.warn?.(
        `Native BB section mirror failed for ${folderId}: ${String(error)}`,
      );
      return null;
    }
  };

  const runSync = async (params: {
    projectRoots: readonly ProjectRootRef[];
    bindings: Readonly<Record<string, string>>;
  }): Promise<boolean> => {
    const threadSections = deps.sdk.threadSections;
    if (typeof threadSections?.list !== "function") return false;
    try {
      const nativeSections = await threadSections.list();
      if (!nativeSections.length) return false;
      const threads = await listAll((page) =>
        deps.sdk.threads.list({ ...page, archived: false }),
      );
      const plan = planNativeSectionImport({
        nativeSections,
        threads,
        existingFolders: deps.store.readFolders(),
        projectRoots: params.projectRoots,
        existingBindings: params.bindings,
        existingPlaces: deps.store.readPlaces(),
        existingSectionLinks: deps.store.readSectionLinks(),
        existingThreadImports: deps.store.readThreadImports(),
        nextId,
      });
      return deps.store.applyPlan(plan);
    } catch (error) {
      deps.log?.warn?.(`Native BB section sync skipped: ${String(error)}`);
      return false;
    }
  };

  return {
    sync(params) {
      if (inFlight) return inFlight;
      const promise = runSync(params).finally(() => {
        if (inFlight === promise) inFlight = null;
      });
      inFlight = promise;
      return promise;
    },

    mirrorFolderCreated(folderId) {
      return ensureNativeSection(folderId);
    },

    async mirrorThreadPlace({ threadId, folderId }) {
      const threadsApi = deps.sdk.threads;
      if (typeof threadsApi?.update !== "function") return;
      try {
        if (folderId === null) {
          await threadsApi.update({ threadId, sectionId: null });
          deps.store.deleteThreadImport(threadId);
          return;
        }
        const bbSectionId = await ensureNativeSection(folderId);
        if (!bbSectionId) return;
        await threadsApi.update({ threadId, sectionId: bbSectionId });
        deps.store.upsertThreadImport(threadId, bbSectionId);
      } catch (error) {
        deps.log?.warn?.(
          `Native BB thread section mirror failed for ${threadId}: ${String(error)}`,
        );
      }
    },

    async mirrorFolderRenamed(folderId) {
      const threadSections = deps.sdk.threadSections;
      if (
        typeof threadSections?.list !== "function" ||
        typeof threadSections?.update !== "function"
      ) {
        return;
      }
      const allFolders = deps.store.readFolders();
      const ids = collectSubtreeFolderIds(folderId, allFolders);
      if (!ids.length) return;
      try {
        const nativeSections = [...(await threadSections.list())];
        const byId = new Map(nativeSections.map((s) => [s.id, s]));
        for (const id of ids) {
          const folder = allFolders.find((f) => f.id === id);
          if (!folder) continue;
          const link = deps.store.findLinkByFolderId(id);
          if (!link) continue;
          // Never rename a native BB section shared across multiple projects.
          if (deps.store.countLinksForBbSection(link.bbSectionId) > 1) continue;
          const current = byId.get(link.bbSectionId);
          if (!current) continue;
          const takenNames = new Set(
            [...byId.values()]
              .filter((s) => s.id !== current.id)
              .map((s) => normalizedName(s.name)),
          );
          const breadcrumb = buildFolderBreadcrumb(id, allFolders);
          const projectName = await projectNameOf(folder.projectId);
          const desiredName = pickUniqueNativeSectionName({
            breadcrumb,
            projectName,
            takenNames,
          });
          if (desiredName === current.name) continue;
          await threadSections.update({ id: current.id, name: desiredName });
          byId.set(current.id, { ...current, name: desiredName });
        }
      } catch (error) {
        deps.log?.warn?.(
          `Native BB section rename mirror failed for ${folderId}: ${String(error)}`,
        );
      }
    },

    async mirrorFoldersRemoved(members, threadIdsToClear = []) {
      const threadSections = deps.sdk.threadSections;
      const threadsApi = deps.sdk.threads;
      try {
        const toClear = new Set<string>(threadIdsToClear);
        const memberLinks: {
          member: { id: string; projectId: string };
          bbSectionId: string;
        }[] = [];
        for (const member of members) {
          const link = deps.store.findLinkByFolderId(member.id);
          if (!link) continue;
          memberLinks.push({ member, bbSectionId: link.bbSectionId });
          if (typeof threadsApi?.update === "function") {
            const activeInSection = await listAll((page) =>
              deps.sdk.threads.list({
                ...page,
                sectionId: link.bbSectionId,
                archived: false,
              }),
            );
            for (const t of activeInSection) {
              if (t.projectId === member.projectId) toClear.add(t.id);
            }
          }
        }

        if (typeof threadsApi?.update === "function") {
          for (const threadId of toClear) {
            try {
              await threadsApi.update({ threadId, sectionId: null });
              deps.store.deleteThreadImport(threadId);
            } catch (error) {
              deps.log?.warn?.(
                `Failed clearing native BB section on ${threadId}: ${String(error)}`,
              );
            }
          }
        }
        if (typeof threadSections?.delete !== "function") return;
        for (const { member, bbSectionId } of memberLinks) {
          // Never delete a native BB section shared with another project.
          if (deps.store.countLinksForBbSection(bbSectionId) > 1) continue;
          const activeRemaining = await listAll((page) =>
            deps.sdk.threads.list({
              ...page,
              sectionId: bbSectionId,
              archived: false,
            }),
          );
          if (activeRemaining.length > 0) continue;
          const archivedRemaining = await listAll((page) =>
            deps.sdk.threads.list({
              ...page,
              sectionId: bbSectionId,
              archived: true,
            }),
          );
          if (archivedRemaining.length > 0) continue;
          await threadSections.delete({ id: bbSectionId });
          deps.store.deleteSectionLink(bbSectionId, member.projectId);
        }
      } catch (error) {
        deps.log?.warn?.(
          `Native BB section removal mirror failed: ${String(error)}`,
        );
      }
    },

    deleteProjectLinks(projectId) {
      deps.store.deleteProjectLinks(projectId);
    },

    listSectionIds() {
      const out: Record<string, string> = {};
      for (const link of deps.store.readSectionLinks()) {
        out[link.folderId] = link.bbSectionId;
      }
      return out;
    },
  };
}
