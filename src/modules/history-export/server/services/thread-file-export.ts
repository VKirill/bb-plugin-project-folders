import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { moveHostContract } from "../../../../../move-contract";

const CHUNK_BINARY_BYTES = 768 * 1024;
const UNSUPPORTED_HOST_OR_FAKE =
  /Fake sdk\.|not provided|unknown_method|Unknown method|No host handler|not registered/i;

export interface ExportNativeThreadFileResult {
  readonly exported: boolean;
  readonly path: string | null;
  readonly bytes: number;
  readonly chunks: number;
}

export async function exportNativeThreadFile(args: {
  readonly bb: BbPluginApi;
  readonly threadId: string;
  readonly hostId: string;
  readonly directory: string;
}): Promise<ExportNativeThreadFileResult> {
  const { bb, threadId, hostId, directory } = args;
  const exporter = bb.sdk.threads.experimental_export;
  if (typeof exporter !== "function") {
    bb.log.debug(
      `thread-file-export skipped ${JSON.stringify({ threadId, reason: "unsupported-sdk" })}`,
    );
    return { exported: false, path: null, bytes: 0, chunks: 0 };
  }

  let data: Uint8Array;
  try {
    data = await exporter({ threadId });
  } catch (error) {
    if (UNSUPPORTED_HOST_OR_FAKE.test(String(error))) {
      bb.log.debug(
        `thread-file-export skipped ${JSON.stringify({ threadId, reason: "fake-or-unsupported" })}`,
      );
      return { exported: false, path: null, bytes: 0, chunks: 0 };
    }
    throw error;
  }

  if (!(data instanceof Uint8Array) || data.byteLength === 0) {
    return { exported: false, path: null, bytes: 0, chunks: 0 };
  }

  const client = bb.hosts.experimental_client({ contract: moveHostContract });
  const uploadId = randomUUID();
  const fileName = `${threadId}.bb-thread`;
  const totalChunks = Math.max(1, Math.ceil(data.byteLength / CHUNK_BINARY_BYTES));
  let finalPath: string | null = null;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * CHUNK_BINARY_BYTES;
    const slice = data.subarray(start, Math.min(data.byteLength, start + CHUNK_BINARY_BYTES));
    const final = chunkIndex === totalChunks - 1;
    try {
      const response = await client.call(
        "write_file_chunk",
        {
          directory,
          fileName,
          uploadId,
          chunkIndex,
          dataBase64: Buffer.from(
            slice.buffer,
            slice.byteOffset,
            slice.byteLength,
          ).toString("base64"),
          final,
          overwriteSameName: true,
        },
        { hostId },
      );
      if (response.completed) finalPath = response.path;
    } catch (error) {
      if (UNSUPPORTED_HOST_OR_FAKE.test(String(error))) {
        bb.log.debug(
          `thread-file-export skipped ${JSON.stringify({ threadId, hostId, reason: "host-missing-handler" })}`,
        );
        return { exported: false, path: null, bytes: 0, chunks: 0 };
      }
      throw error;
    }
  }

  bb.log.debug(
    `thread-file-export written ${JSON.stringify({
      threadId,
      hostId,
      chunks: totalChunks,
      bytes: data.byteLength,
      path: finalPath,
    })}`,
  );
  return {
    exported: true,
    path: finalPath,
    bytes: data.byteLength,
    chunks: totalChunks,
  };
}
