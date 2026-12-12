import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { repoRouteSchema } from "./src/modules/repo-hosting";
import {
  sessionInventoryInput,
  sessionInventoryOutput,
} from "./session-inventory";
import {
  writeFileChunkInput,
  writeFileChunkOutput,
} from "./src/modules/history-export";
export const moveInput = z
  .object({
    source: z.string().min(1),
    destination: z.string().min(1),
    leaveSymlink: z.boolean().optional(),
  })
  .strict();
export const moveHostContract = defineRpcContract({
  folder_edit: {
    input: z.object({
      protectedPaths: z.array(z.string()).optional(),
      parent: z.string().min(1),
      name: z.string().min(1).max(255),
      action: z.enum(["create", "delete"]),
    }),
    output: z.object({ path: z.string() }),
  },
  inspect: {
    input: moveInput,
    output: z.object({
      source: z.string(),
      destination: z.string(),
      moved: z.boolean(),
    }),
  },
  move: {
    input: moveInput,
    output: z.object({
      source: z.string(),
      destination: z.string(),
      moved: z.boolean(),
    }),
  },
  link: {
    input: moveInput,
    output: z.object({
      source: z.string(),
      destination: z.string(),
      moved: z.boolean(),
    }),
  },
  link_status: {
    input: z
      .object({ source: z.string().min(1), destination: z.string().min(1) })
      .strict(),
    output: z.object({ isLink: z.boolean() }),
  },
  unlink_link: {
    input: z
      .object({ source: z.string().min(1), destination: z.string().min(1) })
      .strict(),
    output: z.object({ removed: z.boolean() }),
  },
  session_inventory: {
    input: sessionInventoryInput,
    output: sessionInventoryOutput,
  },
  github_remotes: {
    input: z.object({ paths: z.array(z.string()) }).strict(),
    output: z.object({
      remotes: z.array(
        z.object({ path: z.string(), url: z.string().nullable() }),
      ),
    }),
  },
  repo_remotes: {
    input: z.object({
      paths: z.array(z.string().min(1).max(4096)).max(128),
      hosts: z.array(repoRouteSchema).max(50).optional(),
    }).strict(),
    output: z.object({
      remotes: z.array(z.object({
        path: z.string(), url: z.string().nullable(), visibilityEligible: z.boolean().optional(),
      })).max(128),
    }),
  },
  worktree_origins: {
    input: z.object({ paths: z.array(z.string().min(1).max(4096)).max(128) }).strict(),
    output: z.object({
      origins: z.array(
        z.object({ path: z.string(), main: z.string().nullable() }),
      ),
    }),
  },
  write_file_chunk: {
    input: writeFileChunkInput,
    output: writeFileChunkOutput,
  },
});
