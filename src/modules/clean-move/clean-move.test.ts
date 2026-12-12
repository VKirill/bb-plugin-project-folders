import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import {
  checkCompatibilityLink,
  moveDirectory,
  unlinkCompatibilityLink,
} from "../../../move-files";
import plugin from "../../../server";

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "pf-clean-move-")));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("move-files clean move & symlink unlink", () => {
  it("moves a directory without leaving a symlink when leaveSymlink is false", async () => {
    if (process.platform === "win32") return;
    const base = makeTempDir();
    const src = path.join(base, "old");
    const dst = path.join(base, "new");
    mkdirSync(src);
    writeFileSync(path.join(src, "hello.txt"), "ok");

    const res = await moveDirectory({ source: src, destination: dst, leaveSymlink: false });
    expect(res.moved).toBe(true);
    expect(() => lstatSync(src)).toThrow();
    expect(lstatSync(dst).isDirectory()).toBe(true);
    expect(await checkCompatibilityLink({ source: src, destination: dst })).toEqual({
      isLink: false,
    });
  });

  it("checks and unlinks only a verified compatibility symlink", async () => {
    if (process.platform === "win32") return;
    const base = makeTempDir();
    const src = path.join(base, "old");
    const dst = path.join(base, "new");
    const other = path.join(base, "other");
    mkdirSync(src);
    mkdirSync(other);

    await moveDirectory({ source: src, destination: dst });
    expect(lstatSync(src).isSymbolicLink()).toBe(true);
    expect(await checkCompatibilityLink({ source: src, destination: dst })).toEqual({
      isLink: true,
    });
    expect(await checkCompatibilityLink({ source: src, destination: other })).toEqual({
      isLink: false,
    });
    await expect(
      unlinkCompatibilityLink({ source: src, destination: other }),
    ).rejects.toThrow();
    await expect(
      unlinkCompatibilityLink({ source: dst, destination: other }),
    ).rejects.toThrow();

    expect(await unlinkCompatibilityLink({ source: src, destination: dst })).toEqual({
      removed: true,
    });
    expect(() => lstatSync(src)).toThrow();
    expect(lstatSync(dst).isDirectory()).toBe(true);
  });

  it("refuses to unlink a symlink pointing to a non-directory", async () => {
    if (process.platform === "win32") return;
    const base = makeTempDir();
    const link = path.join(base, "link");
    const file = path.join(base, "file.txt");
    writeFileSync(file, "data");
    symlinkSync(file, link);
    await expect(
      unlinkCompatibilityLink({ source: link, destination: file }),
    ).rejects.toThrow();
  });
});

