import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { collectFiles } from "./sync";

export const sharedFilesRpc = defineRpcContract({
  project_file_tabs: {
    input: z.object({
      projectId: z.string().min(1),
      threadId: z.string().min(1),
    }),
    // Preserve BB's native tab payload, including third-party file opener fields.
    output: z
      .array(z.looseObject({ id: z.string(), kind: z.string() }))
      .max(200),
  },
});

export function sharedFilesHandlers(
  threads: Parameters<typeof collectFiles>[0],
) {
  return {
    project_file_tabs: ({
      projectId,
      threadId,
    }: {
      projectId: string;
      threadId: string;
    }) => collectFiles(threads, projectId, threadId),
  };
}
