import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { resolvedExecutionSchema } from "../../../execution";

const launchScope = z.object({
  projectId: z.string().min(1),
  folderId: z.string().nullable(),
  hostId: z.string().min(1).optional(),
  /** The host is a user's own choice, not just the target's home: it wins over a pinned machine. */
  preferHost: z.boolean().optional(),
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
