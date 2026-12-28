import { z } from "zod";

const titleModelSchema = z.object({
  providerId: z.string().min(1),
  model: z.string().min(1),
  reasoningLevel: z.string().min(1).optional(),
  serviceTier: z.string().min(1).optional(),
});
export type TitleModel = z.infer<typeof titleModelSchema>;

export const chatTitlesConfigSchema = z.object({
  enabled: z.boolean(),
  /** Both naming paths require a saved model. */
  model: titleModelSchema.nullable(),
});
export type ChatTitlesConfig = z.infer<typeof chatTitlesConfigSchema>;

export const defaultChatTitlesConfig: ChatTitlesConfig = {
  enabled: false,
  model: null,
};

export function parseChatTitlesConfig(value: unknown): ChatTitlesConfig {
  const result = chatTitlesConfigSchema.safeParse(value);
  return result.success ? result.data : defaultChatTitlesConfig;
}
