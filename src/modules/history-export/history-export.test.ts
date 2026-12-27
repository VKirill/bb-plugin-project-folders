import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin from "../../../server";
import {
  DELETE_FINALIZE_MAX_WAIT_MS,
  decideDeleteFinalize,
} from "./models/finalize-policy";
import { posixAt } from "./host/posix-directory";
import { writeFileChunk } from "./host/write-file-chunk";
import { createDeleteFinalizeHandler } from "./server/handlers/delete-finalize";
import { createDeleteFinalizeStore } from "./server/repositories/finalize-store";
import { exportNativeThreadFile } from "./server/services/thread-file-export";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.useRealTimers();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("finalize-policy & delete-finalize handler", () => {
  it("keeps returning wait after 24h timeout when doneAt is null and logs a warning", async () => {
    const now = 2_000_000_000;
    const firstAskedAt = now - DELETE_FINALIZE_MAX_WAIT_MS - 1_000;
    const decision = decideDeleteFinalize({
      exportEnabled: true,
      exportable: true,
      record: {
        threadId: "t1",
        firstAskedAt,
        doneAt: null,
        lastError: "offline",
      },
      now,
    });
    expect(decision).toEqual({
      action: "wait",
      reason: "timeout",
      isFirstAsk: false,
      lastError: "offline",
    });

    const host = createFakePluginHost({ pluginId: "project-folders" });
    const db = host.bb.storage.database();
    host.bb.storage.migrate(db, [
      "CREATE TABLE delete_finalize_state (threadId TEXT PRIMARY KEY, firstAskedAt INTEGER NOT NULL, doneAt INTEGER, lastError TEXT, deletedAt INTEGER, exportedUpdatedAt INTEGER)",
      "CREATE TABLE pending_native_exports (threadId TEXT PRIMARY KEY)",
    ]);
    const store = createDeleteFinalizeStore(db);
    store.recordFirstAsk("t1", firstAskedAt);
    store.recordError("t1", "offline");
    const enqueueFinalExport = vi.fn();
    const handler = createDeleteFinalizeHandler({
      bb: host.bb,
      store,
      isExportEnabled: () => true,
      isExportable: () => true,
      hasExportDestination: async () => true,
      enqueueFinalExport,
      now: () => now,
    });

    const result = await handler({ threadId: "t1", projectId: "p1" });
    expect(result).toEqual({ action: "wait" });
    expect(enqueueFinalExport).not.toHaveBeenCalled();
    expect(
      host.harness.inspection.logEntries.some(
        (entry) =>
          entry.level === "warn" &&
          entry.message.includes("timeout") &&
          entry.message.includes("offline"),
      ),
    ).toBe(true);
  });
});

describe("exportNativeThreadFile", () => {
  it("throws when threads.experimental_export is missing, host handler is missing, or final chunk is unconfirmed", async () => {
    const noExporterHost = createFakePluginHost({
      pluginId: "project-folders",
      experimental_hostEntry: true,
    });
    const plainApiWithoutExporter = {
      ...noExporterHost.bb,
      sdk: {
        ...noExporterHost.bb.sdk,
        threads: {},
      },
    } as never;
    await expect(
      exportNativeThreadFile({
        bb: plainApiWithoutExporter,
        threadId: "t1",
        hostId: "h1",
        directory: "/work/.bb/chats/t1",
        rootDirectory: "/work",
      }),
    ).rejects.toThrow(/srv_export_native_unavailable/);

    await expect(
      exportNativeThreadFile({
        bb: noExporterHost.bb,
        threadId: "t1",
        hostId: "h1",
        directory: "/work/.bb/chats/t1",
        rootDirectory: "/work",
      }),
    ).rejects.toThrow(/experimental_export/);

    const host = createFakePluginHost({
      pluginId: "project-folders",
      experimental_hostEntry: true,
      experimental_callHostRpc: async () => {
        throw new Error("No host handler registered");
      },
      sdk: {
        threads: {
          experimental_export: async () => new Uint8Array([1, 2, 3]),
        } as never,
      },
    });

    await expect(
      exportNativeThreadFile({
        bb: host.bb,
        threadId: "t1",
        hostId: "h1",
        directory: "/work/.bb/chats/t1",
        rootDirectory: "/work",
      }),
    ).rejects.toThrow(/No host handler/);

    const unconfirmedHost = createFakePluginHost({
      pluginId: "project-folders",
      experimental_hostEntry: true,
      experimental_callHostRpc: async () => ({
        path: "/work/.bb/chats/t1/t1.bb-thread",
        bytesWritten: 3,
        completed: false,
      }),
      sdk: {
        threads: {
          experimental_export: async () => new Uint8Array([1, 2, 3]),
        } as never,
      },
    });

    await expect(
      exportNativeThreadFile({
        bb: unconfirmedHost.bb,
        threadId: "t1",
        hostId: "h1",
        directory: "/work/.bb/chats/t1",
        rootDirectory: "/work",
      }),
    ).rejects.toThrow(/srv_export_native_unconfirmed/);
  });
});

