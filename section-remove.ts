import { listAll } from "./list-all";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { Folder } from "./server";
import { busyThread } from "./archive";
import { userError } from "./user-error";
import {
  hasReservedComponentRemote,
  sameRemotePath,
  withinRemoteNormalized as within,
} from "./remote-path";

export const sectionRemoveMode = ["archive", "unbind", "purge"] as const;
export type SectionRemoveMode = (typeof sectionRemoveMode)[number];

function isGroup(f: { kind?: string } | null | undefined) {
  return f?.kind === "group";
}

function withNestedGroups(all: Folder[], members: Folder[]): Folder[] {
  const ids = new Set(members.map((m) => m.id));
  const out = [...members];
  for (let added = true; added;) {
    added = false;
    for (const g of all)
      if (isGroup(g) && !ids.has(g.id) && g.parentId && ids.has(g.parentId)) {
        ids.add(g.id);
        out.push(g);
        added = true;
      }
  }
  return out;
}

async function threadInventory(bb: BbPluginApi, projectId: string) {
  const result: Awaited<ReturnType<typeof bb.sdk.threads.list>> = [];
  for (const archived of [false, true]) {
    for (let offset = 0; ; offset += 200) {
      const page = await bb.sdk.threads.list({
        projectId,
        includeHidden: true,
        archived,
        limit: 200,
        offset,
      });
      result.push(...page);
      if (page.length < 200) break;
    }
  }
  return result;
}

