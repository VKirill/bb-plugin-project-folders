import type { ComposerSelection } from "@get-bb/plugin-sdk/app";
import { z } from "zod";
import { PERMISSION_MODES } from "../../../execution";

const id = z.string().min(1);

// Keep the allowlist shared by both editors. Never replay the project,
// workspace, prompt, or attachments through setSelection.
export const executionFields = z.object({
  providerId: id,
  model: id,
  reasoningLevel: id.optional(),
  serviceTier: id.optional(),
  permissionMode: z.enum(PERMISSION_MODES).optional(),
});

export function executionSelection({
  providerId,
  model,
  reasoningLevel,
  serviceTier,
  permissionMode,
}: ComposerSelection) {
  return { providerId, model, reasoningLevel, serviceTier, permissionMode };
}

export function persist(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // A disabled or full store must never block composing or sending.
  }
}
