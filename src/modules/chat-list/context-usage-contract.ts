import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { threadContextUsageSchema } from "./models/context-usage";

export const threadContextUsageRpc = defineRpcContract({
  thread_context_usage: {
    input: z.object({ threadId: z.string().min(1) }).strict(),
    output: z.object({ usage: threadContextUsageSchema.nullable() }).strict(),
  },
});
