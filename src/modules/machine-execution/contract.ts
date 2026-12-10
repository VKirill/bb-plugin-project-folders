import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { resolvedExecutionSchema } from "../../../execution";

const launchScope = z.object({
  projectId: z.string().min(1),
  folderId: z.string().nullable(),
  hostId: z.string().min(1).optional(),
});

export type LaunchScope = z.infer<typeof launchScope>;

export const machineExecutionRpc = defineRpcContract({
  execution_launch_read: {
    input: launchScope,
    output: z.object({
      place: z.object({ hostId: z.string(), path: z.string() }),
      effective: resolvedExecutionSchema,
    }),
  },
});
