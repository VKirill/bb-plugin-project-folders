import { constants as fsConstants } from "node:fs";
import {
  type FileHandle,
  lstat,
  mkdir,
  open,
  opendir,
  realpath,
} from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { windowsAt, type WindowsRoot } from "./windows-directory";
import { posixAt } from "./posix-directory";
import { userError } from "../../../../user-error";

export const WRITE_FILE_CHUNK_MAX_BASE64 = 1_450_000;

export const writeFileChunkInput = z
  .object({
    rootDirectory: z.string().min(1).max(4096),
    directory: z.string().min(1).max(4096),
    fileName: z.string().min(1).max(255),
    uploadId: z.string().min(8).max(64),
    chunkIndex: z.number().int().min(0).max(100_000),
    dataBase64: z.string().max(WRITE_FILE_CHUNK_MAX_BASE64),
    final: z.boolean(),
    overwriteSameName: z.boolean().optional(),
  })
  .strict();

export const writeFileChunkOutput = z.object({
  path: z.string(),
  bytesWritten: z.number().int().min(0),
  completed: z.boolean(),
});

export type WriteFileChunkInput = z.infer<typeof writeFileChunkInput>;
export type WriteFileChunkOutput = z.infer<typeof writeFileChunkOutput>;

const SAFE_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/;
const SAFE_UPLOAD_ID = /^[A-Za-z0-9_-]{8,64}$/;
const STRICT_BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const UPLOAD_TTL_MS = 5 * 60 * 1000;
const MAX_ACTIVE_UPLOADS = 32;
const MAX_UPLOAD_BYTES = 256 * 1024 * 1024;

interface PinnedDirectory {
  readonly realRoot: string;
  readonly realDir: string;
  readonly resolvedRootInput: string;
  readonly resolvedDirInput: string;
  readonly dirDev: number | bigint;
  readonly dirIno: number | bigint;
  readonly posixHandle: FileHandle | null;
  readonly windowsRoot?: WindowsRoot;
  readonly useProcFd: boolean;
  entryRef(name: string): string;
  verify(): Promise<void>;
  close(): Promise<void>;
}

interface ActiveUpload {
  readonly dir: PinnedDirectory;
  readonly fileName: string;
  readonly tempName: string;
  readonly tempDev: number | bigint;
  readonly tempIno: number | bigint;
  expectedChunkIndex: number;
  totalBytes: number;
  readonly timer: ReturnType<typeof setTimeout>;
}

const activeUploads = new Map<string, ActiveUpload>();

