import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const moveLinkItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["project", "section"]),
  projectId: z.string().min(1),
  folderId: z.string().optional(),
  hostId: z.string().min(1),
  source: z.string().min(1),
  destination: z.string().min(1),
  linkExists: z.boolean(),
  activeChatsOnOldPath: z.number().int().min(0),
  busyChatsOnOldPath: z.number().int().min(0),
  archivedChatsOnOldPath: z.number().int().min(0),
});

export type MoveLinkItem = z.infer<typeof moveLinkItemSchema>;

export const cleanMoveRpc = defineRpcContract({
  move_links_list: {
    input: z
      .object({
        projectId: z.string().min(1).optional(),
      })
      .nullable()
      .optional(),
    output: z.array(moveLinkItemSchema),
  },
  move_migrate_chats: {
    input: z.object({
      kind: z.enum(["project", "section"]),
      id: z.string().min(1),
    }),
    output: z.object({
      requested: z.number().int().min(0),
      direct: z.number().int().min(0),
      skippedBusy: z.number().int().min(0),
      failed: z.number().int().min(0),
    }),
  },
  move_unlink_symlink: {
    input: z.object({
      kind: z.enum(["project", "section"]),
      id: z.string().min(1),
      force: z.boolean().optional(),
    }),
    output: z.object({
      ok: z.literal(true),
      removed: z.boolean(),
    }),
  },
});
