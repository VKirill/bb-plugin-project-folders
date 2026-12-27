import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { itemStyleSchema, prefsSchema } from "../../../preferences";
import { projectGroupSchema } from "../project-groups/contract";
import { repoProviderSchema } from "../repo-hosting/models/hosting";

export const folderSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  hostId: z.string(),
  parentId: z.string().nullable(),
  name: z.string(),
  path: z.string(),
  sort: z.number().optional(),
  /** A group only arranges the tree: it has no folder, chats or rules. */
  kind: z.enum(["folder", "group"]).optional(),
  repoUrl: z.string().nullable().optional(),
  repoProvider: repoProviderSchema.nullable().optional(),
  repoProviderName: z.string().nullable().optional(),
  repoIcon: z.string().nullable().optional(),
  repoPrivate: z.boolean().nullable().optional(),
  /** Legacy GitHub-only aliases retained for integrations. */
  githubUrl: z.string().nullable().optional(),
  githubPrivate: z.boolean().nullable().optional(),
  /** Folder on each device; the home host+path stay on the row. */
  paths: z.array(z.object({ hostId: z.string(), path: z.string() })).optional(),
});

export type Folder = z.infer<typeof folderSchema>;

export const sidebarPlaceSchema = z.object({
  kind: z.enum(["project", "folder", "group"]),
  id: z.string().min(1),
});
export type SidebarPlace = z.infer<typeof sidebarPlaceSchema>;

export const treeReadRpc = defineRpcContract({
  list: {
    input: z.null(),
    output: z.object({
      folders: z.array(folderSchema),
      roots: z.array(folderSchema),
      bindings: z.record(z.string(), z.string()),
      /** Chats placed by hand: thread id to section id, empty for the project root. */
      places: z.record(z.string(), z.string()),
      sidebarPlaces: z.record(z.string(), sidebarPlaceSchema).optional(),
      /** Mirrored native BB section ids: plugin folder/group id -> BB `sec_*` id. */
      sectionIds: z.record(z.string(), z.string()).optional(),
      errors: z.array(z.string()),
      machines: z.array(
        z.object({ id: z.string(), name: z.string(), connected: z.boolean() }),
      ),
      /** Top-level project groups organizing projects above root level. */
      projectGroups: z.array(projectGroupSchema).optional(),
      /** Project id -> top-level project group id membership map. */
      projectGroupMembers: z.record(z.string(), z.string()).optional(),
    }),
    tags: () => ["tree"],
  },
  machines: {
    input: z.null(),
    output: z.object({
      machines: z.array(
        z.object({ id: z.string(), name: z.string(), connected: z.boolean() }),
      ),
      /** Top-level project groups organizing projects above root level. */
      projectGroups: z.array(projectGroupSchema).optional(),
      /** Project id -> top-level project group id membership map. */
      projectGroupMembers: z.record(z.string(), z.string()).optional(),
    }),
    tags: () => ["machines"],
  },
  prefs_get: {
    input: z.null(),
    output: z.object({
      prefs: prefsSchema,
      items: z.record(z.string(), itemStyleSchema),
      /** False until preferences were saved once; the app migrates browser values then. */
      stored: z.boolean(),
    }),
    tags: () => ["prefs"],
  },
});
