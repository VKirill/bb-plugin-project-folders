import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { listAll } from "../../../../list-all";
import { moveHostContract } from "../../../../move-contract";
import { withinRemote as within } from "../../../../remote-path";
import { relocationRequest } from "../../../../thread-move";
import { userError } from "../../../../user-error";
import type { MoveLinkItem } from "../contract";

interface StoredMoveRecord {
  id?: string;
  folderId?: string;
  projectId: string;
  hostId: string;
  source: string;
  destination: string;
  complete: boolean;
  symlinkRemoved?: boolean;
}

interface NormalizedRecord {
  readonly id: string;
  readonly kind: "project" | "section";
  readonly projectId: string;
  readonly folderId?: string;
  readonly hostId: string;
  readonly source: string;
  readonly destination: string;
  readonly raw: StoredMoveRecord;
}

const BUSY_STATUSES = new Set(["active", "starting", "stopping", "pending"]);

function isThreadBusyForMove(thread: {
  status: string;
  queuedWork?: string;
  activity?: Record<string, number>;
}): boolean {
  if (BUSY_STATUSES.has(thread.status)) return true;
  if (thread.queuedWork && thread.queuedWork !== "none") return true;
  if (thread.activity && Object.values(thread.activity).some((n) => n > 0)) {
    return true;
  }
  return false;
}

