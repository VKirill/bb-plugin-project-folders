/**
 * Native BB file-tab payloads are owned by BB, so the module uses a structural
 * boundary type instead of importing runtime SDK types into the pure model.
 */
export interface SharedFileTab {
  id: string;
  kind: string;
  environmentId?: string | null;
  projectId?: string | null;
  hostId?: string | null;
  threadId?: string | null;
  path?: string;
  source?: unknown;
  paramsJson?: string | null;
  fileOpenerOwner?: unknown;
  [key: string]: unknown;
}

// Only the SDK adapter can resolve a storage path. Keep the native tab intact
// in its own chat and use its host preview only when copying to another chat.
export const storagePreviews = new WeakMap<SharedFileTab, SharedFileTab>();

export interface SharedFileIdentity {
  kind: "workspace-file-preview" | "host-file-preview";
  environmentId: string;
  hostId: string | null;
  projectId: string | null;
  path: string;
  sourceKind: string | null;
  sourceRef: string | null;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

function environmentSource(source: unknown):
  | { kind: "working-tree" | "head" | "merge-base"; ref: string | null }
  | null {
  const row = record(source);
  const kind = text(row?.kind);
  if (kind === "working-tree" || kind === "head") return { kind, ref: null };
  if (kind === "merge-base") {
    const ref = text(row?.ref);
    return ref ? { kind, ref } : null;
  }
  return null;
}

function workspaceIdentity(input: {
  environmentId: unknown;
  projectId: unknown;
  path: unknown;
  source: unknown;
  project: string;
}): SharedFileIdentity | null {
  const environmentId = text(input.environmentId);
  const path = text(input.path);
  if (!environmentId || !path) return null;
  const projectId = text(input.projectId);
  if (projectId && projectId !== input.project) return null;
  const source = environmentSource(input.source);
  if (!source) return null;
  return {
    kind: "workspace-file-preview",
    environmentId,
    hostId: null,
    projectId,
    path,
    sourceKind: source.kind,
    sourceRef: source.ref,
  };
}

function hostIdentity(input: {
  environmentId: unknown;
  hostId: unknown;
  threadId: unknown;
  path: unknown;
}): SharedFileIdentity | null {
  const environmentId = text(input.environmentId);
  const hostId = text(input.hostId);
  const threadId = text(input.threadId);
  const path = text(input.path);
  // Without an environment BB resolves editor actions against the destination
  // chat. Without either host or thread provenance even preview routing is incomplete.
  if (!environmentId || !path || (!hostId && !threadId)) return null;
  return {
    kind: "host-file-preview",
    environmentId,
    hostId,
    projectId: null,
    path,
    sourceKind: null,
    sourceRef: null,
  };
}

function pluginIdentity(
  tab: SharedFileTab,
  project: string,
): SharedFileIdentity | null {
  const owner = record(tab.fileOpenerOwner);
  if (!owner || typeof tab.paramsJson !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(tab.paramsJson);
  } catch {
    return null;
  }
  const params = record(parsed);
  const source = record(params?.source);
  const path = text(params?.path);
  const sourceKind = text(source?.kind);
  const ownerKind = text(owner.kind);
  const ownerTab = record(owner.tab);
  if (!path || !sourceKind || !ownerKind || !ownerTab) return null;

  if (sourceKind === "workspace" && ownerKind === "workspace-file-preview") {
    return workspaceIdentity({
      environmentId: source?.environmentId,
      projectId: source?.projectId,
      path,
      source: ownerTab.source,
      project,
    });
  }
  if (sourceKind === "host" && ownerKind === "host-file-preview") {
    return hostIdentity({
      environmentId: source?.environmentId,
      hostId: source?.experimental_hostId,
      threadId: source?.threadId,
      path,
    });
  }
  return null;
}

/**
 * Returns the original file identity only when copying the tab cannot make BB
 * open a different file in the destination chat. Project-relative workspace
 * tabs without an explicit environment are deliberately excluded: BB resolves
 * their editor action against the destination chat's project source.
 */
export function fileIdentity(
  tab: SharedFileTab,
  project: string,
): SharedFileIdentity | null {
  tab = storagePreviews.get(tab) ?? tab;
  switch (tab.kind) {
    case "workspace-file-preview":
      return workspaceIdentity({
        environmentId: tab.environmentId,
        projectId: tab.projectId,
        path: tab.path,
        source: tab.source,
        project,
      });
    case "host-file-preview":
      return hostIdentity({
        environmentId: tab.environmentId,
        hostId: tab.hostId,
        threadId: tab.threadId,
        path: tab.path,
      });
    case "thread-storage-file-preview":
      // BB's classic thread view reads storage tabs from the destination
      // thread even when the copied payload names the source thread.
      return null;
    case "plugin-panel":
      return pluginIdentity(tab, project);
    // Attachments belong to the chat they were sent in: never copied or closed.
    default:
      return null;
  }
}

export function identityKey(identity: SharedFileIdentity): string {
  return JSON.stringify([
    identity.kind,
    identity.environmentId,
    identity.hostId,
    identity.projectId,
    identity.path,
    identity.sourceKind,
    identity.sourceRef,
  ]);
}

/** Workspace and host files are safe only in the same environment. */
export function isShareableInEnvironment(
  identity: SharedFileIdentity,
  environmentId: string | null,
): boolean {
  return identity.environmentId === environmentId;
}

// Unresolved paths only guard against copies returning to their owner.
// Never use them as proof of identity for a cross-chat close.
export function unresolvedStoragePaths(
  tabs: readonly SharedFileTab[],
  threadId: string,
): Set<string> {
  const paths = new Set<string>();
  for (const tab of tabs) {
    if (storagePreviews.has(tab)) continue;
    const owner =
      tab.kind === "plugin-panel" ? record(tab.fileOpenerOwner) : tab;
    if (
      owner?.kind !== "thread-storage-file-preview" ||
      owner.threadId !== threadId
    )
      continue;
    const path = text(owner === tab ? tab.path : record(owner.tab)?.path);
    if (path) paths.add(path);
  }
  return paths;
}

function storageRelativePath(
  absolute: string,
  destination: { threadId: string; root?: string },
): string | undefined {
  const path = absolute.replaceAll("\\", "/");
  if (destination.root !== undefined) {
    const prefix = destination.root.replaceAll("\\", "/").replace(/\/+$/, "") + "/";
    return path.startsWith(prefix) ? path.slice(prefix.length) : undefined;
  }
  // Cold start during an outage. Only recognize a thread-scoped storage
  // directory. Compare the entire path below it, including subdirectories.
  const parts = path.split("/");
  const index = parts.findIndex((part, i) =>
    (part === "thread-storage" || part === "storage") &&
    parts[i + 1] === destination.threadId,
  );
  return index < 0 ? undefined : parts.slice(index + 2).join("/");
}

// BB includes the opening thread in the native file-opener ID. In the
// same workspace, use the ID a local click would produce. Host and storage
// previews must retain their original thread for routing.
function localWorkspaceViewer(
  tab: SharedFileTab,
  identity: SharedFileIdentity | null,
  environmentId: string | null,
  threadId: string,
): SharedFileTab {
  if (
    tab.kind !== "plugin-panel" ||
    identity?.kind !== "workspace-file-preview" ||
    identity.environmentId !== environmentId ||
    identity.sourceKind !== "working-tree" ||
    typeof tab.pluginId !== "string" ||
    typeof tab.actionId !== "string" ||
    !tab.actionId.startsWith("file-opener:") ||
    !tab.paramsJson
  ) return tab;
  const owner = record(tab.fileOpenerOwner);
  if (
    !owner || !text(owner.threadId) || owner.threadId === threadId ||
    owner.environmentId !== environmentId ||
    record(owner.tab)?.path !== identity.path
  ) return tab;
  const panelId = (json: string) =>
    "plugin-panel:" + encodeURIComponent(tab.pluginId + ":" + tab.actionId + ":" + json) + ":none";
  if (tab.id !== panelId(tab.paramsJson)) return tab;
  // pluginIdentity has already validated the workspace parameters.
  const params = JSON.parse(tab.paramsJson);
  if (params.source.threadId !== owner.threadId) return tab;
  const paramsJson = JSON.stringify({
    ...params, source: { ...params.source, threadId },
  });
  return {
    ...tab, paramsJson, id: panelId(paramsJson),
    fileOpenerOwner: { ...owner, threadId },
  };
}

export function mergeFileTabs(
  tabs: readonly SharedFileTab[],
  incoming: Iterable<SharedFileTab>,
  project: string,
  environmentId: string | null,
  destination?: {
    threadId: string;
    root?: string;
    pendingPaths?: ReadonlySet<string>;
    closedKeyOf?: (tabId: string) => string | undefined;
  },
): SharedFileTab[] {
  const deferred = destination
    ? unresolvedStoragePaths(tabs, destination.threadId)
    : new Set<string>();
  for (const path of destination?.pendingPaths ?? []) deferred.add(path);
  const ids = new Set(tabs.map((tab) => tab.id));
  const keys = new Set(
    tabs.map((tab) => {
      const identity = fileIdentity(tab, project);
      return identity ? identityKey(identity) : null;
    }),
  );
  let changed = false;
  const next = tabs.slice();
  for (const source of incoming) {
    const tab = storagePreviews.get(source) ?? source;
    if (next.length >= 200) break;
    const identity = fileIdentity(tab, project);
    if (!identity || !isShareableInEnvironment(identity, environmentId)) {
      continue;
    }
    if (destination && deferred.size && identity.kind === "host-file-preview") {
      const owner =
        tab.kind === "plugin-panel" ? record(tab.fileOpenerOwner) : tab;
      if (owner?.threadId === destination.threadId) {
        const relative = storageRelativePath(identity.path, destination);
        if (relative !== undefined && deferred.has(relative)) continue;
      }
    }
    const key = identityKey(identity);
    if (!key || keys.has(key) || ids.has(tab.id)) continue;
    ids.add(tab.id);
    keys.add(key);
    next.push(tab);
    changed = true;
  }
  if (destination) {
    // Repair saved copies too. Prefer the actual local tab, including its
    // position and state. An ID collision alone never proves a duplicate.
    const byId = new Map(next.map((tab) => [tab.id, tab]));
    const repaired: SharedFileTab[] = [];
    for (const tab of next) {
      const identity = fileIdentity(tab, project);
      const local = localWorkspaceViewer(tab, identity, environmentId, destination.threadId);
      if (local !== tab && identity) {
        const key = identityKey(identity);
        const existing = byId.get(local.id);
        if (!existing) {
          // Do not reuse a local ID while it still tracks an unresolved close
          // for another revision; tab history would discard that pending close.
          const pendingClosedKey = destination.closedKeyOf?.(local.id);
          if (!pendingClosedKey || pendingClosedKey === key) {
            byId.set(local.id, local);
            repaired.push(local);
            changed = true;
            continue;
          }
        } else {
          const other = fileIdentity(existing, project);
          if (other && identityKey(other) === key) {
            changed = true;
            continue;
          }
        }
      }
      repaired.push(tab);
    }
    if (changed) return repaired;
  }
  return changed ? next : (tabs as SharedFileTab[]);
}

/**
 * Matches by file identity only. BB derives a tab id from the path, so the same
 * id can hold another revision of the file in another chat.
 */
export function removeFileTabs(
  tabs: readonly SharedFileTab[],
  keys: ReadonlySet<string>,
  project: string,
  environmentId: string | null,
): SharedFileTab[] {
  const next = tabs.filter((tab) => {
    const identity = fileIdentity(tab, project);
    if (!identity || !isShareableInEnvironment(identity, environmentId)) {
      return true;
    }
    return !keys.has(identityKey(identity));
  });
  return next.length === tabs.length ? (tabs as SharedFileTab[]) : next;
}
