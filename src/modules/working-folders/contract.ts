import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

const scope = z.object({
  projectId: z.string().min(1),
  hostId: z.string().min(1),
});
const folder = z.object({ id: z.string(), path: z.string() });

export const workingFolderRpc = defineRpcContract({
  project_working_folders_capability: {
    input: z.null(),
    output: z.object({ available: z.boolean() }),
  },
  project_working_folders: {
    input: scope,
    output: z.object({
      available: z.boolean(),
      folders: z.array(folder.extend({ kind: z.enum(["main", "external"]) })),
    }),
  },
  project_working_folder_add: {
    input: scope.extend({ path: z.string().min(1) }),
    output: folder.extend({ kind: z.literal("external") }),
  },
  project_working_folder_remove: {
    input: scope.extend({ folderId: z.string().min(1) }),
    output: z.object({ ok: z.literal(true) }),
  },
});
