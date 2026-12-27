import { useSyncExternalStore } from "react";
import { experimental_useServers } from "@get-bb/plugin-sdk/app";
import type { ItemStyles, Prefs } from "../../../../preferences";
import {
  getPluginStoragePrefix,
  usePluginStoragePrefix,
} from "../../../shared/ui/i18n-transport";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import type { ProjectGroup } from "../../project-groups/contract";
import { sidebarPlaceSchema, type SidebarPlace, type Folder } from "../contract";

const treeCachePrefix = () => `${getPluginStoragePrefix()}:tree-cache:v2:`;
const prefsCachePrefix = () => `${getPluginStoragePrefix()}:prefs-cache:v2:`;
const MAX_SNAPSHOT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const liveTreeByScope = new Map<string, CachedTreeData>();
const liveTreeListeners = new Set<() => void>();
function emitLiveTree(): void {
  for (const listener of liveTreeListeners) listener();
}
function subscribeLiveTree(listener: () => void): () => void {
  liveTreeListeners.add(listener);
  return () => {
    liveTreeListeners.delete(listener);
  };
}

export interface CachedTreeData {
  folders: Folder[];
  roots: Folder[];
  bindings: Record<string, string>;
  places: Record<string, string>;
  sidebarPlaces?: Record<string, SidebarPlace>;
  sectionIds: Record<string, string>;
  errors: string[];
  machines: { id: string; name: string; connected: boolean }[];
  projectGroups: ProjectGroup[];
  projectGroupMembers: Record<string, string>;
}

export interface CachedPrefsData {
  prefs: Prefs;
  items: ItemStyles;
  stored: boolean;
}

type MemoryEntry<T> = { raw: string | null; parsed: T | null };
const treeMemoryCache = new Map<string, MemoryEntry<CachedTreeData>>();
const prefsMemoryCache = new Map<string, MemoryEntry<CachedPrefsData>>();
const lastWrittenTreeRef = new Map<string, unknown>();
const lastWrittenPrefsRef = new Map<string, unknown>();
const pendingIdleWrites = new Map<string, { raw: string; run: () => void }>();

function readRaw(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function scheduleIdleWrite(storageKey: string, payload: unknown): string {
  const raw = JSON.stringify(payload);
  if (typeof window === "undefined") return raw;
  const run = () => {
    pendingIdleWrites.delete(storageKey);
    try {
      window.localStorage.setItem(storageKey, raw);
    } catch {
      // Ignore storage quota / private-mode restrictions; live RPC still works.
    }
  };
  pendingIdleWrites.set(storageKey, { raw, run });
  const ric = (
    window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void;
    }
  ).requestIdleCallback;
  if (typeof ric === "function") {
    ric(
      () => {
        if (pendingIdleWrites.get(storageKey)?.run === run) run();
      },
      { timeout: 1_500 },
    );
  } else {
    window.setTimeout(() => {
      if (pendingIdleWrites.get(storageKey)?.run === run) run();
    }, 0);
  }
  return raw;
}

export function flushPendingSnapshotWritesForTests(): void {
  for (const entry of [...pendingIdleWrites.values()]) {
    entry.run();
  }
}

export function resetSnapshotMemoryForTests(): void {
  treeMemoryCache.clear();
  prefsMemoryCache.clear();
  lastWrittenTreeRef.clear();
  lastWrittenPrefsRef.clear();
  pendingIdleWrites.clear();
  liveTreeByScope.clear();
  emitLiveTree();
}

export function clearSnapshotStorageForTests(): void {
  resetSnapshotMemoryForTests();
  if (typeof window !== "undefined") {
    try {
      const treePrefix = treeCachePrefix();
      const prefsPrefix = prefsCachePrefix();
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (
          key &&
          (key.startsWith(treePrefix) || key.startsWith(prefsPrefix))
        ) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors in restricted environments
    }
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!isPlainRecord(value)) return false;
  return Object.values(value).every((entry) => typeof entry === "string");
}

function isValidFolder(value: unknown): value is Folder {
  if (!isPlainRecord(value)) return false;
  if (
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.projectId) ||
    typeof value.hostId !== "string" ||
    !(value.parentId === null || typeof value.parentId === "string") ||
    typeof value.name !== "string" ||
    typeof value.path !== "string"
  ) {
    return false;
  }
  if (
    value.kind !== undefined &&
    value.kind !== "folder" &&
    value.kind !== "group"
  ) {
    return false;
  }
  if (value.paths !== undefined) {
    if (
      !Array.isArray(value.paths) ||
      !value.paths.every(
        (entry) =>
          isPlainRecord(entry) &&
          typeof entry.hostId === "string" &&
          typeof entry.path === "string",
      )
    ) {
      return false;
    }
  }
  return true;
}