export function createCleanMoveService(
  bb: BbPluginApi,
  deps: {
    readonly changed: () => void;
  },
) {
  const db = bb.storage.database();
  const host = bb.hosts.experimental_client({ contract: moveHostContract });

  function loadCompletedRecords(projectIdFilter?: string): NormalizedRecord[] {
    const out: NormalizedRecord[] = [];
    for (const row of db
      .prepare("SELECT id, data FROM project_moves")
      .all() as { id: string; data: string }[]) {
      try {
        const parsed = JSON.parse(row.data) as StoredMoveRecord;
        if (!parsed.complete || parsed.symlinkRemoved) continue;
        if (projectIdFilter && parsed.projectId !== projectIdFilter) continue;
        out.push({
          id: parsed.id ?? row.id,
          kind: "project",
          projectId: parsed.projectId,
          hostId: parsed.hostId,
          source: parsed.source,
          destination: parsed.destination,
          raw: parsed,
        });
      } catch {
        // Ignore malformed legacy journal rows.
      }
    }
    for (const row of db
      .prepare("SELECT folderId, data FROM section_moves")
      .all() as { folderId: string; data: string }[]) {
      try {
        const parsed = JSON.parse(row.data) as StoredMoveRecord;
        if (!parsed.complete || parsed.symlinkRemoved) continue;
        if (projectIdFilter && parsed.projectId !== projectIdFilter) continue;
        out.push({
          id: parsed.folderId ?? row.folderId,
          kind: "section",
          projectId: parsed.projectId,
          folderId: parsed.folderId ?? row.folderId,
          hostId: parsed.hostId,
          source: parsed.source,
          destination: parsed.destination,
          raw: parsed,
        });
      } catch {
        // Ignore malformed legacy journal rows.
      }
    }
    return out;
  }

  function findRecord(
    kind: "project" | "section",
    id: string,
  ): NormalizedRecord | null {
    return (
      loadCompletedRecords().find((rec) => rec.kind === kind && rec.id === id) ??
      null
    );
  }

  function markSymlinkRemoved(rec: NormalizedRecord): void {
    const updated = { ...rec.raw, symlinkRemoved: true };
    if (rec.kind === "project") {
      db.prepare("UPDATE project_moves SET data=? WHERE id=?").run(
        JSON.stringify(updated),
        rec.id,
      );
    } else {
      db.prepare("UPDATE section_moves SET data=? WHERE folderId=?").run(
        JSON.stringify(updated),
        rec.id,
      );
    }
  }

  async function collectAffectedThreads(rec: NormalizedRecord) {
    const envs = await listAll((p) => bb.sdk.environments.list(p));
    const matchingEnvPath = new Map<string, string>();
    for (const env of envs) {
      if (
        env.projectId === rec.projectId &&
        env.hostId === rec.hostId &&
        env.path &&
        within(env.path, rec.source)
      ) {
        matchingEnvPath.set(env.id, env.path);
      }
    }

    const activeIdle: {
      threadId: string;
      environmentId: string;
      oldPath: string;
      newPath: string;
    }[] = [];
    let busyCount = 0;
    let archivedCount = 0;

    if (matchingEnvPath.size === 0) {
      return { activeIdle, busyCount, archivedCount };
    }

    for (const archived of [false, true]) {
      for (let offset = 0; ; offset += 200) {
        const threads = await bb.sdk.threads.list({
          projectId: rec.projectId,
          archived,
          includeHidden: true,
          limit: 200,
          offset,
        });
        for (const thread of threads) {
          if (!thread.environmentId) continue;
          const oldPath = matchingEnvPath.get(thread.environmentId);
          if (!oldPath) continue;
          if (archived || thread.archivedAt != null) {
            archivedCount += 1;
            continue;
          }
          if (isThreadBusyForMove(thread)) {
            busyCount += 1;
            continue;
          }
          const newPath = rec.destination + oldPath.slice(rec.source.length);
          activeIdle.push({
            threadId: thread.id,
            environmentId: thread.environmentId,
            oldPath,
            newPath,
          });
        }
        if (threads.length < 200) break;
      }
    }

    return { activeIdle, busyCount, archivedCount };
  }

  async function listLinks(input?: {
    projectId?: string;
  } | null): Promise<MoveLinkItem[]> {
    const records = loadCompletedRecords(input?.projectId);
    if (records.length === 0) return [];
    const hosts = await bb.sdk.hosts.list().catch(() => []);
    const connectedHosts = new Set(
      hosts.filter((h) => h.status === "connected").map((h) => h.id),
    );
    const items: MoveLinkItem[] = [];
    for (const rec of records) {
      let linkExists = false;
      if (connectedHosts.has(rec.hostId)) {
        try {
          const status = await host.call(
            "link_status",
            { source: rec.source, destination: rec.destination },
            { hostId: rec.hostId },
          );
          linkExists = status.isLink;
        } catch {
          linkExists = false;
        }
      }
      if (!linkExists) continue;
      const stats = await collectAffectedThreads(rec);
      items.push({
        id: rec.id,
        kind: rec.kind,
        projectId: rec.projectId,
        ...(rec.folderId ? { folderId: rec.folderId } : {}),
        hostId: rec.hostId,
        source: rec.source,
        destination: rec.destination,
        linkExists,
        activeChatsOnOldPath: stats.activeIdle.length + stats.busyCount,
        busyChatsOnOldPath: stats.busyCount,
        archivedChatsOnOldPath: stats.archivedCount,
      });
    }
    return items;
  }

  async function tryDirectDirectoryUpdate(
    threadId: string,
    expectedEnvironmentId: string,
    path: string,
  ): Promise<boolean> {
    try {
      const updated = await bb.sdk.threads.update({
        threadId,
        experimental_directory: { path, expectedEnvironmentId },
      } as Parameters<typeof bb.sdk.threads.update>[0]);
      const nextEnvId = updated.environmentId;
      if (!nextEnvId) return false;
      const env = await bb.sdk.environments.get({ environmentId: nextEnvId });
      return env.path === path;
    } catch {
      return false;
    }
  }

  async function migrateChats(input: {
    kind: "project" | "section";
    id: string;
  }) {
    const rec = findRecord(input.kind, input.id);
    if (!rec) throw userError("srv_move_link_not_found");
    const stats = await collectAffectedThreads(rec);
    let direct = 0;
    let requested = 0;
    let failed = 0;
    for (const item of stats.activeIdle) {
      const switched = await tryDirectDirectoryUpdate(
        item.threadId,
        item.environmentId,
        item.newPath,
      );
      if (switched) {
        direct += 1;
        continue;
      }
      try {
        await bb.sdk.threads.send({
          threadId: item.threadId,
          mode: "start",
          input: [
            {
              type: "text",
              text: relocationRequest(item.newPath),
              mentions: [],
              visibility: "agent-only",
            },
          ],
        });
        requested += 1;
      } catch {
        failed += 1;
      }
    }
    deps.changed();
    return {
      requested,
      direct,
      skippedBusy: stats.busyCount,
      failed,
    };
  }

  async function unlinkSymlink(input: {
    kind: "project" | "section";
    id: string;
    force?: boolean;
  }) {
    const rec = findRecord(input.kind, input.id);
    if (!rec) throw userError("srv_move_link_not_found");
    if (!input.force) {
      const stats = await collectAffectedThreads(rec);
      const activeTotal = stats.activeIdle.length + stats.busyCount;
      if (activeTotal > 0) {
        throw userError("srv_move_link_active_chats", {
          count: String(activeTotal),
        });
      }
    }
    const res = await host.call(
      "unlink_link",
      { source: rec.source, destination: rec.destination },
      { hostId: rec.hostId },
    );
    markSymlinkRemoved(rec);
    deps.changed();
    return { ok: true as const, removed: res.removed };
  }

  return {
    listLinks,
    migrateChats,
    unlinkSymlink,
  };
}