describe("writeFileChunk path & symlink safety", () => {
  it.skipIf(process.platform !== "darwin")("creates and publishes relative to the open directory after a move", async () => {
    const root = await makeTempDir("pf-export-dirfd-");
    const dir = path.join(root, "initial");
    const moved = path.join(root, "moved");
    await mkdir(dir);
    const pin = await open(dir, "r");
    try {
      await rename(dir, moved);
      const args = ["chat.bb-thread", "0"];
      const id = await posixAt(pin, "write", "part.tmp", args, Buffer.from("archive"));
      await posixAt(pin, "publish", "part.tmp", [...args, String(id.dev), String(id.ino)]);
      expect(await readFile(path.join(moved, "chat.bb-thread"), "utf8")).toBe("archive");
      await expect(lstat(dir)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await pin.close();
    }
  });

  it("leaves a pre-existing regular temp file intact after exclusive creation fails", async () => {
    const directory = await makeTempDir("pf-export-existing-");
    const temp = path.join(directory, ".bb-export-upload_existing.tmp");
    await writeFile(temp, "retain");
    await expect(writeFileChunk({
      rootDirectory: directory, directory, fileName: "chat.bb-thread", uploadId: "upload_existing",
      chunkIndex: 0, dataBase64: "", final: true,
    })).rejects.toThrow();
    expect(await readFile(temp, "utf8")).toBe("retain");
  }, 30_000);

  it("publishes only one of two uploads competing for a new name", async () => {
    const directory = await makeTempDir("pf-export-publish-");
    const input = {
      rootDirectory: directory, directory, fileName: "chat.bb-thread",
      chunkIndex: 0, dataBase64: "", final: false, overwriteSameName: false,
    };
    const uploads = ["upload_race_a", "upload_race_b"];
    await Promise.all(uploads.map(uploadId => writeFileChunk({
      ...input, uploadId, dataBase64: Buffer.from(uploadId).toString("base64"),
    })));
    const results = await Promise.allSettled(uploads.map(uploadId =>
      writeFileChunk({ ...input, uploadId, chunkIndex: 1, final: true })));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await readFile(path.join(directory, input.fileName), "utf8"))
      .toBe(uploads[results.findIndex(result => result.status === "fulfilled")]);
    expect(String((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason))
      .toContain("srv_export_target_occupied");
  }, 30_000);

  it.each(["expiry", "abort"])("leaves a replacement file intact on %s", async (reason) => {
    const directory = await makeTempDir("pf-export-expiry-");
    const input = {
      rootDirectory: directory, directory, fileName: "chat.bb-thread", uploadId: `upload_expiry_${reason}`,
      chunkIndex: 0, dataBase64: "", final: false,
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const first = await writeFileChunk(input);
    await rename(first.path, path.join(directory, "retained-part"));
    await writeFile(first.path, "retain");
    if (reason === "abort") {
      await expect(writeFileChunk({ ...input, chunkIndex: 2 })).rejects.toThrow(/srv_export_file_invalid/);
    } else {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    }
    await expect(writeFileChunk({ ...input, chunkIndex: 1, final: true })).rejects.toThrow(/srv_export_file_invalid/);
    expect(await readFile(first.path, "utf8")).toBe("retain");
  });

  it.each(["expiry", "abort"])("removes untouched plugin-owned temp file on %s", async (reason) => {
    const directory = await makeTempDir("pf-export-cleanup-");
    const input = {
      rootDirectory: directory,
      directory,
      fileName: "chat.bb-thread",
      uploadId: `upload_cleanup_${reason}`,
      chunkIndex: 0,
      dataBase64: Buffer.from("partial").toString("base64"),
      final: false,
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const first = await writeFileChunk(input);
    expect(await readFile(first.path, "utf8")).toBe("partial");
    if (reason === "abort") {
      await expect(writeFileChunk({ ...input, chunkIndex: 2 })).rejects.toThrow(/srv_export_file_invalid/);
    } else {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      await vi.waitFor(async () => {
        await expect(lstat(first.path)).rejects.toMatchObject({ code: "ENOENT" });
      });
    }
    await expect(lstat(first.path)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects malformed base64 chunks before writing", async () => {
    const directory = await makeTempDir("pf-export-b64-");
    await expect(
      writeFileChunk({
        rootDirectory: directory,
        directory,
        fileName: "chat.bb-thread",
        uploadId: "upload_bad_b64",
        chunkIndex: 0,
        dataBase64: "not valid base64!!!",
        final: true,
      }),
    ).rejects.toThrow(/srv_export_file_invalid/);
    await expect(lstat(path.join(directory, ".bb-export-upload_bad_b64.tmp"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("writes multi-chunk files inside trusted rootDirectory and rejects path escapes", async () => {
    const root = await makeTempDir("pf-export-root-");
    const outside = await makeTempDir("pf-export-outside-");
    const chatsDir = path.join(root, ".bb", "chats", "t1");

    // Traversal outside trusted rootDirectory is rejected.
    await expect(
      writeFileChunk({
        rootDirectory: root,
        directory: path.join(root, "..", path.basename(outside)),
        fileName: "t1.bb-thread",
        uploadId: "upload_escape_1",
        chunkIndex: 0,
        dataBase64: Buffer.from("abc").toString("base64"),
        final: true,
      }),
    ).rejects.toThrow(/srv_export_file_invalid/);

    // Directory link inside rootDirectory pointing outside is rejected before writing.
    await mkdir(path.join(root, ".bb"), { recursive: true });
    await symlink(
      outside,
      path.join(root, ".bb", "escape-link"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(
      writeFileChunk({
        rootDirectory: root,
        directory: path.join(root, ".bb", "escape-link", "t1"),
        fileName: "t1.bb-thread",
        uploadId: "upload_symdir_1",
        chunkIndex: 0,
        dataBase64: Buffer.from("secret").toString("base64"),
        final: true,
      }),
    ).rejects.toThrow(/srv_export_file_invalid/);
    await expect(lstat(path.join(outside, "t1"))).rejects.toThrow();

    // Normal multi-chunk upload succeeds.
    const uploadId = "upload_valid_01";
    const chunk0 = await writeFileChunk({
      rootDirectory: root,
      directory: chatsDir,
      fileName: "t1.bb-thread",
      uploadId,
      chunkIndex: 0,
      dataBase64: Buffer.from("hello ").toString("base64"),
      final: false,
      overwriteSameName: true,
    });
    expect(chunk0.completed).toBe(false);
    const chunk1 = await writeFileChunk({
      rootDirectory: root,
      directory: chatsDir,
      fileName: "t1.bb-thread",
      uploadId,
      chunkIndex: 1,
      dataBase64: Buffer.from("world").toString("base64"),
      final: true,
      overwriteSameName: true,
    });
    expect(chunk1.completed).toBe(true);
    expect(await readFile(chunk1.path, "utf8")).toBe("hello world");
  });

  it.skipIf(process.platform === "win32")(
    "rejects symlinks at the temporary file and target file before writing",
    async () => {
      const root = await makeTempDir("pf-export-sym-root-");
      const outside = await makeTempDir("pf-export-sym-outside-");
      const chatsDir = path.join(root, ".bb", "chats", "t1");
      await mkdir(chatsDir, { recursive: true });

      const outsideTarget = path.join(outside, "pwned.txt");
      await writeFile(outsideTarget, "original");

      // Symlink at temp file path is rejected without writing to the link target.
      await symlink(
        outsideTarget,
        path.join(chatsDir, ".bb-export-upload_tmp_link.tmp"),
      );
      await expect(
        writeFileChunk({
          rootDirectory: root,
          directory: chatsDir,
          fileName: "t1.bb-thread",
          uploadId: "upload_tmp_link",
          chunkIndex: 0,
          dataBase64: Buffer.from("overwritten").toString("base64"),
          final: true,
        }),
      ).rejects.toThrow();
      expect(await readFile(outsideTarget, "utf8")).toBe("original");

      // Symlink at final target path is rejected BEFORE writing chunk 0.
      await symlink(outsideTarget, path.join(chatsDir, "symtarget.bb-thread"));
      await expect(
        writeFileChunk({
          rootDirectory: root,
          directory: chatsDir,
          fileName: "symtarget.bb-thread",
          uploadId: "upload_sym_target",
          chunkIndex: 0,
          dataBase64: Buffer.from("chunk0").toString("base64"),
          final: false,
          overwriteSameName: true,
        }),
      ).rejects.toThrow(/srv_export_target_occupied/);
      await expect(
        lstat(path.join(chatsDir, ".bb-export-upload_sym_target.tmp")),
      ).rejects.toThrow();

      // Replacing the directory with a symlink between chunks is rejected.
      const swapDir = path.join(root, ".bb", "chats", "t-swap");
      await writeFileChunk({
        rootDirectory: root,
        directory: swapDir,
        fileName: "t-swap.bb-thread",
        uploadId: "upload_dir_swap",
        chunkIndex: 0,
        dataBase64: Buffer.from("part1").toString("base64"),
        final: false,
      });
      const movedSwap = path.join(root, ".bb", "chats", "t-swap-old");
      await rename(swapDir, movedSwap);
      await symlink(outside, swapDir, "dir");
      await expect(
        writeFileChunk({
          rootDirectory: root,
          directory: swapDir,
          fileName: "t-swap.bb-thread",
          uploadId: "upload_dir_swap",
          chunkIndex: 1,
          dataBase64: Buffer.from("part2").toString("base64"),
          final: true,
        }),
      ).rejects.toThrow(/srv_export_file_invalid/);
      await expect(
        lstat(path.join(outside, "t-swap.bb-thread")),
      ).rejects.toThrow();
    },
  );
});

describe("server delete_finalize and archive queue durability", () => {
  // Queue timers are virtual, but the platform's archive helper and filesystem are real.
  const waitForArchive = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 10_000 });

  async function setupExportServer(worktreeMain?: () => string | null) {
    const rootDir = await makeTempDir("pf-srv-export-");
    const writes: unknown[] = [];
    let threadDeletedAt: number | null = 1_000;
    let threadUpdatedAt = 500;
    let timelineSeq = 10;
    let failProjectsLookup = false;
    let failThreadsLookup = false;
    let failEnvLookup = false;
    let failNativeHost = false;
    let disableNativeExporter = false;
    let nativePayload: Uint8Array = new Uint8Array([7, 8, 9]);

    const h = createFakePluginHost({
      pluginId: "project-folders",
      agentSkillIds: ["project-folders"],
      experimental_hostEntry: true,
      experimental_callHostRpc: async (call) => {
        if (call.method === "worktree_origins" && worktreeMain) {
          const { paths } = call.input as { paths: string[] };
          return { origins: paths.map((p) => ({ path: p, main: worktreeMain() })) };
        }
        if (call.method === "write_file_chunk") {
          if (failNativeHost) {
            throw new Error("No host handler registered");
          }
          return await writeFileChunk(call.input as never);
        }
        return {};
      },
      sdk: {
        projects: {
          list: async () => {
            if (failProjectsLookup) {
              throw new Error("projects lookup failed");
            }
            return [
              {
                id: "p1",
                name: "Test",
                sources: [
                  {
                    type: "local_path",
                    hostId: "h1",
                    path: rootDir,
                    isDefault: true,
                  },
                ],
              },
            ] as never;
          },
        },
        hosts: {
          list: async () =>
            [{ id: "h1", name: "Mac", status: "connected" }] as never,
        },
        environments: {
          list: async () => [],
          get: async () => {
            if (failEnvLookup) {
              throw new Error("environment offline");
            }
            return {
              id: "e1",
              projectId: "p1",
              hostId: "h1",
              path: rootDir,
            } as never;
          },
        },
        threads: {
          get: async ({ threadId }: { threadId: string }) => {
            if (failThreadsLookup) {
              throw new Error("threads lookup failed");
            }
            return {
              ...makeThreadResponse({
                id: threadId,
                projectId: "p1",
                environmentId: "e1",
              }),
              deletedAt: threadDeletedAt,
              updatedAt: threadUpdatedAt,
            };
          },
          timeline: async () => ({
            maxSeq: timelineSeq,
            rows: [{ id: `row-${timelineSeq}` }],
            timelinePage: { hasOlderRows: false, olderCursor: null },
          }),
          experimental_export: async () => nativePayload,
        } as never,
        files: {
          mkdir: async () => ({}) as never,
          read: async () => {
            throw new Error("ENOENT");
          },
          write: async (args) => {
            writes.push(args);
            return { outcome: "written", sha256: "sha", sizeBytes: 1 };
          },
          remove: async () => ({}),
        },
      },
    });
    await plugin(h.bb);
    return {
      h,
      rootDir,
      writes,
      setFailProjectsLookup: (v: boolean) => {
        failProjectsLookup = v;
      },
      setFailThreadsLookup: (v: boolean) => {
        failThreadsLookup = v;
      },
      setFailEnvLookup: (v: boolean) => {
        failEnvLookup = v;
      },
      setFailNativeHost: (v: boolean) => {
        failNativeHost = v;
      },
      setDisableNativeExporter: (v: boolean) => {
        disableNativeExporter = v;
        h.harness.inspection.sdk.stub(
          "threads.experimental_export" as never,
          (v ? undefined : async () => nativePayload) as never,
        );
      },
      getDisableNativeExporter: () => disableNativeExporter,
      setThreadState: (next: {
        deletedAt: number | null;
        updatedAt: number;
        seq: number;
        payload?: Uint8Array;
      }) => {
        threadDeletedAt = next.deletedAt;
        threadUpdatedAt = next.updatedAt;
        timelineSeq = next.seq;
        if (next.payload) nativePayload = next.payload;
      },
    };
  }

  it.each(["no workspace", "outside tree"])("releases a deletion with %s without exporting or retrying", async (scenario) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      const thread = vi.fn(async () => makeThreadResponse({
        id: "t1", projectId: "p1", environmentId: scenario === "no workspace" ? null : "e1",
      }));
      ctx.h.harness.inspection.sdk.stub("threads.get", thread);
      ctx.h.harness.inspection.sdk.stub("environments.get", async () => ({
        id: "e1", projectId: "p1", hostId: "h1", path: path.join(ctx.rootDir, "..", "unregistered"),
      }));
      const native = vi.fn(async () => new Uint8Array([1]));
      ctx.h.harness.inspection.sdk.stub("threads.experimental_export", native);
      const hook = ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      const ask = () => hook({ threadId: "t1", projectId: "p1" });
      expect(await ask()).toEqual({ action: "wait" });
      await vi.advanceTimersByTimeAsync(1_000);
      if (scenario === "outside tree") {
        // A prior miss is not permission to delete if today's project lookup fails.
        ctx.setFailProjectsLookup(true);
        vi.setSystemTime(Date.now() + DELETE_FINALIZE_MAX_WAIT_MS + 1);
        expect(await ask()).toEqual({ action: "wait" });
        ctx.setFailProjectsLookup(false);
      }
      expect(await ask()).toEqual({ action: "proceed" });
      expect(await ask()).toEqual({ action: "proceed" }); // Another hook may still be waiting.
      thread.mockClear();
      await vi.advanceTimersByTimeAsync(65_000);
      expect(thread).not.toHaveBeenCalled();
      expect(native).not.toHaveBeenCalled();
      for (const table of ["pending_native_exports", "pending_exports"]) {
        expect(ctx.h.bb.storage.database().prepare(`SELECT threadId FROM ${table} WHERE threadId='t1'`).get()).toBeFalsy();
      }
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("waits for a linked checkout's origin before treating it as outside the tree", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    let main: string | null = null;
    const ctx = await setupExportServer(() => main);
    try {
      const section = path.join(ctx.rootDir, "section");
      await mkdir(section);
      ctx.h.bb.storage.database().prepare(
        "INSERT INTO folders (id,projectId,hostId,name,path,sort) VALUES ('section','p1','h1','Section',?,0)",
      ).run(section);
      ctx.h.harness.inspection.sdk.stub("environments.get", async () => ({
        id: "e1", projectId: "p1", hostId: "h1", path: path.join(ctx.rootDir, "checkout"), isWorktree: true,
      }));
      const hook = ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      const ask = () => hook({ threadId: "t1", projectId: "p1" });
      expect(await ask()).toEqual({ action: "wait" });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await ask()).toEqual({ action: "wait" });
      main = section;
      expect(await ask()).toEqual({ action: "wait" });
      await waitForArchive(async () => expect(await ask()).toEqual({ action: "proceed" }));
      expect(await readFile(path.join(section, ".bb", "chats", "t1", "t1.bb-thread")))
        .toEqual(Buffer.from([7, 8, 9]));
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("exports a linked worktree created from the project root before delete_finalize proceeds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer(() => ctx.rootDir);
    try {
      ctx.h.harness.inspection.sdk.stub("environments.get", async () => ({
        id: "e1",
        projectId: "p1",
        hostId: "h1",
        path: path.join(ctx.rootDir, "..", "wt-from-root"),
        isWorktree: true,
      }));
      const hook = ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      const ask = () => hook({ threadId: "t1", projectId: "p1" });
      expect(await ask()).toEqual({ action: "wait" });
      await waitForArchive(async () => expect(await ask()).toEqual({ action: "proceed" }));
      expect(await readFile(path.join(ctx.rootDir, ".bb", "chats", "t1", "t1.bb-thread")))
        .toEqual(Buffer.from([7, 8, 9]));
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("exports a BB Harness thread using workEnvironmentIds before delete_finalize proceeds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      const section = path.join(ctx.rootDir, "harness-sec");
      await mkdir(section);
      ctx.h.bb.storage.database().prepare(
        "INSERT INTO folders (id,projectId,hostId,name,path,sort) VALUES ('harness-sec','p1','h1','Harness',?,0)",
      ).run(section);
      ctx.h.harness.inspection.sdk.stub("threads.get", async () => ({
        ...makeThreadResponse({ id: "t1", projectId: "p1", environmentId: null }),
        workEnvironmentIds: ["e_work"],
      }));
      ctx.h.harness.inspection.sdk.stub("environments.get", async (input: { environmentId: string }) => {
        if (input.environmentId === "e_work") {
          return { id: "e_work", projectId: "p1", hostId: "h1", path: section };
        }
        throw new Error("Environment not found");
      });
      const hook = ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      const ask = () => hook({ threadId: "t1", projectId: "p1" });
      expect(await ask()).toEqual({ action: "wait" });
      await waitForArchive(async () => expect(await ask()).toEqual({ action: "proceed" }));
      expect(await readFile(path.join(section, ".bb", "chats", "t1", "t1.bb-thread")))
        .toEqual(Buffer.from([7, 8, 9]));
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("requires a confirmed archive in the replaced section, without a manual placement", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      const section = path.join(ctx.rootDir, "section");
      await mkdir(section);
      ctx.h.bb.storage.database().prepare(
        "INSERT INTO folders (id,projectId,hostId,name,path,sort) VALUES ('section','p1','h1','Section',?,0)",
      ).run(section);
      let replaced: string | null = null;
      ctx.h.harness.inspection.sdk.stub("environments.get", async () => ({
        id: "e1", projectId: "p1", hostId: "h1", path: path.join(ctx.rootDir, "warm"),
        additionalPaths: replaced ? [{ path: "checkout", replaces: replaced }] : [],
      }));
      const hook = ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      const ask = () => hook({ threadId: "t1", projectId: "p1" });
      expect(await ask()).toEqual({ action: "wait" });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(ctx.h.bb.storage.database().prepare("SELECT doneAt FROM delete_finalize_state WHERE threadId='t1'").get())
        .toMatchObject({ doneAt: null });
      replaced = section;
      await vi.advanceTimersByTimeAsync(65_000);
      await waitForArchive(async () => expect(await ask()).toEqual({ action: "proceed" }));
      expect(await readFile(path.join(section, ".bb", "chats", "t1", "t1.bb-thread")))
        .toEqual(Buffer.from([7, 8, 9]));
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  }, 30_000);

  it("never resolves delete_finalize on transient environment/host errors and re-exports on repeated deletion after restore", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      const hook =
        ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      expect(hook).toBeTypeOf("function");

      // Transient error containing "environment" must NOT allow deletion.
      ctx.setFailEnvLookup(true);
      expect(await hook({ threadId: "t1", projectId: "p1" })).toEqual({
        action: "wait",
      });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await hook({ threadId: "t1", projectId: "p1" })).toEqual({
        action: "wait",
      });

      // Transient host handler error for .bb-thread must also keep waiting.
      ctx.setFailEnvLookup(false);
      ctx.setFailNativeHost(true);
      await vi.advanceTimersByTimeAsync(65_000);
      expect(await hook({ threadId: "t1", projectId: "p1" })).toEqual({
        action: "wait",
      });

      // Once host recovers and writes .bb-thread, delete_finalize proceeds.
      ctx.setFailNativeHost(false);
      await vi.advanceTimersByTimeAsync(65_000);
      await waitForArchive(async () => {
        expect(await hook({ threadId: "t1", projectId: "p1" })).toEqual({
          action: "proceed",
        });
      });
      const bbThreadPath = path.join(
        ctx.rootDir,
        ".bb",
        "chats",
        "t1",
        "t1.bb-thread",
      );
      expect(await readFile(bbThreadPath)).toEqual(Buffer.from([7, 8, 9]));

      // Simulate restore -> add message -> delete again (without emitting thread.deleted).
      ctx.setThreadState({
        deletedAt: 2_000,
        updatedAt: 1_500,
        seq: 20,
        payload: new Uint8Array([1, 2, 3, 4]),
      });
      expect(await hook({ threadId: "t1", projectId: "p1" })).toEqual({
        action: "wait",
      });
      await vi.advanceTimersByTimeAsync(1_000);
      await waitForArchive(async () => {
        expect(await hook({ threadId: "t1", projectId: "p1" })).toEqual({
          action: "proceed",
        });
      });
      expect(await readFile(bbThreadPath)).toEqual(Buffer.from([1, 2, 3, 4]));
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("persists the native .bb-thread export requirement across plugin restart after thread.archived", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    let currentHost = ctx.h;
    try {
      await ctx.h.harness.behavior.emitThreadEvent("thread.archived", {
        thread: makeThreadResponse({
          id: "t-arch",
          projectId: "p1",
          environmentId: "e1",
        }),
      });

      // Reload plugin before the 2s/immediate queue timer drains.
      const reloaded = await ctx.h.harness.lifecycle.reload(plugin);
      currentHost = reloaded as unknown as typeof ctx.h;
      reloaded.harness.inspection.sdk.stub("projects.list", async () => [
        {
          id: "p1",
          name: "Test",
          sources: [
            {
              type: "local_path",
              hostId: "h1",
              path: ctx.rootDir,
              isDefault: true,
            },
          ],
        },
      ]);
      reloaded.harness.inspection.sdk.stub("hosts.list", async () => [
        { id: "h1", name: "Mac", status: "connected" },
      ]);
      reloaded.harness.inspection.sdk.stub("environments.get", async () => ({
        id: "e1",
        projectId: "p1",
        hostId: "h1",
        path: ctx.rootDir,
      }));
      reloaded.harness.inspection.sdk.stub("threads.get", async () =>
        makeThreadResponse({
          id: "t-arch",
          projectId: "p1",
          environmentId: "e1",
        }),
      );
      reloaded.harness.inspection.sdk.stub("threads.timeline", async () => ({
        maxSeq: 5,
        rows: [{ id: "r1" }],
        timelinePage: { hasOlderRows: false, olderCursor: null },
      }));
      reloaded.harness.inspection.sdk.stub(
        "threads.experimental_export" as never,
        (async () => new Uint8Array([42, 43])) as never,
      );

      await vi.advanceTimersByTimeAsync(2_500);

      const exportedFile = path.join(
        ctx.rootDir,
        ".bb",
        "chats",
        "t-arch",
        "t-arch.bb-thread",
      );
      await waitForArchive(async () => {
        expect(await readFile(exportedFile)).toEqual(Buffer.from([42, 43]));
      });
    } finally {
      await currentHost.harness.lifecycle.dispose();
    }
  });

  it("blocks delete_finalize when projects.list fails, threads.get fails with stale doneAt, or experimental_export is missing", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      const hook =
        ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;

      // 1. projects.list failure for root chat must keep waiting (never srv_chat_not_in_tree).
      ctx.setFailProjectsLookup(true);
      expect(await hook({ threadId: "t-proj-err", projectId: "p1" })).toEqual({
        action: "wait",
      });
      await vi.advanceTimersByTimeAsync(65_000);
      expect(await hook({ threadId: "t-proj-err", projectId: "p1" })).toEqual({
        action: "wait",
      });
      ctx.setFailProjectsLookup(false);

      // 2. Missing threads.experimental_export must keep waiting.
      ctx.setDisableNativeExporter(true);
      await vi.advanceTimersByTimeAsync(65_000);
      expect(await hook({ threadId: "t-proj-err", projectId: "p1" })).toEqual({
        action: "wait",
      });
      ctx.setDisableNativeExporter(false);

      // 3. Once both recover, export completes and proceeds.
      await vi.advanceTimersByTimeAsync(65_000);
      await waitForArchive(async () => {
        expect(await hook({ threadId: "t-proj-err", projectId: "p1" })).toEqual({
          action: "proceed",
        });
      });

      // 4. Even with an existing doneAt record, if threads.get fails we MUST wait instead of trusting stale doneAt.
      ctx.setFailThreadsLookup(true);
      expect(await hook({ threadId: "t-proj-err", projectId: "p1" })).toEqual({
        action: "wait",
      });
      ctx.setFailThreadsLookup(false);
      expect(await hook({ threadId: "t-proj-err", projectId: "p1" })).toEqual({
        action: "proceed",
      });
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("recovers orphan pending_native_exports and delete_finalize_state rows when pending_exports is missing on restart", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    let currentHost = ctx.h;
    try {
      const db = ctx.h.bb.storage.database();
      // Simulate crash between writing native/finalize state and pending_exports.
      db.prepare("INSERT INTO pending_native_exports (threadId) VALUES (?)").run(
        "t-crash-native",
      );
      db.prepare(
        "INSERT INTO delete_finalize_state (threadId, firstAskedAt, doneAt, lastError, deletedAt, exportedUpdatedAt) VALUES (?, ?, NULL, NULL, ?, NULL)",
      ).run("t-crash-finalize", Date.now(), 1_000);

      const reloaded = await ctx.h.harness.lifecycle.reload(plugin);
      currentHost = reloaded as unknown as typeof ctx.h;
      reloaded.harness.inspection.sdk.stub("projects.list", async () => [
        {
          id: "p1",
          name: "Test",
          sources: [
            {
              type: "local_path",
              hostId: "h1",
              path: ctx.rootDir,
              isDefault: true,
            },
          ],
        },
      ]);
      reloaded.harness.inspection.sdk.stub("hosts.list", async () => [
        { id: "h1", name: "Mac", status: "connected" },
      ]);
      reloaded.harness.inspection.sdk.stub("environments.get", async () => ({
        id: "e1",
        projectId: "p1",
        hostId: "h1",
        path: ctx.rootDir,
      }));
      reloaded.harness.inspection.sdk.stub("threads.get", async ({ threadId }: { threadId: string }) => ({
        ...makeThreadResponse({
          id: threadId,
          projectId: "p1",
          environmentId: "e1",
        }),
        deletedAt: 1_000,
        updatedAt: 500,
      }));
      reloaded.harness.inspection.sdk.stub("threads.timeline", async () => ({
        maxSeq: 5,
        rows: [{ id: "r1" }],
        timelinePage: { hasOlderRows: false, olderCursor: null },
      }));
      reloaded.harness.inspection.sdk.stub(
        "threads.experimental_export" as never,
        (async () => new Uint8Array([77, 88])) as never,
      );

      await vi.advanceTimersByTimeAsync(2_500);

      await waitForArchive(async () => {
        expect(
          await readFile(
            path.join(ctx.rootDir, ".bb/chats/t-crash-native/t-crash-native.bb-thread"),
          ),
        ).toEqual(Buffer.from([77, 88]));
        expect(
          await readFile(
            path.join(ctx.rootDir, ".bb/chats/t-crash-finalize/t-crash-finalize.bb-thread"),
          ),
        ).toEqual(Buffer.from([77, 88]));
      });
    } finally {
      await currentHost.harness.lifecycle.dispose();
    }
  });

  it("exports .bb-thread and proceeds when BB hides a soft-deleted thread behind HTTP 404 on threads.get and timeline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      const notFound = Object.assign(
        new Error("BbHttpError: HTTP 404: Thread not found"),
        { status: 404, code: "thread_not_found" },
      );
      await ctx.h.harness.behavior.emitThreadEvent("thread.deleted", {
        thread: {
          ...makeThreadResponse({
            id: "t-404",
            projectId: "p1",
            environmentId: "e1",
          }),
          deletedAt: 1_500,
          updatedAt: 1_200,
        },
      });
      ctx.h.harness.inspection.sdk.stub("threads.get", async () => {
        throw notFound;
      });
      ctx.h.harness.inspection.sdk.stub("threads.timeline", async () => {
        throw notFound;
      });

      const hook =
        ctx.h.harness.inspection.registrations.hooks["thread.delete_finalize"]!;
      expect(await hook({ threadId: "t-404", projectId: "p1" })).toEqual({
        action: "wait",
      });
      await vi.advanceTimersByTimeAsync(1_000);
      await waitForArchive(async () => {
        expect(await hook({ threadId: "t-404", projectId: "p1" })).toEqual({
          action: "proceed",
        });
      });
      expect(
        await readFile(
          path.join(ctx.rootDir, ".bb", "chats", "t-404", "t-404.bb-thread"),
        ),
      ).toEqual(Buffer.from([7, 8, 9]));
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });

  it("clears pending_native_exports and pending_exports without infinite retries when an archived chat has no export destination", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const ctx = await setupExportServer();
    try {
      let getCalls = 0;
      ctx.h.harness.inspection.sdk.stub("threads.get", async ({ threadId }: { threadId: string }) => {
        getCalls += 1;
        return makeThreadResponse({
          id: threadId,
          projectId: "p1",
          environmentId: null,
        });
      });

      await ctx.h.harness.behavior.emitThreadEvent("thread.archived", {
        thread: makeThreadResponse({
          id: "t-arch-no-dest",
          projectId: "p1",
          environmentId: null,
        }),
      });

      await vi.advanceTimersByTimeAsync(1_000);
      const db = ctx.h.bb.storage.database();
      expect(
        db.prepare("SELECT count(*) AS c FROM pending_native_exports WHERE threadId = ?").get("t-arch-no-dest"),
      ).toEqual({ c: 0 });
      expect(
        db.prepare("SELECT count(*) AS c FROM pending_exports WHERE threadId = ?").get("t-arch-no-dest"),
      ).toEqual({ c: 0 });

      const callsAfterSettle = getCalls;
      await vi.advanceTimersByTimeAsync(180_000);
      expect(getCalls).toBe(callsAfterSettle);
    } finally {
      await ctx.h.harness.lifecycle.dispose();
    }
  });
});