describe("clean-move server RPCs", () => {
  it("lists active compatibility links, migrates idle chats, and unlinks safely", async () => {
    let linkExists = true;
    const sent: { threadId: string; text: string }[] = [];
    let activePath = "/work/old";
    let busyThreadStatus = "active";
    const hostCalls: { method: string; input: Record<string, unknown> }[] = [];

    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      sdk: {
        projects: {
          list: async () =>
            [
              {
                id: "p1",
                name: "Demo",
                sources: [
                  {
                    id: "s1",
                    type: "local_path",
                    hostId: "h1",
                    path: "/work/old",
                    isDefault: true,
                  },
                ],
              },
            ] as never,
          sources: {
            update: async () => ({}) as never,
          },
        },
        hosts: {
          list: async () =>
            [{ id: "h1", name: "Mac", status: "connected" }] as never,
          pathsExist: async () => ({ existence: {} }),
        },
        environments: {
          list: async () =>
            [
              { id: "e1", projectId: "p1", hostId: "h1", path: activePath },
              { id: "e2", projectId: "p1", hostId: "h1", path: "/work/old" },
            ] as never,
          get: async ({ environmentId }: { environmentId: string }) =>
            ({ id: environmentId, path: activePath }) as never,
        },
        threads: {
          list: async ({ archived }: { archived?: boolean }) =>
            (archived
              ? [{ id: "t-arch", projectId: "p1", environmentId: "e2", archivedAt: 1, status: "idle", queuedWork: "none", activity: {} }]
              : [
                  { id: "t-idle", projectId: "p1", environmentId: "e1", archivedAt: null, status: "idle", queuedWork: "none", activity: {} },
                  { id: "t-busy", projectId: "p1", environmentId: "e2", archivedAt: null, status: busyThreadStatus, queuedWork: "none", activity: {} },
                ]) as never,
          stop: async () => ({}) as never,
          update: async () => {
            throw new Error("unsupported");
          },
          send: (async ({
            threadId,
            input,
          }: {
            threadId: string;
            input: { text?: string }[];
          }) => {
            sent.push({ threadId, text: input[0]?.text ?? "" });
            return {};
          }) as never,
        },
        files: {
          write: async () => ({ outcome: "written", sha256: "x", sizeBytes: 1 }),
        },
      },
    });
    h.bb.hosts.experimental_client = (() => ({
      call: vi.fn(async (method: string, input: Record<string, unknown>) => {
        hostCalls.push({ method, input });
        if (method === "link_status") return { isLink: linkExists };
        if (method === "unlink_link") {
          linkExists = false;
          return { removed: true };
        }
        return { source: input.source, destination: input.destination, moved: true };
      }),
    })) as never;

    await plugin(h.bb);
    try {
      const call = h.harness.behavior.callRpc;
      const db = h.bb.storage.database();
      db.prepare("INSERT INTO project_moves VALUES (?,?)").run(
        "m1",
        JSON.stringify({
          id: "m1",
          projectId: "p1",
          hostId: "h1",
          sourceId: "s1",
          source: "/work/old",
          destination: "/work/new",
          complete: true,
          error: null,
        }),
      );

      const links = (await call("move_links_list", null)) as {
        id: string;
        activeChatsOnOldPath: number;
        busyChatsOnOldPath: number;
        archivedChatsOnOldPath: number;
      }[];
      expect(links).toHaveLength(1);
      expect(links[0]).toMatchObject({
        id: "m1",
        activeChatsOnOldPath: 2,
        busyChatsOnOldPath: 1,
        archivedChatsOnOldPath: 1,
      });

      const migrated = (await call("move_migrate_chats", {
        kind: "project",
        id: "m1",
      })) as { requested: number; direct: number; skippedBusy: number; failed: number };
      expect(migrated).toEqual({
        requested: 1,
        direct: 0,
        skippedBusy: 1,
        failed: 0,
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]!.threadId).toBe("t-idle");
      expect(sent[0]!.text).toContain("/work/new");

      // Without force, unlinking while active chats remain is refused.
      await expect(
        call("move_unlink_symlink", { kind: "project", id: "m1" }),
      ).rejects.toThrow();

      // Force unlink removes the symlink and marks the move record cleaned.
      const unlinked = (await call("move_unlink_symlink", {
        kind: "project",
        id: "m1",
        force: true,
      })) as { ok: true; removed: boolean };
      expect(unlinked).toEqual({ ok: true, removed: true });
      expect(hostCalls.some((c) => c.method === "unlink_link")).toBe(true);
      expect(await call("move_links_list", null)).toEqual([]);

      // Move without symlink passes leaveSymlink: false and leaves no active link record.
      db.prepare("DELETE FROM project_moves").run();
      busyThreadStatus = "idle";
      await call("project_move", {
        projectId: "p1",
        hostId: "h1",
        destination: "/work/clean",
        leaveSymlink: false,
      });
      const moveCall = hostCalls.find((c) => c.method === "move");
      expect(moveCall?.input).toMatchObject({
        source: "/work/old",
        destination: "/work/clean",
        leaveSymlink: false,
      });
    } finally {
      await h.harness.lifecycle.dispose();
    }
  });
});
