import { listAll } from "../../../../../list-all";
import type { SharedFileTab } from "../../models/file-tabs";

export interface SharedFilesThreadRow {
  id: string;
  projectId: string;
  environmentId: string | null;
  archivedAt: number | null;
}

export interface SharedFilesTabSnapshot {
  revision: number;
  tabs: SharedFileTab[];
}

export interface SharedFilesRepository {
  listThreads(projectId: string): Promise<SharedFilesThreadRow[]>;
  getThread(threadId: string): Promise<SharedFilesThreadRow | null>;
  getTabs(threadId: string): Promise<SharedFilesTabSnapshot>;
  updateTabs(args: {
    threadId: string;
    expectedRevision: number;
    tabs: SharedFileTab[];
  }): Promise<SharedFilesTabSnapshot>;
}

interface ThreadsLike {
  get(args: { threadId: string }): Promise<SharedFilesThreadRow>;
  list(args: {
    archived?: boolean;
    limit: number;
    offset?: number;
    projectId?: string;
  }): Promise<SharedFilesThreadRow[]>;
  tabs: {
    get(args: { threadId: string }): Promise<{
      revision: number;
      tabs: unknown[];
    }>;
    update(args: {
      threadId: string;
      expectedRevision: number;
      tabs: SharedFileTab[];
    }): Promise<{ revision: number; tabs: unknown[] }>;
  };
}

/** BB SDK adapter: the only place where wire tab arrays cross into the module. */
export function makeThreadTabsRepository(
  threads: ThreadsLike,
): SharedFilesRepository {
  return {
    listThreads: (projectId) =>
      listAll((range) =>
        threads.list({ ...range, projectId, archived: false }),
      ),
    getThread: async (threadId) => {
      const row = await threads.get({ threadId });
      return row ?? null;
    },
    getTabs: async (threadId) => {
      const snapshot = await threads.tabs.get({ threadId });
      return {
        revision: snapshot.revision,
        tabs: snapshot.tabs as SharedFileTab[],
      };
    },
    updateTabs: async (args) => {
      const snapshot = await threads.tabs.update(args);
      return {
        revision: snapshot.revision,
        tabs: snapshot.tabs as SharedFileTab[],
      };
    },
  };
}
