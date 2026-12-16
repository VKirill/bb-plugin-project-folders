import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

/** One project folder on one device, as the settings page shows it. */
export const projectSettingsSourceSchema = z.object({
  id: z.string(),
  hostId: z.string(),
  path: z.string(),
  isDefault: z.boolean(),
});

export const projectSettingsMachineSchema = z.object({
  id: z.string(),
  name: z.string(),
  connected: z.boolean(),
});

/** An environment variable without its value: values never leave the server. */
export const projectSettingsVariableSchema = z.object({
  name: z.string(),
  note: z.string().nullable(),
});

export const projectSettingsDefaultsSchema = z
  .object({
    model: z.string(),
    permissionMode: z.enum(["accept-edits", "auto", "full"]),
    providerId: z.string(),
    reasoningLevel: z.string(),
    serviceTier: z.string(),
  })
  .nullable();

/**
 * Which parts of the host SDK the running BB build exposes. The page degrades
 * gracefully: sections whose capability is false show a notice instead.
 */
export const projectSettingsCapabilitiesSchema = z.object({
  folders: z.boolean(),
  defaults: z.boolean(),
  environment: z.boolean(),
});

/** Everything the project settings page needs, in one round trip. */
export const projectSettingsGetOutputSchema = z.object({
  capabilities: projectSettingsCapabilitiesSchema,
  project: z.object({
    id: z.string(),
    name: z.string(),
    gitRemoteUrl: z.string().nullable(),
    createdAt: z.number(),
  }),
  sources: z.array(projectSettingsSourceSchema),
  machines: z.array(projectSettingsMachineSchema),
  defaults: projectSettingsDefaultsSchema,
  variables: z.array(projectSettingsVariableSchema),
  inheritedVariables: z.array(projectSettingsVariableSchema),
});
export type ProjectSettings = z.infer<typeof projectSettingsGetOutputSchema>;

/** Same rule as BB's own variable names: uppercase, digits, underscores. */
export const VARIABLE_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/u;

export const projectSettingsRpc = defineRpcContract({
  project_settings_get: {
    input: z.object({ projectId: z.string().min(1) }),
    output: projectSettingsGetOutputSchema,
  },
  project_settings_rename: {
    input: z.object({
      projectId: z.string().min(1),
      name: z.string().trim().min(1).max(120),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_settings_source_add: {
    input: z.object({
      projectId: z.string().min(1),
      hostId: z.string().min(1),
      path: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_settings_source_update: {
    input: z.object({
      projectId: z.string().min(1),
      sourceId: z.string().min(1),
      path: z.string().min(1).optional(),
      isDefault: z.literal(true).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_settings_source_remove: {
    input: z.object({
      projectId: z.string().min(1),
      sourceId: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_settings_variable_set: {
    input: z.object({
      projectId: z.string().min(1),
      name: z.string().min(1).max(128),
      value: z.string().max(65536),
      note: z.string().max(1024).nullable(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_settings_variable_remove: {
    input: z.object({
      projectId: z.string().min(1),
      name: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
});
