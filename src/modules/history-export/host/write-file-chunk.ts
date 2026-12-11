import { appendFile, lstat, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { userError } from "../../../../user-error";

export const WRITE_FILE_CHUNK_MAX_BASE64 = 1_450_000;

export const writeFileChunkInput = z
  .object({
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

export async function writeFileChunk(
  input: WriteFileChunkInput,
): Promise<WriteFileChunkOutput> {
  const {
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

  const resolvedDir = path.resolve(directory);
  const targetPath = path.resolve(resolvedDir, fileName);
  const tempPath = path.resolve(resolvedDir, `.bb-export-${uploadId}.tmp`);

  if (
    path.dirname(targetPath) !== resolvedDir ||
    path.dirname(tempPath) !== resolvedDir
  ) {
    throw userError("srv_export_file_invalid");
  }

  await mkdir(resolvedDir, { recursive: true });
  const bytes = Buffer.from(dataBase64, "base64");

  try {
    if (chunkIndex === 0) {
      await writeFile(tempPath, bytes);
    } else {
      await appendFile(tempPath, bytes);
    }
  } catch {
    throw userError("srv_export_chunk_failed");
  }

  if (!final) {
    return {
      path: tempPath,
      bytesWritten: bytes.byteLength,
      completed: false,
    };
  }

  try {
    let existing = null;
    try {
      existing = await lstat(targetPath);
    } catch {
      existing = null;
    }

    if (existing) {
      if (
        !overwriteSameName ||
        existing.isDirectory() ||
        existing.isSymbolicLink()
      ) {
        await unlink(tempPath).catch(() => undefined);
        throw userError("srv_export_target_occupied");
      }
    }

    await rename(tempPath, targetPath);
    return {
      path: targetPath,
      bytesWritten: bytes.byteLength,
      completed: true,
    };
  } catch (error) {
    await unlink(tempPath).catch(() => undefined);
    throw error;
  }
}