function validWindowsName(name: string): boolean {
  return !/[<>:"|?*\x00-\x1f]|[. ]$/.test(name) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name);
}

function isWithinResolved(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

async function hasProcSelfFd(): Promise<boolean> {
  if (process.platform !== "linux") return false;
  try {
    const stat = await lstat("/proc/self/fd");
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

function sameFileId(
  a: { dev: number | bigint; ino: number | bigint },
  b: { dev: number | bigint; ino: number | bigint },
): boolean {
  if (!a.ino || !b.ino) return false;
  return a.dev === b.dev && a.ino === b.ino;
}

async function openPosixDirStrict(targetPath: string): Promise<FileHandle> {
  const dirFlag = fsConstants.O_DIRECTORY ?? 0;
  const noFollow = fsConstants.O_NOFOLLOW ?? 0;
  return await open(targetPath, fsConstants.O_RDONLY | dirFlag | noFollow);
}

async function resolveAndPinDirectory(
  rootDirectory: string,
  directory: string,
): Promise<PinnedDirectory> {
  if (!path.isAbsolute(rootDirectory) || !path.isAbsolute(directory)) {
    throw userError("srv_export_file_invalid");
  }

  const resolvedRootInput = path.resolve(rootDirectory);
  const resolvedDirInput = path.resolve(directory);
  if (!isWithinResolved(resolvedDirInput, resolvedRootInput)) {
    throw userError("srv_export_file_invalid");
  }

  let realRoot: string;
  try {
    realRoot = await realpath(resolvedRootInput);
    const rootStat = await lstat(realRoot);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
      throw userError("srv_export_file_invalid");
    }
  } catch {
    throw userError("srv_export_file_invalid");
  }

  const rel = path.relative(resolvedRootInput, resolvedDirInput);
  const segments = rel ? rel.split(/[\\/]+/).filter(Boolean) : [];
  for (const segment of segments) {
    if (segment === "." || segment === ".." || /[\\/]/.test(segment)) {
      throw userError("srv_export_file_invalid");
    }
  }

  if (process.platform === "win32") {
    if (segments.some((part) => !validWindowsName(part))) throw userError("srv_export_file_invalid");
    const rootId = await lstat(realRoot, { bigint: true });
    const windowsRoot = { root: realRoot, rootId: `${rootId.dev}:${rootId.ino}`, parts: segments };
    const pinnedId = await windowsAt(windowsRoot);
    const realDir = await realpath(path.join(realRoot, ...segments));
    if (!isWithinResolved(realDir, realRoot)) {
      throw userError("srv_export_file_invalid");
    }
    const dirStat = await lstat(realDir, { bigint: true });
    if (!sameFileId(dirStat, pinnedId) || dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
      throw userError("srv_export_file_invalid");
    }
    const winDir = await opendir(realDir);
    const verify = async () => {
      const currentReal = await realpath(realDir).catch(() => null);
      if (currentReal !== realDir || !isWithinResolved(realDir, realRoot)) {
        throw userError("srv_export_file_invalid");
      }
      const currentStat = await lstat(realDir, { bigint: true }).catch(() => null);
      if (
        !currentStat ||
        currentStat.isSymbolicLink() ||
        !currentStat.isDirectory() ||
        !sameFileId(currentStat, dirStat)
      ) {
        throw userError("srv_export_file_invalid");
      }
    };
    return {
      realRoot,
      realDir,
      resolvedRootInput,
      resolvedDirInput,
      dirDev: dirStat.dev,
      dirIno: dirStat.ino,
      posixHandle: null,
      windowsRoot,
      useProcFd: false,
      entryRef: (name) => path.join(realDir, name),
      verify,
      close: async () => {
        await winDir.close().catch(() => undefined);
      },
    };
  }

  const useProcFd = await hasProcSelfFd();
  if (!useProcFd && process.platform !== "darwin") throw userError("srv_export_file_invalid");
  let currentHandle = await openPosixDirStrict(realRoot).catch(() => {
    throw userError("srv_export_file_invalid");
  });

  let currentPath = realRoot;
  try {
    const rootHandleStat = await currentHandle.stat({ bigint: true });
    const rootLstat = await lstat(realRoot, { bigint: true });
    if (
      rootLstat.isSymbolicLink() ||
      !rootHandleStat.isDirectory() ||
      !sameFileId(rootHandleStat, rootLstat)
    ) {
      throw userError("srv_export_file_invalid");
    }

    for (const segment of segments) {
      const segRef = useProcFd
        ? `/proc/self/fd/${currentHandle.fd}/${segment}`
        : path.join(currentPath, segment);
      // On Darwin only the read-only directory open uses a logical path.
      // Match it to the child observed relative to the parent descriptor.
      const darwinChild = !useProcFd ? await posixAt(currentHandle, "directory", segment) : null;
      let segStat = null;
      try {
        segStat = await lstat(segRef);
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
          throw userError("srv_export_file_invalid");
        }
      }
      if (!segStat) {
        if (darwinChild) throw userError("srv_export_file_invalid");
        try {
          await mkdir(segRef);
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code !== "EEXIST") {
            throw userError("srv_export_file_invalid");
          }
        }
      } else if (segStat.isSymbolicLink() || !segStat.isDirectory()) {
        throw userError("srv_export_file_invalid");
      }

      const nextHandle = await openPosixDirStrict(segRef).catch(() => {
        throw userError("srv_export_file_invalid");
      });
      try {
        const nextHandleStat = await nextHandle.stat({ bigint: true });
        const nextLstat = await lstat(segRef, { bigint: true });
        if (
          nextLstat.isSymbolicLink() ||
          !nextHandleStat.isDirectory() ||
          (darwinChild && !sameFileId(nextHandleStat, darwinChild)) ||
          !sameFileId(nextHandleStat, nextLstat)
        ) {
          throw userError("srv_export_file_invalid");
        }
        const nextLogicalPath = path.join(currentPath, segment);
        if (!useProcFd) {
          const resolvedStep = await realpath(nextLogicalPath);
          if (
            resolvedStep !== nextLogicalPath ||
            !isWithinResolved(resolvedStep, realRoot)
          ) {
            throw userError("srv_export_file_invalid");
          }
        }
        await currentHandle.close().catch(() => undefined);
        currentHandle = nextHandle;
        currentPath = nextLogicalPath;
      } catch (error) {
        await nextHandle.close().catch(() => undefined);
        throw error;
      }
    }

    const dirStat = await currentHandle.stat({ bigint: true });
    const finalRealDir = useProcFd ? currentPath : await realpath(currentPath);
    if (!useProcFd && (finalRealDir !== currentPath || !isWithinResolved(finalRealDir, realRoot))) {
      throw userError("srv_export_file_invalid");
    }

    const pinnedHandle = currentHandle;
    const entryRef = (name: string) =>
      useProcFd
        ? `/proc/self/fd/${pinnedHandle.fd}/${name}`
        : path.join(finalRealDir, name);

    const verify = async () => {
      const fdStat = await pinnedHandle.stat({ bigint: true }).catch(() => null);
      if (!fdStat || !fdStat.isDirectory() || !sameFileId(fdStat, dirStat)) {
        throw userError("srv_export_file_invalid");
      }
      const resolved = await realpath(finalRealDir).catch(() => null);
      if (resolved !== finalRealDir || !isWithinResolved(finalRealDir, realRoot)) {
        throw userError("srv_export_file_invalid");
      }
      const pathStat = await lstat(finalRealDir, { bigint: true }).catch(() => null);
      if (
        !pathStat ||
        pathStat.isSymbolicLink() ||
        !pathStat.isDirectory() ||
        !sameFileId(pathStat, dirStat)
      ) {
        throw userError("srv_export_file_invalid");
      }
    };

    await verify();

    return {
      realRoot,
      realDir: finalRealDir,
      resolvedRootInput,
      resolvedDirInput,
      dirDev: dirStat.dev,
      dirIno: dirStat.ino,
      posixHandle: pinnedHandle,
      useProcFd,
      entryRef,
      verify,
      close: async () => {
        await pinnedHandle.close().catch(() => undefined);
      },
    };
  } catch (error) {
    await currentHandle.close().catch(() => undefined);
    throw error;
  }
}

async function assertTargetAvailable(
  targetRef: string,
  overwriteSameName: boolean,
): Promise<void> {
  let existing = null;
  try {
    existing = await lstat(targetRef);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw userError("srv_export_target_occupied");
    }
  }

  if (!existing) return;
  if (
    !overwriteSameName ||
    existing.isDirectory() ||
    existing.isSymbolicLink() ||
    !existing.isFile()
  ) {
    throw userError("srv_export_target_occupied");
  }
}

