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
  name?: string;
  source?: unknown;
  paramsJson?: string | null;
  fileOpenerOwner?: unknown;
  [key: string]: unknown;
}

export interface SharedFileIdentity {
  kind:
    | "workspace-file-preview"
    | "host-file-preview"
    | "attachment-file-preview";
  environmentId: string | null;
  threadId: string | null;
  hostId: string | null;
  projectId: string | null;
  path: string;
  sourceKind: string | null;
  sourceRef: string | null;
  name: string | null;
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
    threadId: null,
    hostId: null,
    projectId,
    path,
    sourceKind: source.kind,
    sourceRef: source.ref,
    name: null,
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
    threadId: null,
    hostId,
    projectId: null,
    path,
    sourceKind: null,
    sourceRef: null,
    name: null,
  };
}

function attachmentIdentity(
  tab: SharedFileTab,
  project: string,
): SharedFileIdentity | null {
  const projectId = text(tab.projectId);
  const path = text(tab.path);
  const name = text(tab.name);
  if (projectId !== project || !path || !name) return null;
  return {
    kind: "attachment-file-preview",
    environmentId: null,
    threadId: null,
    hostId: null,
    projectId,
    path,
    sourceKind: null,
    sourceRef: null,
    name,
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
    case "attachment-file-preview":
      return attachmentIdentity(tab, project);
    case "plugin-panel":
      return pluginIdentity(tab, project);
    default:
      return null;
  }
}

export function identityKey(identity: SharedFileIdentity): string {
  return JSON.stringify([
    identity.kind,
    identity.environmentId,
    identity.threadId,
    identity.hostId,
    identity.projectId,
    identity.path,
    identity.sourceKind,
    identity.sourceRef,
    identity.name,
  ]);
}

/** Project attachments are global; workspace and host files are safe only in the same environment. */
export function isShareableInEnvironment(
  identity: SharedFileIdentity,
  environmentId: string | null,
): boolean {
  if (identity.kind === "attachment-file-preview") return true;
  return (
    identity.environmentId !== null && identity.environmentId === environmentId
  );
}

export function mergeFileTabs(
  tabs: readonly SharedFileTab[],
  incoming: Iterable<SharedFileTab>,
  project: string,
  environmentId: string | null,
): SharedFileTab[] {
  const ids = new Set(tabs.map((tab) => tab.id));
  const keys = new Set(
    tabs.map((tab) => {
      const identity = fileIdentity(tab, project);
      return identity ? identityKey(identity) : null;
    }),
  );
  let changed = false;
  const next = tabs.slice();
  for (const tab of incoming) {
    if (next.length >= 200) break;
    const identity = fileIdentity(tab, project);
    if (!identity || !isShareableInEnvironment(identity, environmentId)) {
      continue;
    }
    const key = identityKey(identity);
    if (!key || keys.has(key) || ids.has(tab.id)) continue;
    ids.add(tab.id);
    keys.add(key);
    next.push(tab);
    changed = true;
  }
  return changed ? next : (tabs as SharedFileTab[]);
}

export function removeFileTabs(
  tabs: readonly SharedFileTab[],
  removal: { ids: ReadonlySet<string>; keys: ReadonlySet<string> },
  project: string,
  environmentId: string | null,
): SharedFileTab[] {
  const next = tabs.filter((tab) => {
    if (removal.ids.has(tab.id)) return false;
    const identity = fileIdentity(tab, project);
    if (!identity || !isShareableInEnvironment(identity, environmentId)) {
      return true;
    }
    return !removal.keys.has(identityKey(identity));
  });
  return next.length === tabs.length ? (tabs as SharedFileTab[]) : next;
}