export async function removeSection(
  bb: BbPluginApi,
  deps: {
    folders: () => Folder[];
    /** Every registered path of a folder: its home plus each device copy. */
    registeredPaths: (folderId: string) => { hostId: string; path: string }[];
    root: (projectId: string, hostId: string) => Promise<Folder>;
    canonical?: (hostId: string, path: string) => string;
    sync: (id: string) => Promise<unknown>;
    pending: () => Promise<unknown>;
    pendingArchives: (projectId: string) => boolean;
    sectionMoving: (folderId: string) => boolean;
    chatMoving: () => boolean;
    dropMembers: (members: Folder[]) => void;
    forgetGithub: (hostId: string, path: string) => void;
    changed: () => void;
    archive: (folderId: string) => Promise<unknown>;
  },
  input: { folderId: string; mode: SectionRemoveMode },
) {
  const f = deps.folders().find((x) => x.id === input.folderId);
  if (!f || isGroup(f))
    throw userError("sec_group_no_folder", { section: f?.name ?? "" });
  if (deps.chatMoving()) throw userError("sec_chat_moves_pending", { section: f.name });
  if (deps.sectionMoving(f.id))
    throw userError("sec_section_move_unfinished", { section: f.name });
  if (deps.pendingArchives(f.projectId))
    throw userError("sec_archives_pending", { section: f.name });
  if (input.mode === "archive") {
    deps.forgetGithub(f.hostId, f.path);
    await deps.archive(f.id);
    return { ok: true as const, mode: input.mode };
  }

  const all = deps.folders();
  const members = withNestedGroups(
    all,
    all.filter(
      (c) =>
        !isGroup(c) &&
        c.projectId === f.projectId &&
        c.hostId === f.hostId &&
        (c.id === f.id ||
          (!sameRemotePath(c.path, f.path) && within(c.path, f.path))),
    ),
  );
  const memberIds = new Set(members.map((m) => m.id));
  if (
    all.some(
      (c) => c.parentId && memberIds.has(c.parentId) && !memberIds.has(c.id),
    )
  )
    throw userError("sec_members_elsewhere", { section: f.name });

  const otherProjects = await bb.sdk.projects.list();
  const nestedProject = otherProjects.some(
    (p) =>
      p.id !== f.projectId &&
      p.sources.some(
        (source) =>
          source.type === "local_path" &&
          source.hostId === f.hostId &&
          within(source.path, f.path),
      ),
  );
  if (input.mode === "purge" && nestedProject)
    throw userError("sec_nested_project_purge", { section: f.name });

  // Device folders that stay in the tree but sit at or inside this section's
  // folder: another section's home, or a secondary location registered with
  // section_path_set. The recursive removal would take their files along.
  // Read live, and again right before deleting: registrations can complete
  // while the preflight awaits.
  const retainedNow = () =>
    deps
      .folders()
      .flatMap((c) =>
        c.id === f.id || memberIds.has(c.id) || isGroup(c)
          ? []
          : deps
              .registeredPaths(c.id)
              .filter((r) => r.hostId === f.hostId && within(r.path, f.path))
              .map((r) => r.path),
      );
  if (input.mode === "purge" && retainedNow().length)
    throw userError("sec_purge_shared_path", { section: f.name, path: f.path });
  // The folder BB keeps for itself is never deleted, whatever case its
  // name was registered in.
  if (input.mode === "purge" && hasReservedComponentRemote(f.path))
    throw userError("srv_path_disk_root");

  const root = await deps.root(f.projectId, f.hostId);
  // The purge target must sit strictly below the project's own folder: the
  // root itself, however it is spelled, is not a folder anyone may delete.
  const insideProject =
    within(f.path, root.path) && !sameRemotePath(f.path, root.path);
  if (input.mode === "purge" && !insideProject)
    throw userError("sec_purge_not_in_project", { section: f.name, path: f.path });

  const envs = await listAll((p) => bb.sdk.environments.list(p));
  /** The environment's workspace, followed through finished relocations. */
  const workspaceOf = (e: { hostId: string; path: string | null }) =>
    e.path ? (deps.canonical?.(e.hostId, e.path) ?? e.path) : null;
  if (
    input.mode === "purge" &&
    envs.some(
      (e) =>
        e.projectId !== f.projectId &&
        e.hostId === f.hostId &&
        !!workspaceOf(e) &&
        within(workspaceOf(e)!, f.path) &&
        e.status === "ready",
    )
  )
    throw userError("sec_foreign_env", { path: f.path });
  const envIds = new Set(
    envs
      .filter((e) => {
        const workspace = workspaceOf(e);
        return e.hostId === f.hostId && !!workspace && within(workspace, f.path);
      })
      .map((e) => e.id),
  );
  // Chats working in a folder that stays — another section's device copy
  // under this one — keep their files and their chat; the rest of the
  // section's workspace goes with it.
  const retainedEnvIds = new Set(
    envs
      .filter((e) => {
        const workspace = workspaceOf(e);
        return !!workspace && retainedNow().some((r) => within(workspace, r));
      })
      .map((e) => e.id),
  );
  const threads = await threadInventory(bb, f.projectId);
  const dbPlaces = (
    bb.storage
      .database()
      .prepare("SELECT threadId, folderId FROM thread_places")
      .all() as { threadId: string; folderId: string | null }[]
  ).reduce<Record<string, string | null>>((acc, r) => {
    acc[r.threadId] = r.folderId;
    return acc;
  }, {});
  const selected = threads.filter((t) => {
    if (t.archivedAt) return false;
    if (dbPlaces[t.id] && memberIds.has(dbPlaces[t.id]!)) return true;
    if (!t.environmentId || !envIds.has(t.environmentId)) return false;
    return !retainedEnvIds.has(t.environmentId);
  });
  const ids = new Set(selected.map((t) => t.id));
  if (
    threads.some(
      (t) => t.parentThreadId && ids.has(t.parentThreadId) && !ids.has(t.id),
    )
  )
    throw userError("sec_children_outside", { section: f.name });
  if (
    selected.some(
      (t) =>
        ["active", "starting", "stopping", "pending"].includes(t.status) ||
        t.queuedWork !== "none" ||
        Object.values(t.activity).some((n) => n > 0),
    )
  )
    throw userError("sec_running_chats", {
      section: f.name,
      chat: (selected.find(busyThread) ?? selected[0]).title || "",
    });

  for (const t of selected) await deps.sync(t.id);
  await deps.pending();
  const remaining = [...selected];
  while (remaining.length) {
    const leaf =
      remaining.find(
        (t) => !remaining.some((c) => c.parentThreadId === t.id),
      ) ?? remaining[0];
    const live = await bb.sdk.threads.get({ threadId: leaf.id });
    if (["active", "starting", "pending", "stopping"].includes(live.status))
      throw userError("sec_chat_started_running", { chat: live.title || leaf.id });
    await bb.sdk.threads.stop({ threadId: leaf.id });
    if (input.mode === "purge")
      await bb.sdk.threads.delete({
        threadId: leaf.id,
        childThreadsConfirmed: false,
      });
    else await bb.sdk.threads.archive({ threadId: leaf.id });
    remaining.splice(remaining.indexOf(leaf), 1);
  }

  if (input.mode === "purge") {
    // The device lock keeps writers out during the preflight, but the
    // registrations are read once more right before deleting.
    if (retainedNow().length)
      throw userError("sec_purge_shared_path", { section: f.name, path: f.path });
    const exists = await bb.sdk.hosts.pathsExist({
      hostId: f.hostId,
      paths: [f.path],
    });
    if (exists.existence[f.path])
      await bb.sdk.files.remove({
        hostId: f.hostId,
        path: f.path,
        recursive: true,
      });
  }

  for (const m of members) if (!isGroup(m)) deps.forgetGithub(m.hostId, m.path);
  deps.dropMembers(members);
  deps.changed();
  return { ok: true as const, mode: input.mode };
}