async function removeOwnedTempFile(
  dir: PinnedDirectory,
  tempName: string,
  tempDev: number | bigint,
  tempIno: number | bigint,
): Promise<void> {
  if (!tempIno) return;
  try {
    if (dir.windowsRoot) {
      await windowsAt(dir.windowsRoot, {
        op: "discard",
        dirId: `${dir.dirDev}:${dir.dirIno}`,
        temp: tempName,
        tempId: `${tempDev}:${tempIno}`,
      });
    } else if (dir.posixHandle) {
      await posixAt(dir.posixHandle, "discard", tempName, [
        String(tempDev),
        String(tempIno),
      ]);
    }
  } catch {
    // Best-effort cleanup of plugin-owned temp file; never mask original error.
  }
}

async function discardActiveUpload(uploadId: string): Promise<void> {
  const active = activeUploads.get(uploadId);
  if (!active) return;
  activeUploads.delete(uploadId);
  clearTimeout(active.timer);
  // Only remove the temp file if its (dev, ino) still matches what this upload created.
  await removeOwnedTempFile(
    active.dir,
    active.tempName,
    active.tempDev,
    active.tempIno,
  );
  await active.dir.close();
}

// Prevent expiry or another RPC from closing/recycling the descriptor while
// a filesystem operation is in flight.
const busy = new Set<string>();

