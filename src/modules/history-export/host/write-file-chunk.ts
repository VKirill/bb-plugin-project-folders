import { constants as fsConstants } from "node:fs";
import { lstat, mkdir, open, realpath, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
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

function isWithinResolved(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

async function resolveSafeDirectory(
  rootDirectory: string,
  directory: string,
): Promise<string> {
  if (!path.isAbsolute(rootDirectory) || !path.isAbsolute(directory)) {
    throw userError("srv_export_file_invalid");
  }

  const resolvedRoot = path.resolve(rootDirectory);
  const resolvedDir = path.resolve(directory);
  if (!isWithinResolved(resolvedDir, resolvedRoot)) {
    throw userError("srv_export_file_invalid");
  }

  let realRoot: string;
  try {
    realRoot = await realpath(resolvedRoot);
    const rootStat = await lstat(realRoot);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
      throw userError("srv_export_file_invalid");
    }
  } catch {
    throw userError("srv_export_file_invalid");
  }

  const rel = path.relative(resolvedRoot, resolvedDir);
  const segments = rel ? rel.split(/[\\/]+/).filter(Boolean) : [];
  let current = realRoot;

  for (const segment of segments) {
    if (segment === "." || segment === "..") {
      throw userError("srv_export_file_invalid");
    }
    current = path.join(current, segment);
    let stat = null;
    try {
      stat = await lstat(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw userError("srv_export_file_invalid");
      }
    }
    if (!stat) {
      await mkdir(current);
      const createdStat = await lstat(current);
      if (createdStat.isSymbolicLink() || !createdStat.isDirectory()) {
        throw userError("srv_export_file_invalid");
      }
    } else if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw userError("srv_export_file_invalid");
    }
  }

  const realDir = await realpath(current);
  if (!isWithinResolved(realDir, realRoot)) {
    throw userError("srv_export_file_invalid");
  }
  return realDir;
}

async function assertTargetAvailable(
  targetPath: string,
  overwriteSameName: boolean,
): Promise<void> {
  let existing = null;
  try {
    existing = await lstat(targetPath);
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

async function unlinkRegularFile(filePath: string): Promise<void> {
  try {
    const stat = await lstat(filePath);
    if (!stat.isSymbolicLink() && stat.isFile()) {
      await unlink(filePath);
    }
  } catch {
    // Best-effort cleanup of temp file.
  }
}

export async function writeFileChunk(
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
    fileName.includes("..") ||
    fileName.includes("/") ||
    fileName.includes("\\") ||
    !SAFE_UPLOAD_ID.test(uploadId)
  ) {
    throw userError("srv_export_file_invalid");
  }

  const realDir = await resolveSafeDirectory(rootDirectory, directory);
  const targetPath = path.join(realDir, fileName);
  const tempPath = path.join(realDir, `.bb-export-${uploadId}.tmp`);

  if (
    path.dirname(targetPath) !== realDir ||
    path.dirname(tempPath) !== realDir
  ) {
    throw userError("srv_export_file_invalid");
  }

  await assertTargetAvailable(targetPath, overwriteSameName);

  const bytes = Buffer.from(dataBase64, "base64");
  const noFollow = fsConstants.O_NOFOLLOW ?? 0;
  const flags =
    chunkIndex === 0
      ? fsConstants.O_CREAT |
        fsConstants.O_EXCL |
        fsConstants.O_WRONLY |
        noFollow
      : fsConstants.O_WRONLY | fsConstants.O_APPEND | noFollow;

  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(tempPath, flags, 0o600);
    const fdStat = await handle.stat();
    const pathStat = await lstat(tempPath);
    if (
      pathStat.isSymbolicLink() ||
      !fdStat.isFile() ||
      (fdStat.ino !== 0 &&
        (pathStat.ino !== fdStat.ino || pathStat.dev !== fdStat.dev))
    ) {
      throw userError("srv_export_file_invalid");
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
  } catch (error) {
    await unlinkRegularFile(tempPath);
    if (
      error instanceof Error &&
      error.message.includes("pf-error:")
    ) {
      throw error;
    }
    throw userError("srv_export_chunk_failed");
  } finally {
    await handle?.close().catch(() => undefined);
  }

  if (!final) {
    return {
      path: tempPath,
      bytesWritten: bytes.byteLength,
      completed: false,
    };
  }

  try {
    await assertTargetAvailable(targetPath, overwriteSameName);
    const tempStat = await lstat(tempPath);
    if (tempStat.isSymbolicLink() || !tempStat.isFile()) {
      throw userError("srv_export_file_invalid");
    }
    await rename(tempPath, targetPath);
    return {
      path: targetPath,
      bytesWritten: bytes.byteLength,
      completed: true,
    };
  } catch (error) {
    await unlinkRegularFile(tempPath);
    throw error;
  }
}
