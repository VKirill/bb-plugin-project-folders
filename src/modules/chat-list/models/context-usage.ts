import { z } from "zod";

export const threadContextUsageSchema = z
  .object({
    usedTokens: z.number(),
    modelContextWindow: z.number(),
    estimated: z.boolean(),
  })
  .strict();

export type ThreadContextUsage = z.infer<typeof threadContextUsageSchema>;

export function contextUsagePercent(usage: ThreadContextUsage): number | null {
  if (
    !Number.isFinite(usage.usedTokens) ||
    !Number.isFinite(usage.modelContextWindow) ||
    usage.modelContextWindow <= 0
  )
    return null;

  return Math.round(
    Math.min(Math.max(usage.usedTokens / usage.modelContextWindow, 0), 1) * 100,
  );
}
