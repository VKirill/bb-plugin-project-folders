import { useEffect, useRef } from "react";
import {
  experimental_usePanelTabs,
  experimental_useThread,
  useRealtime,
  useRealtimeConnectionState,
  useRpc,
  type ExperimentalThreadHeaderRowProps,
} from "@get-bb/plugin-sdk/app";
import { usePrefs } from "../../../../prefs-store";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import { showPluginError } from "../../../shared/ui/notify";
import {
  SHARED_FILES_CHANNEL,
  sharedFilesSignal,
  type sharedFilesRpc,
} from "../contract";
import { setBounded } from "../models/bounded-map";

// BB's panel store can still expose the previous chat's immutable snapshot
// on the first render after navigation. Check it against the saved keys before reporting closes.
const snapshotOwners = new WeakMap<object, string>();

const PENDING_REMOVAL_LIMIT = 200;

interface PaneState {
  inherited: boolean;
  candidate?: {
    ids: string[];
    removed: Map<string, string | null>;
    /** Version at the panel change, before watch can observe newer opens. */
    base: number;
  };
  keys: string[];
  paths: Map<string, string>;
  /** Tabs removed while the initial watch or a pull was still pending. */
  pendingRemoved: Map<string, string | null>;
  watchDone: boolean;
  pendingPulls: number;
  pullRequested: boolean;
  /** Identifies this mounted pane, whose reports reach the server in order. */
  paneId: string;
  /** The newest project version this pane has heard of. */
  version: number;
  queue: Promise<void>;
}

// Only currently open panes receive immediate copies. Closed panes still track
// key diffs, because collapsing a panel and closing a file are different actions.
const visiblePanes = new Set<{ project: string; id: string }>();

function isFileOpenerParams(params: unknown): boolean {
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    return false;
  }
  const row = params as { path?: unknown; source?: unknown };
  if (typeof row.path !== "string" || row.path.length === 0) return false;
  if (!row.source || typeof row.source !== "object" || Array.isArray(row.source)) {
    return false;
  }
  const kind = (row.source as { kind?: unknown }).kind;
  return kind === "workspace" || kind === "host" || kind === "thread-storage";
}

function isSharedPanelTab(tab: {
  detail: { kind: string; path?: unknown; params?: unknown };
}): boolean {
  if (tab.detail.kind === "file") return true;
  return tab.detail.kind === "plugin" && isFileOpenerParams(tab.detail.params);
}

function sharedTabPath(tab: {
  detail: { kind: string; path?: unknown; params?: unknown };
}): string | null {
  if (tab.detail.kind === "file") {
    return typeof tab.detail.path === "string" && tab.detail.path.length > 0
      ? tab.detail.path
      : null;
  }
  if (tab.detail.kind === "plugin" && isFileOpenerParams(tab.detail.params)) {
    return (tab.detail.params as { path: string }).path;
  }
  return null;
}

function enqueue(
  state: PaneState,
  task: () => Promise<{ version: number }>,
) {
  state.queue = state.queue
    .then(task)
    .then(({ version }) => {
      state.version = Math.max(state.version, version);
    })
    .catch(showPluginError);
}

export function SharedFiles({
  threadId,
  projectId,
}: ExperimentalThreadHeaderRowProps) {
  const { prefs, loaded } = usePrefs();
  return projectId &&
    loaded &&
    prefs.view.sharedFiles &&
    typeof experimental_usePanelTabs === "function" &&
    typeof experimental_useThread === "function" &&
    hasRuntimeMember("experimental_usePanelTabs") &&
    hasRuntimeMember("experimental_useThread") ? (
    <Panel key={threadId} project={projectId} id={threadId} />
  ) : null;
}

