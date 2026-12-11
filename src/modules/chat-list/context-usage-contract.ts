import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { threadContextUsageSchema } from "./models/context-usage";

export const threadContextUsageTag = (threadId: string) =>
  `thread-context:${threadId}`;

export const threadContextUsageRpc = defineRpcContract({
  thread_context_usage_many: {
    input: z
      .object({
        keys: z.array(z.string().min(1)).max(100),
      })
      .strict(),
    output: z.record(z.string(), threadContextUsageSchema.nullable()),
    keyTags: (key) => [threadContextUsageTag(key)],
  },
});
