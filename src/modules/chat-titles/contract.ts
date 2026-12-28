import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { chatTitlesConfigSchema } from "./models/config";

export const chatTitlesTag = "chat-titles";
const threadInput = z.object({ threadId: z.string().min(1) });

export const chatTitlesRpc = defineRpcContract({
  chat_titles_get: {
    input: z.object({ threadIds: z.array(z.string()) }).nullable(),
    output: z.object({
      config: chatTitlesConfigSchema,
      /** Thread id -> the title the plugin wrote and can take back. */
      undo: z.record(z.string(), z.string()),
      failures: z.array(
        z.object({
          threadId: z.string(),
          title: z.string().nullable(),
          error: z.string(),
          attempts: z.number().int(),
        }),
      ),
    }),
    tags: () => [chatTitlesTag],
  },
  chat_titles_save: {
    input: chatTitlesConfigSchema,
    output: chatTitlesConfigSchema,
  },
  chat_title_generate: {
    input: threadInput,
    output: z.object({ title: z.string().nullable(), changed: z.boolean() }),
  },
  chat_title_restore: {
    input: threadInput,
    output: z.object({ title: z.string().nullable() }),
  },
  /** The user typed this title in the plugin's sidebar. */
  chat_title_typed: {
    input: threadInput.extend({ title: z.string() }),
    output: z.object({ ok: z.literal(true) }),
  },
});