export async function writeFileChunk(input: WriteFileChunkInput): Promise<WriteFileChunkOutput> {
  if (busy.has(input.uploadId)) throw userError("srv_export_file_invalid");
  busy.add(input.uploadId);
  try {
    return await writeChunk(input);
  } finally {
    busy.delete(input.uploadId);
  }
}

async function writeChunk(
  input: WriteFileChunkInput,
): Promise<WriteFileChunkOutput> {
  const {
    rootDirectory,
    directory,
    fileName,
    uploadId,
    chunkIndex,
    dataBase64,
    final,
    overwriteSameName = false,
  } = input;

  if (
    !SAFE_FILE_NAME.test(fileName) ||
    (process.platform === "win32" && !validWindowsName(fileName)) ||
    fileName.includes("..") ||
    fileName.includes("/") ||
    fileName.includes("\\") ||
    !SAFE_UPLOAD_ID.test(uploadId) ||
    dataBase64.length % 4 !== 0 ||
    !STRICT_BASE64.test(dataBase64)
  ) {
    if (chunkIndex > 0) await discardActiveUpload(uploadId);
    throw userError("srv_export_file_invalid");
  }

  const tempName = `.bb-export-${uploadId}.tmp`;
  let pinnedDir: PinnedDirectory;
  let activeUpload: ActiveUpload | null = null;

  if (chunkIndex === 0) {
    if (activeUploads.has(uploadId)) {
      throw userError("srv_export_file_invalid");
    }
    if (!final && activeUploads.size >= MAX_ACTIVE_UPLOADS) {
      throw userError("srv_export_chunk_failed");
    }
    pinnedDir = await resolveAndPinDirectory(rootDirectory, directory);
  } else {
    const existing = activeUploads.get(uploadId);
    if (!existing) {
      throw userError("srv_export_file_invalid");
    }
    if (
      existing.expectedChunkIndex !== chunkIndex ||
      existing.fileName !== fileName ||
      existing.dir.resolvedRootInput !== path.resolve(rootDirectory) ||
      existing.dir.resolvedDirInput !== path.resolve(directory)
    ) {
      await discardActiveUpload(uploadId);
      throw userError("srv_export_file_invalid");
    }
    activeUpload = existing;
    pinnedDir = existing.dir;
    try {
      await pinnedDir.verify();
    } catch (error) {
      await discardActiveUpload(uploadId);
      throw error;
    }
  }

  const targetRef = pinnedDir.entryRef(fileName);
  const tempRef = pinnedDir.entryRef(tempName);
  const logicalTargetPath = path.join(pinnedDir.realDir, fileName);
  const logicalTempPath = path.join(pinnedDir.realDir, tempName);

  if (
    path.dirname(logicalTargetPath) !== pinnedDir.realDir ||
    path.dirname(logicalTempPath) !== pinnedDir.realDir
  ) {
    if (activeUpload) {
      await discardActiveUpload(uploadId);
    } else {
      await pinnedDir.close();
    }
    throw userError("srv_export_file_invalid");
  }

  try {
    await pinnedDir.verify();
    await assertTargetAvailable(targetRef, overwriteSameName);
  } catch (error) {
    if (activeUpload) {
      await discardActiveUpload(uploadId);
    } else {
      await pinnedDir.close();
    }
    throw error;
  }

  const darwinDir = process.platform === "darwin" ? pinnedDir.posixHandle : null;
  const targetArgs = [fileName, overwriteSameName ? "1" : "0"];
  const bytes = Buffer.from(dataBase64, "base64");
  const nextTotalBytes = (activeUpload?.totalBytes ?? 0) + bytes.byteLength;
  if (nextTotalBytes > MAX_UPLOAD_BYTES) {
    if (activeUpload) {
      await discardActiveUpload(uploadId);
    } else {
      await pinnedDir.close();
    }
    throw userError("srv_export_file_invalid");
  }
  const noFollow = fsConstants.O_NOFOLLOW ?? 0;
  const flags =
    chunkIndex === 0
      ? fsConstants.O_CREAT |
        fsConstants.O_EXCL |
        fsConstants.O_WRONLY |
        noFollow
      : fsConstants.O_WRONLY | fsConstants.O_APPEND | (fsConstants.O_NONBLOCK ?? 0) | noFollow;

  let handle: FileHandle | null = null;
  let tempDev: number | bigint = activeUpload?.tempDev ?? 0;
  let tempIno: number | bigint = activeUpload?.tempIno ?? 0;

  try {
    await pinnedDir.verify();
    if (pinnedDir.windowsRoot) {
      const id = await windowsAt(pinnedDir.windowsRoot, {
        dirId: `${pinnedDir.dirDev}:${pinnedDir.dirIno}`, temp: tempName,
        tempId: activeUpload ? `${tempDev}:${tempIno}` : "",
        target: fileName, b64: dataBase64, final, replace: overwriteSameName,
      });
      tempDev = id.dev;
      tempIno = id.ino;
    } else if (darwinDir) {
      const expected = activeUpload ? [String(tempDev), String(tempIno)] : [];
      const id = await posixAt(darwinDir, "write", tempName, [...targetArgs, ...expected], bytes);
      tempDev = id.dev;
      tempIno = id.ino;
    } else {
      handle = await open(tempRef, flags, 0o600);
      const fdStat = await handle.stat({ bigint: true });
      const pathStat = await lstat(tempRef, { bigint: true });
      if (
        pathStat.isSymbolicLink() ||
        !fdStat.isFile() ||
        !sameFileId(pathStat, fdStat)
      ) {
        throw userError("srv_export_file_invalid");
      }
      if (activeUpload) {
        if (!sameFileId(fdStat, { dev: activeUpload.tempDev, ino: activeUpload.tempIno })) {
          throw userError("srv_export_file_invalid");
        }
      } else {
        tempDev = fdStat.dev;
        tempIno = fdStat.ino;
      }

      let offset = 0;
      while (offset < bytes.byteLength) {
        const { bytesWritten } = await handle.write(
          bytes,
          offset,
          bytes.byteLength - offset,
        );
        if (bytesWritten <= 0) {
          throw userError("srv_export_chunk_failed");
        }
        offset += bytesWritten;
      }
    }
    await pinnedDir.verify();
  } catch (error) {
    await handle?.close().catch(() => undefined);
    if (activeUpload) {
      await discardActiveUpload(uploadId);
    } else {
      await pinnedDir.close();
    }
    if (
      error instanceof Error &&
      error.message.includes("pf-error:")
    ) {
      throw error;
    }
    throw userError("srv_export_chunk_failed");
  }

  await handle?.close().catch(() => undefined);

  if (!final) {
    if (activeUpload) {
      activeUpload.expectedChunkIndex = chunkIndex + 1;
      activeUpload.totalBytes = nextTotalBytes;
      activeUpload.timer.refresh?.();
    } else {
      const timer = setTimeout(() => {
        if (busy.has(uploadId)) timer.refresh();
        else void discardActiveUpload(uploadId);
      }, UPLOAD_TTL_MS);
      timer.unref?.();
      activeUploads.set(uploadId, {
        dir: pinnedDir,
        fileName,
        tempName,
        tempDev,
        tempIno,
        expectedChunkIndex: 1,
        totalBytes: nextTotalBytes,
        timer,
      });
    }
    return {
      path: logicalTempPath,
      bytesWritten: bytes.byteLength,
      completed: false,
    };
  }

  if (activeUpload) {
    activeUploads.delete(uploadId);
    clearTimeout(activeUpload.timer);
  }

  try {
    await pinnedDir.verify();
    if (pinnedDir.windowsRoot) {
      // The write helper has already renamed the verified open file relative to
      // the verified directory. Never repeat the operation by pathname.
    } else if (pinnedDir.posixHandle) {
      await posixAt(pinnedDir.posixHandle, "publish", tempName, [
        ...targetArgs,
        String(tempDev),
        String(tempIno),
      ]);
      await pinnedDir.verify();
    } else {
      throw userError("srv_export_file_invalid");
    }
    return {
      path: logicalTargetPath,
      bytesWritten: bytes.byteLength,
      completed: true,
    };
  } catch (error) {
    await removeOwnedTempFile(pinnedDir, tempName, tempDev, tempIno);
    throw error;
  } finally {
    await pinnedDir.close();
  }
}