function Panel({ project, id }: { project: string; id: string }) {
  const { open, tabs } = experimental_usePanelTabs();
  const thread = experimental_useThread(id);
  const active =
    thread.status === "ready" && thread.thread.archivedAt === null;
  const rpc = useRpc<typeof sharedFilesRpc>();
  const previousOwner = snapshotOwners.get(tabs);
  const inherited = previousOwner !== undefined && previousOwner !== id;
  useEffect(() => {
    if (!inherited) snapshotOwners.set(tabs, id);
  }, [tabs, id, inherited]);
  const sharedTabs = tabs.filter(isSharedPanelTab);
  const signature = JSON.stringify(sharedTabs.map((tab) => tab.key));
  const tabPaths = new Map<string, string>();
  for (const tab of sharedTabs) {
    const path = sharedTabPath(tab);
    if (path) tabPaths.set(tab.key, path);
  }
  const stateRef = useRef<PaneState | null>(null);
  if (stateRef.current === null) {
    stateRef.current = {
      inherited: inherited && sharedTabs.length > 0,
      keys: JSON.parse(signature) as string[],
      paths: tabPaths,
      pendingRemoved: new Map(),
      watchDone: false,
      pendingPulls: 0,
      pullRequested: false,
      // randomUUID needs https, which BB on a local network may not have.
      paneId: `${Date.now()}-${Math.random()}`,
      version: 0,
      queue: Promise.resolve(),
    };
  }

  useRealtime(SHARED_FILES_CHANNEL, (payload) => {
    const signal = sharedFilesSignal.safeParse(payload);
    const state = stateRef.current;
    if (!state || !signal.success || signal.data.projectId !== project) return;
    state.version = Math.max(state.version, signal.data.version);
  });

  // On mount, and again after a reconnect, which can have missed signals.
  const connected = useRealtimeConnectionState() === "connected";
  useEffect(() => {
    const state = stateRef.current;
    if (!state || !active || !connected) return;
    enqueue(state, async () => {
      const result = await rpc.call("project_file_tabs_watch", {
        projectId: project,
        threadId: id,
        ...(state.candidate || state.inherited
          ? { inheritedIds: state.candidate?.ids ?? state.keys }
          : {}),
      });
      state.watchDone = true;
      // Watch can finish before the panel updates. Only accept an inherited
      // list as the baseline if the new chat actually saved those keys.
      const candidate = state.candidate;
      state.candidate = undefined;
      if (result.inheritedSaved) {
        state.inherited = false;
        if (candidate?.removed.size) {
          for (const [key, path] of candidate.removed) {
            setBounded(state.pendingRemoved, key, path, PENDING_REMOVAL_LIMIT);
          }
          // Run inside the watch task so the queued pull cannot overtake us.
          return reportChange(
            state,
            [],
            [...candidate.removed.keys()],
            candidate.base,
          );
        }
      }
      return result;
    });
  }, [active, connected, project, id, rpc]);

  useEffect(() => {
    if (!open || !active) return;
    const pane = { project, id };
    visiblePanes.add(pane);
    return () => {
      visiblePanes.delete(pane);
    };
  }, [open, active, project, id]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    if (!open) {
      state.pullRequested = false;
      return;
    }
    if (!active || state.pullRequested) return;
    state.pullRequested = true;
    state.pendingPulls += 1;
    // A close may already be saved before watch gets its first snapshot,
    // including tabs opened and closed across intermediate renders.
    enqueue(state, () => {
      state.pendingPulls = Math.max(0, state.pendingPulls - 1);
      const removed = Array.from(state.pendingRemoved.keys());
      const pathEntries: [string, string][] = [];
      for (const [key, path] of state.pendingRemoved) {
        if (path) pathEntries.push([key, path]);
      }
      if (state.pendingPulls === 0) state.pendingRemoved.clear();
      return rpc.call("project_file_tabs_pull", {
        projectId: project,
        threadId: id,
        ...(removed.length ? { removed } : {}),
        ...(pathEntries.length
          ? { removedPaths: Object.fromEntries(pathEntries) }
          : {}),
      });
    });
  }, [open, active, project, id, rpc]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    const keys = JSON.parse(signature) as string[];
    if (!active || (state.inherited && !inherited)) {
      if (active && !state.watchDone) {
        state.candidate = {
          ids: state.keys,
          removed: new Map(),
          base: state.version,
        };
        for (const key of state.keys) {
          if (!keys.includes(key))
            state.candidate.removed.set(key, state.paths.get(key) ?? null);
        }
      }
      state.inherited = inherited;
      state.keys = keys;
      state.paths = tabPaths;
      return;
    }
    const added = keys.filter((key) => !state.keys.includes(key));
    const removed = state.keys.filter((key) => !keys.includes(key));
    if (!added.length && !removed.length) {
      state.paths = tabPaths;
      return;
    }
    if (!state.watchDone || state.pendingPulls > 0) {
      for (const key of removed) {
        setBounded(
          state.pendingRemoved,
          key,
          state.paths.get(key) ?? null,
          PENDING_REMOVAL_LIMIT,
        );
      }
    }
    if (added.length) {
      // Only cancel when the exact same tab key reopens; another viewer ID for
      // the same path may be a different revision (e.g. working tree vs HEAD).
      for (const key of added) {
        state.candidate?.removed.delete(key);
        state.pendingRemoved.delete(key);
      }
    }
    state.keys = keys;
    state.paths = tabPaths;
    const base = state.version;
    enqueue(state, () => reportChange(state, added, removed, base));
  }, [signature, inherited, active, project, id, rpc]);

  function reportChange(
    state: PaneState,
    added: string[],
    removed: string[],
    base: number,
  ) {
    return rpc.call("project_file_tabs_changed", {
      projectId: project,
      threadId: id,
      added,
      removed,
      visible: Array.from(visiblePanes)
        .filter((pane) => pane.project === project)
        .map((pane) => pane.id)
        .slice(0, 200),
      base,
      paneId: state.paneId,
    });
  }

  return null;
}
