import { z } from "zod";

export const messageTimeSchema = z.object({
  enabled: z.boolean().default(false),
  user: z.boolean().default(true),
  assistant: z.boolean().default(true),
  seconds: z.boolean().default(false),
  hour24: z.boolean().default(true),
});

export type MessageTimeOptions = z.infer<typeof messageTimeSchema>;
export const defaults = messageTimeSchema.parse({});
