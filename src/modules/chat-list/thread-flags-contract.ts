import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const threadFlagsTag = "thread-flags";

export const THREAD_FLAG_WRITE_LIMIT = 1000;

export const threadFlagsRpc = defineRpcContract({
  thread_flags_get: {
    input: z.null(),
    output: z.record(z.string(), z.number()),
    tags: () => [threadFlagsTag],
  },
  thread_flag_set: {
    input: z.object({
      threadIds: z
        .array(z.string().min(1))
        .min(1)
        .max(THREAD_FLAG_WRITE_LIMIT),
      flagged: z.boolean(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
});
