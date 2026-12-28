import { posix, win32 } from "node:path";
import { listAll } from "../../../../../list-all";
import { storagePreviews, type SharedFileTab } from "../../models/file-tabs";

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
  storageLocation?(args: {
    threadId: string;
  }): Promise<{ storageRootPath: string; hostId: string }>;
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
  environments?: {
    get(args: { environmentId: string }): Promise<{ hostId: string | null }>;
  },
): SharedFilesRepository {
  async function resolveStorage(
    threadId: string,
    snapshot: { revision: number; tabs: unknown[] },
  ) {
    // SDK snapshots can reuse object references. Scope resolved previews to
    // this read so a moved chat cannot retain an old storage binding.
    const tabs = (snapshot.tabs as SharedFileTab[]).map((tab) =>
      storageOwner(tab) ? { ...tab } : tab,
    );
    const files = tabs.filter(
      (tab) => storageOwner(tab)?.threadId === threadId,
    );
    if (files.length && threads.storageLocation && environments) {
      try {
        const { environmentId } = await threads.get({ threadId });
        if (environmentId) {
          const [location, environment] = await Promise.all([
            threads.storageLocation({ threadId }),
            environments.get({ environmentId }),
          ]);
          if (location.hostId && location.hostId === environment.hostId) {
            for (const file of files) {
              const preview = storagePreview(
                file,
                threadId,
                environmentId,
                location,
              );
              if (preview) storagePreviews.set(file, preview);
            }
          }
        }
      } catch {
        // A missing storage location must not prevent regular files syncing.
      }
    }
    return { revision: snapshot.revision, tabs };
  }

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
      return resolveStorage(threadId, snapshot);
    },
    updateTabs: async (args) => {
      const snapshot = await threads.tabs.update(args);
      return resolveStorage(args.threadId, snapshot);
    },
  };
}

function storageOwner(tab: SharedFileTab) {
  if (tab.kind === "thread-storage-file-preview") return tab;
  const owner = tab.fileOpenerOwner as SharedFileTab | undefined;
  if (
    tab.kind === "plugin-panel" &&
    owner?.kind === "thread-storage-file-preview"
  )
    return owner;
}

function storagePreview(
  tab: SharedFileTab,
  threadId: string,
  environmentId: string,
  {
    storageRootPath: root,
    hostId,
  }: { storageRootPath: string; hostId: string },
): SharedFileTab | null {
  const owner = storageOwner(tab);
  if (!owner || owner.environmentId !== environmentId) return null;
  const payload = (owner === tab ? tab : owner.tab) as
    SharedFileTab | undefined;
  const relative = payload?.path;
  if (
    typeof relative !== "string" ||
    !relative ||
    /[\\:\0]/.test(relative) ||
    relative
      .split("/")
      .some((part) => !part || part === "." || part === "..") ||
    /^attachments(\/|$)/i.test(relative)
  )
    return null;
  const paths = root.startsWith("/") ? posix : win32;
  if (!paths.isAbsolute(root)) return null;
  const path = paths.join(root, relative);
  const lineRange = payload?.lineRange ?? null;
  // BB 0.52 resolves native storage tabs against the destination chat.
  // Bind the preview to the source host and its absolute storage path.
  const source = { environmentId, hostId, threadId, kind: "host-file-preview" };
  if (tab === owner)
    return {
      ...source,
      path,
      lineRange,
      id: `host-file-preview:${encodeURIComponent(path)}:${encodeURIComponent("host:" + hostId)}`,
    };
  if (
    !tab.paramsJson ||
    typeof tab.actionId !== "string" ||
    !tab.actionId.startsWith("file-opener:")
  )
    return null;
  try {
    const params = JSON.parse(tab.paramsJson);
    if (
      params?.source?.kind !== "thread-storage" ||
      params.source.threadId !== threadId ||
      params.source.environmentId !== environmentId ||
      params.path !== relative
    )
      return null;
    const paramsJson = JSON.stringify({
      path,
      source: {
        kind: "host",
        environmentId,
        experimental_hostId: hostId,
        projectId: null,
        threadId,
      },
    });
    return {
      ...tab,
      paramsJson,
      fileOpenerOwner: { ...source, tab: { path, lineRange } },
      id:
        "plugin-panel:" +
        encodeURIComponent(`${tab.pluginId}:${tab.actionId}:${paramsJson}`) +
        ":none",
    };
  } catch {
    return null;
  }
}
