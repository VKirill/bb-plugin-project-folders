import type { useSdk } from "@get-bb/plugin-sdk/app";
import { listAll } from "../../../list-all";

type Threads = ReturnType<typeof useSdk>["threads"];
type Snapshot = Awaited<ReturnType<Threads["tabs"]["get"]>>;
export type Tab = Snapshot["tabs"][number];

export function fileKey(tab: Tab, project: string): string | null {
  const owner = tab.kind === "plugin-panel" ? tab.fileOpenerOwner : tab;
  if (!owner) return null;
  switch (owner.kind) {
    case "workspace-file-preview": {
      if (
        !owner.environmentId ||
        (owner.projectId && owner.projectId !== project)
      )
        return null;
      const file = "tab" in owner ? owner.tab : owner;
      return JSON.stringify([
        owner.kind,
        owner.environmentId,
        file.path,
        file.source.kind,
        file.source.kind === "merge-base" ? file.source.ref : null,
      ]);
    }
    case "host-file-preview": {
      // bb stores host-relative previews either with an explicit machine
      // or with the exact original thread + environment. Never infer the current host.
      const scope = owner.hostId
        ? ["host", owner.hostId]
        : owner.environmentId && owner.threadId
          ? ["environment", owner.environmentId, owner.threadId]
          : null;
      return scope
        ? JSON.stringify([
            owner.kind,
            scope,
            "tab" in owner ? owner.tab.path : owner.path,
          ])
        : null;
    }
    case "thread-storage-file-preview":
      return owner.threadId
        ? JSON.stringify([
            owner.kind,
            owner.threadId,
            "tab" in owner ? owner.tab.path : owner.path,
          ])
        : null;
    default:
      return null;
  }
}

export function mergeFiles(
  tabs: Tab[],
  incoming: Iterable<Tab>,
  project: string,
) {
  const ids = new Set(tabs.map((t) => t.id));
  const keys = new Set(tabs.map((t) => fileKey(t, project)));
  const next = tabs.slice();
  for (const tab of incoming) {
    if (next.length >= 200) break;
    const key = fileKey(tab, project);
    if (!key || keys.has(key) || ids.has(tab.id)) continue;
    ids.add(tab.id);
    keys.add(key);
    next.push(tab);
  }
  return next;
}

async function others(
  threads: Threads,
  projectId: string,
  current: string,
  visit: (id: string) => Promise<void>,
  active: () => boolean,
) {
  const rows = await listAll((range) =>
    threads.list({ ...range, projectId, archived: false }),
  );
  const ids = rows
    .filter(
      (r) => r.projectId === projectId && r.id !== current && !r.archivedAt,
    )
    .map((r) => r.id);
  let i = 0;
  const errors: unknown[] = [];
  async function worker() {
    while (i < ids.length && active()) {
      const id = ids[i++]!;
      try {
        await visit(id);
      } catch (err) {
        errors.push(err);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(ids.length, 6) }, worker));
  if (errors.length)
    throw new Error(
      "Не удалось синхронизировать вкладки некоторых чатов (" +
        errors.length +
        ")",
    );
}

async function modify(
  threads: Threads,
  threadId: string,
  change: (tabs: Tab[]) => Tab[],
  active: () => boolean,
) {
  for (let attempt = 0; ; attempt++) {
    const snapshot = await threads.tabs.get({ threadId });
    const tabs = change(snapshot.tabs);
    if (!active() || tabs.length === snapshot.tabs.length) return snapshot;
    try {
      return await threads.tabs.update({
        threadId,
        expectedRevision: snapshot.revision,
        tabs,
      });
    } catch (err) {
      if (attempt >= 2 || (err as { status?: number })?.status !== 409)
        throw err;
    }
  }
}

// Run the fan-out beside BB, so remote clients only fetch the unique files.
// The server never writes tabs on panel open. A dismissed pane can ignore the result.
export async function collectFiles(
  threads: Threads,
  project: string,
  id: string,
) {
  const files = new Map<string, Tab>();
  await others(
    threads,
    project,
    id,
    async (threadId) => {
      const snapshot = await threads.tabs.get({ threadId });
      for (const tab of snapshot.tabs) {
        if (files.size >= 200) break;
        const key = fileKey(tab, project);
        if (key && !files.has(key)) files.set(key, tab);
      }
    },
    () => files.size < 200,
  );
  return Array.from(files.values());
}

// Pull on demand into this pane only. Other threads keep their own non-file tabs.
export async function pull(
  threads: Threads,
  project: string,
  id: string,
  active: () => boolean,
  known: Map<string, Tab>,
  readFiles: () => Promise<Tab[]>,
) {
  const [own, incoming] = await Promise.all([
    threads.tabs.get({ threadId: id }),
    readFiles(),
  ]);
  if (!active()) return;
  for (const tab of own.tabs) known.set(tab.id, tab);
  if (mergeFiles(own.tabs, incoming, project).length === own.tabs.length)
    return;
  const files = new Map(incoming.map((tab) => [fileKey(tab, project), tab]));
  const result = await modify(
    threads,
    id,
    (tabs) => {
      const stillOpen = new Set(tabs.map((t) => t.id));
      for (const tab of own.tabs)
        if (!stillOpen.has(tab.id)) files.delete(fileKey(tab, project) ?? "");
      return mergeFiles(tabs, files.values(), project);
    },
    active,
  );
  for (const tab of result.tabs) known.set(tab.id, tab);
}

// A UI removal is only a hint. Confirm it against bb's saved revision before
// propagating it. Switching views, changing opener or closing a panel is not a file close.
export async function changed(
  threads: Threads,
  project: string,
  id: string,
  known: Map<string, Tab>,
  added: string[],
  removed: string[],
  visible: () => string[] = () => [],
) {
  const closed = new Map<string, string>();
  for (const key of removed) {
    const tab = known.get(key);
    const identity = tab && fileKey(tab, project);
    if (identity) closed.set(key, identity);
  }
  if (!closed.size && !added.length) return;
  let snapshot = await threads.tabs.get({ threadId: id });
  // Native UI is optimistic. Bounded retries belong to this single user action.
  for (const delay of [80, 220, 500]) {
    const ids = new Set(snapshot.tabs.map((t) => t.id));
    if (
      !added.some((key) => !ids.has(key)) &&
      ![...closed.keys()].some((key) => ids.has(key))
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    snapshot = await threads.tabs.get({ threadId: id });
  }
  const keys = new Set(closed.values());
  for (const key of removed) known.delete(key);
  for (const tab of snapshot.tabs) {
    known.set(tab.id, tab);
    keys.delete(fileKey(tab, project) ?? "");
  }
  const opened = snapshot.tabs.filter(
    (t) => added.includes(t.id) && fileKey(t, project),
  );
  if (opened.length) {
    for (const other of new Set(visible())) {
      if (other === id) continue;
      await modify(
        threads,
        other,
        (tabs) => mergeFiles(tabs, opened, project),
        () => visible().includes(other),
      );
    }
  }
  if (!keys.size) return;
  await others(
    threads,
    project,
    id,
    async (threadId) => {
      await modify(
        threads,
        threadId,
        (tabs) => tabs.filter((t) => !keys.has(fileKey(t, project) ?? "")),
        () => true,
      );
    },
    () => true,
  );
}