function isValidMachine(
  value: unknown,
): value is { id: string; name: string; connected: boolean } {
  return (
    isPlainRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.name === "string" &&
    typeof value.connected === "boolean"
  );
}

function isValidProjectGroup(value: unknown): value is ProjectGroup {
  return (
    isPlainRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.name === "string" &&
    typeof value.sort === "number"
  );
}

function parseJsonString(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isExpired(savedAt: unknown, nowMs: number): boolean {
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return true;
  return nowMs - savedAt > MAX_SNAPSHOT_AGE_MS || savedAt - nowMs > 60_000;
}

/**
 * Resolves a stable scope key for browser cache isolation:
 * - On BB Desktop / Mobile (multi-server clients): active server `id` once ready,
 *   or `null` while loading (disables persistence until server identity is known).
 * - In standard web browsers (`experimental_useServers()` is null/absent): `location.origin`.
 */
export function useSnapshotScope(): string | null {
  usePluginStoragePrefix();
  const servers = hasRuntimeMember("experimental_useServers")
    ? experimental_useServers()
    : null;
  if (servers) {
    if (servers.status !== "ready") return null;
    const active = servers.servers.find((s) => s.active);
    return active?.id ? `srv:${active.id}` : null;
  }
  if (typeof window === "undefined") return null;
  const origin = window.location?.origin;
  return origin && origin !== "null" ? `org:${origin}` : null;
}

/**
 * Subscribes to the latest confirmed live `list` payload already fetched by
 * the sidebar tree, without issuing a new RPC request.
 */
export function useLiveTreeSnapshot(): CachedTreeData | null {
  const scope = useSnapshotScope();
  return useSyncExternalStore(
    subscribeLiveTree,
    () => (scope ? (liveTreeByScope.get(scope) ?? null) : null),
    () => null,
  );
}

export function filterTreeSnapshotForProjects(
  snapshot: CachedTreeData,
  liveProjectIds: ReadonlySet<string>,
): CachedTreeData {
  if (liveProjectIds.size === 0) return snapshot;
  const roots = (snapshot.roots ?? []).filter((r) =>
    liveProjectIds.has(r.projectId),
  );
  const folders = (snapshot.folders ?? []).filter((f) =>
    liveProjectIds.has(f.projectId),
  );
  const validFolderIds = new Set(folders.map((f) => f.id));
  const bindings: Record<string, string> = {};
  for (const [envId, folderId] of Object.entries(snapshot.bindings ?? {})) {
    if (validFolderIds.has(folderId)) bindings[envId] = folderId;
  }
  const places: Record<string, string> = {};
  for (const [threadId, folderId] of Object.entries(snapshot.places ?? {})) {
    if (folderId === "" || validFolderIds.has(folderId)) {
      places[threadId] = folderId;
    }
  }
  const sectionIds: Record<string, string> = {};
  for (const [folderId, secId] of Object.entries(snapshot.sectionIds ?? {})) {
    if (validFolderIds.has(folderId)) sectionIds[folderId] = secId;
  }
  const projectGroupMembers: Record<string, string> = {};
  for (const [projectId, groupId] of Object.entries(
    snapshot.projectGroupMembers ?? {},
  )) {
    if (liveProjectIds.has(projectId)) {
      projectGroupMembers[projectId] = groupId;
    }
  }
  return {
    ...snapshot,
    roots,
    folders,
    bindings,
    places,
    sectionIds,
    projectGroupMembers,
  };
}

export function readTreeSnapshot(
  scope: string | null,
  nowMs = Date.now(),
): CachedTreeData | null {
  if (!scope) return null;
  const storageKey = treeCachePrefix() + scope;
  const pending = pendingIdleWrites.get(storageKey);
  const currentRaw = pending ? pending.raw : readRaw(storageKey);
  const cached = treeMemoryCache.get(scope);
  if (cached && cached.raw === currentRaw) {
    return cached.parsed;
  }
  const raw = parseJsonString(currentRaw);
  if (!isPlainRecord(raw) || isExpired(raw.savedAt, nowMs)) {
    treeMemoryCache.set(scope, { raw: currentRaw, parsed: null });
    return null;
  }
  if (
    !Array.isArray(raw.folders) ||
    !raw.folders.every(isValidFolder) ||
    !Array.isArray(raw.roots) ||
    !raw.roots.every(isValidFolder) ||
    !isStringRecord(raw.bindings) ||
    !isStringRecord(raw.places)
  ) {
    treeMemoryCache.set(scope, { raw: currentRaw, parsed: null });
    return null;
  }
  const sectionIds = isStringRecord(raw.sectionIds) ? raw.sectionIds : {};
  const machines =
    Array.isArray(raw.machines) && raw.machines.every(isValidMachine)
      ? raw.machines
      : [];
  const projectGroups =
    Array.isArray(raw.projectGroups) &&
    raw.projectGroups.every(isValidProjectGroup)
      ? raw.projectGroups
      : [];
  const projectGroupMembers = isStringRecord(raw.projectGroupMembers)
    ? raw.projectGroupMembers
    : {};
  const parsed: CachedTreeData = {
    folders: raw.folders,
    roots: raw.roots,
    bindings: raw.bindings,
    places: raw.places,
    sidebarPlaces: isPlainRecord(raw.sidebarPlaces)
      ? Object.fromEntries(Object.entries(raw.sidebarPlaces).flatMap(([key, value]) => {
          const parsed = sidebarPlaceSchema.safeParse(value);
          return parsed.success ? [[key, parsed.data]] : [];
        }))
      : {},
    sectionIds,
    errors: [],
    machines,
    projectGroups,
    projectGroupMembers,
  };
  treeMemoryCache.set(scope, { raw: currentRaw, parsed });
  return parsed;
}

export function writeTreeSnapshot(
  scope: string | null,
  data: {
    folders?: Folder[];
    roots?: Folder[];
    bindings?: Record<string, string>;
    places?: Record<string, string>;
    sidebarPlaces?: Record<string, SidebarPlace>;
    sectionIds?: Record<string, string>;
    machines?: { id: string; name: string; connected: boolean }[];
    projectGroups?: ProjectGroup[];
    projectGroupMembers?: Record<string, string>;
  },
  nowMs = Date.now(),
): void {
  if (!scope) return;
  if (lastWrittenTreeRef.get(scope) === data) return;
  lastWrittenTreeRef.set(scope, data);
  const normalized: CachedTreeData = {
    folders: data.folders ?? [],
    roots: data.roots ?? [],
    bindings: data.bindings ?? {},
    places: data.places ?? {},
    sidebarPlaces: data.sidebarPlaces ?? {},
    sectionIds: data.sectionIds ?? {},
    errors: [],
    machines: data.machines ?? [],
    projectGroups: data.projectGroups ?? [],
    projectGroupMembers: data.projectGroupMembers ?? {},
  };
  const raw = scheduleIdleWrite(treeCachePrefix() + scope, {
    savedAt: nowMs,
    folders: normalized.folders,
    roots: normalized.roots,
    bindings: normalized.bindings,
    places: normalized.places,
    sidebarPlaces: normalized.sidebarPlaces,
    sectionIds: normalized.sectionIds,
    machines: normalized.machines,
    projectGroups: normalized.projectGroups,
    projectGroupMembers: normalized.projectGroupMembers,
  });
  treeMemoryCache.set(scope, { raw, parsed: normalized });
  liveTreeByScope.set(scope, normalized);
  emitLiveTree();
}

export function readPrefsSnapshot(
  scope: string | null,
  nowMs = Date.now(),
): CachedPrefsData | null {
  if (!scope) return null;
  const storageKey = prefsCachePrefix() + scope;
  const pending = pendingIdleWrites.get(storageKey);
  const currentRaw = pending ? pending.raw : readRaw(storageKey);
  const cached = prefsMemoryCache.get(scope);
  if (cached && cached.raw === currentRaw) {
    return cached.parsed;
  }
  const raw = parseJsonString(currentRaw);
  if (
    !isPlainRecord(raw) ||
    isExpired(raw.savedAt, nowMs) ||
    !isPlainRecord(raw.prefs) ||
    !isPlainRecord(raw.items)
  ) {
    prefsMemoryCache.set(scope, { raw: currentRaw, parsed: null });
    return null;
  }
  const parsed: CachedPrefsData = {
    prefs: raw.prefs as unknown as Prefs,
    items: raw.items as unknown as ItemStyles,
    stored: Boolean(raw.stored),
  };
  prefsMemoryCache.set(scope, { raw: currentRaw, parsed });
  return parsed;
}

export function writePrefsSnapshot(
  scope: string | null,
  sourceRef: unknown,
  data: CachedPrefsData,
  nowMs = Date.now(),
): void {
  if (!scope) return;
  if (sourceRef !== undefined && lastWrittenPrefsRef.get(scope) === sourceRef) {
    return;
  }
  lastWrittenPrefsRef.set(scope, sourceRef);
  const raw = scheduleIdleWrite(prefsCachePrefix() + scope, {
    savedAt: nowMs,
    prefs: data.prefs,
    items: data.items,
    stored: data.stored,
  });
  prefsMemoryCache.set(scope, { raw, parsed: data });
}
