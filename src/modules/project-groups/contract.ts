import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { NOTIFICATION_LEVELS } from "../../../preferences";

export const projectGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sort: z.number(),
  parentId: z.string().min(1).optional(),
});

export type ProjectGroup = z.infer<typeof projectGroupSchema>;

export const projectGroupsRpc = defineRpcContract({
  project_group_create: {
    input: z.object({
      parentId: z.string().min(1).nullish(),
      name: z.string().trim().min(1).max(120),
    }),
    output: projectGroupSchema,
  },
  project_group_rename: {
    input: z.object({
      groupId: z.string().min(1),
      parentId: z.string().min(1).nullish(),
      name: z.string().trim().min(1).max(120),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_group_delete: {
    input: z.object({
      groupId: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_group_assign: {
    input: z.object({
      projectId: z.string().min(1),
      groupId: z.string().min(1).nullable(),
      order: z.array(z.string().min(1)).min(1).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_group_reorder: {
    input: z.object({
      ids: z.array(z.string().min(1)),
      move: z.object({
        groupId: z.string().min(1),
        parentId: z.string().min(1).nullable(),
      }).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  project_group_notifications_set: {
    input: z.object({
      groupId: z.string().min(1),
      level: z.enum(["inherit", ...NOTIFICATION_LEVELS]),
    }),
    output: z.object({
      ok: z.literal(true),
      available: z.boolean(),
      applied: z.number().int().min(0),
      preserved: z.number().int().min(0),
    }),
  },
});
