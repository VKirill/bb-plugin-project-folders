import { ancestors, inheritedStyles } from "./src/modules/project-groups";
import { listAll } from "./list-all";
import { createBbSectionSync } from "./src/modules/bb-sections";
import { repoProviderSchema } from "./src/modules/repo-hosting";
import { makeRepoHosting } from "./src/modules/repo-hosting/server";
import { agentConfiguration } from "./agent-context";
import {
  createSharedFilesModule,
  sharedFilesRpc,
} from "./src/modules/shared-files/server";
import { moveHostContract } from "./move-contract";
import { makeThreadMoves, RELOCATE_MARKER } from "./thread-move";
import { handleMessageDispatch } from "./dispatch-hook";
import { SECTION_ENVIRONMENT_ID } from "./section-tree";
import {
  replacedAdditionalPaths,
  type AdditionalPathEntry,
} from "./src/modules/section-environment";
import { registerSectionEnvironmentProvider } from "./src/modules/section-environment/server";
import {
  createHistoryExportModule,
  isThreadNotFoundError,
  type FinalizeThreadSnapshot,
} from "./src/modules/history-export/server";
import {
  machineExecutionHandlers,
  machineExecutionRpc,
  makeMachineExecution,
} from "./src/modules/machine-execution/server";
import {
  GIT_WORKTREE_PROVIDER_ID,
  worktreeMatchesFolder,
} from "./src/modules/section-spawn";
import { makeProjectMoves } from "./project-move";
import { makeSectionMoves } from "./section-move";
import {
  isAbsoluteRemote,
  joinRemote,
  rebaseRemotePath,
  relativeRemote,
  resolveRemote,
  rootOfRemote,
  sepFor,
  withinRemote as within,
} from "./remote-path";
import { resolveProjectDestination } from "./src/shared/server/project-destination";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { makeExportQueue } from "./export-queue";
import { parseUserError, userError } from "./user-error";
import {
  makeWorkingFolderHandlers,
  workingFolderRpc,
} from "./src/modules/working-folders/server";
import {
  BACKUP_KIND,
  BACKUP_VERSION,
  backupImportModeSchema,
  backupImportResultSchema,
  backupPayloadSchema,
  exportTables,
  importTables,
  parseBackup,
} from "./backup";
import {
  defineRpcContract,
  type BbPluginApi,
  type PluginRpcHandlers,
} from "@get-bb/plugin-sdk";
import type { NewThreadRequest } from "@get-bb/plugin-sdk/app";
import { z } from "zod";
import { makeArchives, archiveSchema } from "./archive";
import { makeSessionPolicies } from "./session-policy-server";
import {
  createThreadContextUsageModule,
  createThreadFlagsModule,
  threadContextUsageRpc,
  threadFlagsRpc,
  threadFlagsTag,
} from "./src/modules/chat-list/server";
import { createFolderNotificationsSync } from "./src/modules/notifications";
import { projectGroupsRpc } from "./src/modules/project-groups/contract";
import { createProjectGroupsRepo } from "./src/modules/project-groups/server";
import { projectSettingsRpc } from "./src/modules/project-settings/contract";
import { projectSettingsHandlers } from "./src/modules/project-settings/server";
import { cleanMoveRpc } from "./src/modules/clean-move/contract";
import { createCleanMoveService } from "./src/modules/clean-move/server";
import {
  resolvedSessionPolicySchema,
  sessionPolicySchema,
} from "./session-policy";
import { deleteProject } from "./project-delete";
import { removeSection, sectionRemoveMode } from "./section-remove";
import {
  AGENTS_BLOCK_END,
  AGENTS_BLOCK_START,
  applyAgentsBlock,
  applyCustomBlock,
  readManagedBlock,
} from "./agents-template";
import {
  applyGitignoreBlock,
  defaultGitignoreConfig,
  gitignoreConfigSchema,
  parseGitignoreConfig,
  type GitignoreConfig,
} from "./gitignore-template";
import {
  folderKey,
  itemStyleSchema,
  NOTIFICATION_LEVELS,
  parseItemStyles,
  parsePrefs,
  prefsSaveSchema,
  prefsSchema,
  projectGroupKey,
  projectKey,
  type ItemStyles,
} from "./preferences";
import {
  cacheKeepaliveSchema,
  createCacheKeepalive,
  createSqliteKeepaliveStore,
  defaultCacheKeepaliveConfig,
  parseCacheKeepaliveConfig,
  type CacheKeepaliveConfig,
} from "./cache-keepalive";
import {
  autoArchiveSchema,
  createAutoArchive,
  defaultAutoArchiveConfig,
  parseAutoArchiveConfig,
  type AutoArchiveConfig,
} from "./auto-archive";
import {
  agentCatalogSchema,
  agentMarker,
  AGENT_MARKER_PATTERN,
  CLI_AGENTS_PLUGIN_ID,
  executionFallbackSchema,
  executionSchema,
  isAgentProvider,
  normalizeExecution,
  hasAgentPin,
  hasModelPin,
  offeredMachineIds,
  resolvedExecutionSchema,
  resolveExecution,
  type AgentCatalog,
  type Execution,
} from "./execution";
import {
  bbDefaultsSchema,
  bbSyncSchema,
  parseRemembered,
  sameRemembered,
  wantedRemembered,
  type BbSync,
} from "./bb-remembered";

const defaultAgentsTemplate = `# Section rules

Keep only facts specific to this folder:
- What lives here (a product, service, client, or topic) and what belongs elsewhere.
- Key workflows, tools, or checks used in this folder.
- Local constraints, non-obvious rules, and anything that must not be changed without confirmation.`;

const defaultProjectTemplate = `# Project rules

- Check before acting: inspect the actual files and data in the workspace instead of guessing; ask only when a decision has real tradeoffs you cannot infer here.
- Keep changes focused: match existing conventions and avoid unrequested edits or unnecessary complexity.
- Respect parallel work: other chats may work in this folder at the same time — check recent changes before editing and leave unrelated edits intact.
- Verify the result: confirm your work with a concrete check appropriate to the task, and state clearly what was verified and what was not.
- Protect secrets: never put passwords, keys, or tokens into project files or replies — name where credentials live instead.`;

import {
  folderSchema,
  sidebarPlaceSchema,
  treeReadRpc,
  type Folder,
} from "./src/modules/tree-data/contract";
import { createSidebarPlaces } from "./src/modules/sidebar-dnd/server/places";
import {
  createTreeListCache,
  type CachedEnvironment,
  type TreeListCache,
} from "./src/modules/tree-data/server/list-cache";
import { getI18nBundle, i18nRpc } from "./src/modules/i18n/server/bundle";
import { clientErrorRpc } from "./src/modules/client-errors/contract";
import { createClientErrorReporter } from "./src/modules/client-errors/server/report";
export type { Folder };
const targetSchema = z.object({
  projectId: z.string().min(1),
  folderId: z.string().nullable(),
  hostId: z.string().min(1).optional(),
});
const createSchema = targetSchema.extend({
  name: z.string().trim().min(1).max(120),
  relativePath: z
    .string()
    .min(1)
    .max(1000)
    .refine((value) => value.trim().length > 0),
  allowFresh: z.boolean().optional(),
});
/** Where execution defaults are pinned: the whole plugin, a project, a section. */
const baseScopeOptions = [
  z.object({ kind: z.literal("global") }),
  z.object({
    kind: z.literal("project"),
    projectId: z.string().min(1),
    hostId: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal("folder"),
    projectId: z.string().min(1),
    folderId: z.string().min(1),
  }),
] as const;
const executionScopeSchema = z.discriminatedUnion("kind", [
  ...baseScopeOptions,
  z.object({ kind: z.literal("machine"), hostId: z.string().min(1) }),
]);
export type ExecutionScope = z.infer<typeof executionScopeSchema>;
/** Session context also has a plugin-wide rule for subthreads. */
const sessionScopeSchema = z.discriminatedUnion("kind", [
  ...baseScopeOptions,
  z.object({ kind: z.literal("subthreads") }),
]);
export type SessionScope = z.infer<typeof sessionScopeSchema>;
const requestSchema = z.object({
  projectId: z.string(),
  providerId: z.string(),
  model: z.string(),
  reasoningLevel: z.string(),
  permissionMode: z.string(),
  environment: z.record(z.string(), z.json()),
  input: z.array(z.json()),
  executionInputSources: z.record(z.string(), z.json()),
  serviceTier: z.string().optional(),
  sessionOptions: z
    .record(z.string().min(1), z.union([z.string(), z.boolean()]))
    .optional(),
  sendAt: z.number().int().optional(),
  pluginSubmission: z
    .object({ pluginId: z.string(), data: z.json() })
    .optional(),
});
export type ComposerRequest = z.input<typeof requestSchema>;
export const sectionsContract = defineRpcContract({
  sections_list: {
    input: z.object({ projectId: z.string().min(1).optional() }).strict(),
    output: z.object({
      sections: z.array(
        z.object({
          id: z.string(),
          projectId: z.string(),
          parentId: z.string().nullable(),
          name: z.string(),
          path: z.string(),
          hostId: z.string(),
          kind: z.enum(["folder", "group"]),
          /** The section's folder on each device (`path-set`); `hostId`/`path` stay its home copy. */
          paths: z
            .array(z.object({ hostId: z.string(), path: z.string() }))
            .optional(),
        }),
      ),
    }),
  },
});
export const rpcContract = defineRpcContract({
  ...treeReadRpc,
  ...sharedFilesRpc,
  ...i18nRpc,
  ...workingFolderRpc,
  ...machineExecutionRpc,
  ...projectSettingsRpc,
  thread_move: {
    input: targetSchema.extend({ threadId: z.string().min(1) }),
    output: z.object({
      path: z.string(),
      /** The chat was asked to switch its own directory and is doing it now. */
      asked: z.boolean().default(false),
    }),
  },
  thread_section: {
    input: z.object({ threadId: z.string() }),
    output: z.object({
      section: z
        .object({
          label: z.string(),
          compactLabel: z.string(),
          path: z.string(),
          projectName: z.string(),
        })
        .nullable(),
      /**
       * The chat has no workspace yet — a thread handed off to a new one is
       * created before its environment exists. Ask again instead of settling
       * on the bare project name.
       */
      pending: z.boolean(),
    }),
  },
  ...threadContextUsageRpc,
  ...threadFlagsRpc,
  project_move: {
    input: z.object({
      projectId: z.string(),
      hostId: z.string(),
      destination: z.string().min(1),
      leaveSymlink: z.boolean().optional(),
    }),
    output: z.object({ destination: z.string(), complete: z.boolean() }),
  },
  pending_moves: {
    input: z.null(),
    output: z.array(
      z.object({
        projectId: z.string(),
        hostId: z.string(),
        destination: z.string(),
        error: z.string().nullable(),
      }),
    ),
  },
  group_create: {
    input: targetSchema.extend({ name: z.string().trim().min(1).max(120) }),
    output: folderSchema,
  },
  group_delete: {
    input: z.object({ folderId: z.string().min(1) }),
    output: z.object({ ok: z.literal(true) }),
  },
  sidebar_place: {
    input: z.object({
      threadIds: z.array(z.string().min(1)).min(1).max(1000),
      target: sidebarPlaceSchema.nullable(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  thread_place: {
    input: z.object({
      threadId: z.string().min(1),
      projectId: z.string().min(1),
      /** A section id, or null for the project root. */
      folderId: z.string().min(1).nullable(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  thread_place_clear: {
    input: z.object({ threadId: z.string().min(1) }),
    output: z.object({ ok: z.literal(true) }),
  },
  section_reparent: {
    input: z.object({
      folderId: z.string().min(1),
      /** A group or section id, or null for the project root. */
      parentId: z.string().min(1).nullable(),
      order: z.array(z.string().min(1)).min(1).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  section_move: {
    input: z.object({
      folderId: z.string().min(1),
      destination: z.string().min(1),
      leaveSymlink: z.boolean().optional(),
    }),
    output: z.object({ destination: z.string(), complete: z.boolean() }),
  },
  pending_section_moves: {
    input: z.null(),
    output: z.array(
      z.object({
        folderId: z.string(),
        destination: z.string(),
        error: z.string().nullable(),
      }),
    ),
  },
  folder_edit: {
    input: z.object({
      hostId: z.string().min(1),
      parent: z.string().min(1),
      name: z.string().min(1).max(255),
      action: z.enum(["create", "delete"]),
    }),
    output: z.object({ path: z.string() }),
  },
  project_browse: {
    input: z.object({ hostId: z.string().min(1), path: z.string().optional() }),
    output: z.object({
      path: z.string(),
      parent: z.string().nullable(),
      roots: z.array(z.string()),
      directories: z.array(z.object({ name: z.string(), path: z.string() })),
    }),
  },
  project_create: {
    input: z.object({
      hostId: z.string().min(1),
      name: z.string().trim().min(1).max(120),
      path: z.string().min(1),
    }),
    output: z.object({ id: z.string() }),
  },
  project_delete: {
    input: z.object({
      projectId: z.string().min(1),
      files: z.enum(["keep", "archive"]),
    }),
    output: z.object({
      ok: z.literal(true),
      files: z.enum(["keep", "archive"]),
      archivePath: z.string().nullable(),
    }),
  },
  copy_add: {
    input: z.object({
      projectId: z.string().min(1),
      hostId: z.string().min(1),
      path: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  copy_remove: {
    input: z.object({
      projectId: z.string().min(1),
      hostId: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  copy_edit: {
    input: z.object({
      projectId: z.string().min(1),
      hostId: z.string().min(1),
      path: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  section_path_set: {
    input: z.object({
      folderId: z.string().min(1),
      hostId: z.string().min(1),
      path: z.string().trim().min(1),
    }),
    output: z.object({ ok: z.literal(true), path: z.string() }),
  },
  section_path_remove: {
    input: z.object({
      folderId: z.string().min(1),
      hostId: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  section_home_set: {
    input: z.object({
      folderId: z.string().min(1),
      hostId: z.string().min(1),
    }),
    output: z.object({ ok: z.literal(true), hostId: z.string(), path: z.string() }),
  },
  archive_list: {
    input: z.null(),
    output: z.object({ archives: z.array(archiveSchema) }),
    tags: () => ["tree"],
  },
  archive_matches: {
    input: createSchema,
    output: z.object({ archives: z.array(archiveSchema) }),
  },
  archive: { input: z.object({ folderId: z.string() }), output: archiveSchema },
  section_remove: {
    input: z.object({
      folderId: z.string().min(1),
      mode: z.enum(sectionRemoveMode),
    }),
    output: z.object({
      ok: z.literal(true),
      mode: z.enum(sectionRemoveMode),
    }),
  },
  restore: { input: z.object({ id: z.string() }), output: folderSchema },
  create: { input: createSchema, output: folderSchema },
  locations: {
    input: targetSchema,
    output: z.object({
      locations: z.array(
        z.object({
          hostId: z.string(),
          name: z.string(),
          path: z.string().nullable(),
          available: z.boolean(),
          reason: z.string().nullable(),
        }),
      ),
    }),
  },
  browse: {
    input: targetSchema.extend({ relative: z.string() }),
    output: z.object({
      relative: z.string(),
      directories: z.array(
        z.object({ name: z.string(), relative: z.string() }),
      ),
    }),
  },
  rename: {
    input: targetSchema.extend({ name: z.string().trim().min(1).max(120) }),
    output: z.object({ ok: z.boolean() }),
  },
  forget: { input: targetSchema, output: z.object({ ok: z.boolean() }) },
  reorder: {
    input: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("projects"),
        ids: z.array(z.string().min(1)).min(1),
      }),
      z.object({
        kind: z.literal("sections"),
        projectId: z.string().min(1),
        parentId: z.string().nullable(),
        ids: z.array(z.string().min(1)).min(1),
      }),
    ]),
    output: z.object({ ok: z.literal(true) }),
  },
  agents_apply: {
    input: z.null(),
    output: z.object({
      updated: z.number().int(),
      unchanged: z.number().int(),
      failed: z.number().int(),
      error: z.string().nullable(),
    }),
  },
  rules_read: {
    input: targetSchema,
    output: z.object({
      content: z.string(),
      claude: z.string().nullable(),
      sha: z.string().nullable(),
      path: z.string(),
      mode: z.enum(["manual", "inherit", "custom"]),
      template: z.string(),
      projectTemplate: z.string(),
      custom: z.string(),
      customTarget: z.enum(["file", "session", "both"]),
      startup: z.string(),
      suggestedSection: z.string(),
      suggestedProject: z.string(),
    }),
  },
  rules_save: {
    input: targetSchema.extend({
      content: z.string().max(100000),
      sha: z.string().nullable(),
      file: z.enum(["AGENTS.md", "CLAUDE.md"]).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  rules_settings_save: {
    input: z.object({
      projectId: z.string().min(1),
      folderId: z.string().nullable(),
      mode: z.enum(["manual", "inherit", "custom"]),
      sectionTemplate: z.string().max(20000),
      projectTemplate: z.string().max(20000).optional(),
      custom: z.string().max(20000).optional(),
      customTarget: z.enum(["file", "session", "both"]).optional(),
      startup: z.string().max(4000).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  execution_read: {
    input: z.object({ scope: executionScopeSchema }),
    output: z.object({
      /** What this very place pins; empty groups are simply absent. */
      own: executionSchema,
      /** What a new chat here starts with once inheritance is applied. */
      effective: resolvedExecutionSchema,
      /** What the parents alone would give, shown while a group is off. */
      inherited: resolvedExecutionSchema,
      /** The machine the pickers and the agent list resolve against. */
      hostId: z.string().nullable(),
      /** Machines this place can pin: home host plus path copies, or every host globally. */
      hosts: z.array(z.object({ id: z.string(), name: z.string() })),
      /** Every BB host, so a pin outside the offered list still has a name. */
      knownHosts: z.array(z.object({ id: z.string(), name: z.string() })),
      /** What BB itself would start with here: shown, and used as the seed. */
      fallback: executionFallbackSchema.nullable(),
      agents: agentCatalogSchema,
      /** The project page only: BB's remembered row beside the plugin's pins. */
      bb: bbDefaultsSchema.nullable().optional(),
    }),
  },
  execution_save: {
    input: z.object({ scope: executionScopeSchema, value: executionSchema }),
    output: z.object({
      ok: z.literal(true),
      /** A project save also writes BB's remembered defaults; this is how it went. */
      bb: bbSyncSchema.optional(),
    }),
  },
  /** Projects and sections that pin their own model or agent over the plugin-wide default. */
  execution_overrides: {
    input: z.object({}).strict(),
    output: z.object({
      places: z.array(
        z.object({
          projectId: z.string(),
          projectName: z.string().nullable(),
          folderId: z.string().nullable(),
          folderName: z.string().nullable(),
          model: z.boolean(),
          agent: z.boolean(),
        }),
      ),
    }),
  },
  /**
   * Drops every project and section model and agent pin, so they all take the
   * plugin-wide default. Machine, environment and access pins stay.
   */
  execution_reset_all: {
    input: z.object({}).strict(),
    output: z.object({ ok: z.literal(true), places: z.number().int() }),
  },
  /** Compares the project's plugin setting with BB's remembered defaults; never writes them. */
  execution_remember: {
    input: z.object({ projectId: z.string().min(1) }),
    output: bbSyncSchema,
  },
  /** Whether the running BB can enforce session context rules at all. */
  session_policy_capability: {
    input: z.null(),
    output: z.object({ available: z.boolean() }),
  },
  session_policy_read: {
    input: z.object({ scope: sessionScopeSchema }),
    output: z.object({
      own: sessionPolicySchema,
      /** Skills bound to a place above (on here) or elsewhere (off here), with where. */
      boundAbove: z.record(z.string(), z.array(z.string())),
      boundElsewhere: z.record(z.string(), z.array(z.string())),
      userInstructionsFile: z.object({ path: z.string(), exists: z.boolean() }),
      inherited: resolvedSessionPolicySchema,
      effective: resolvedSessionPolicySchema,
    }),
  },
  session_policy_save: {
    input: z.object({
      scope: sessionScopeSchema,
      value: sessionPolicySchema,
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  session_policy_inventory: {
    input: z.object({ scope: sessionScopeSchema }),
    output: z.record(
      z.enum(["bbPlugins", "skills", "mcpServers", "nativePlugins"]),
      z.array(
        z.object({
          name: z.string(),
          label: z.string(),
          /** A BB built-in plugin or its skill: no rule can leave it out. */
          required: z.boolean().optional(),
          /** A skill of a plugin the owner pinned: required, labelled as pinned. */
          pinned: z.boolean().optional(),
          /** For skills: where the Agent tools plugin files it, when installed. */
          category: z
            .object({
              path: z.array(z.string()),
              pathEn: z.array(z.string()),
              order: z.number(),
            })
            .optional(),
          /** For BB plugins: what the plugin adds to agent sessions. */
          adds: z
            .object({
              /** BB says no rule can leave this plugin out. */
              required: z.boolean().optional(),
              instructions: z.boolean(),
              configure: z.boolean(),
              tools: z.number(),
              skills: z.number(),
            })
            .optional(),
        }),
      ),
    ),
  },
  section_bb_id: {
    input: z.object({
      folderId: z.string().min(1),
    }),
    output: z.object({
      bbSectionId: z.string().nullable(),
    }),
  },
  execution_agents: {
    input: z.object({
      scope: executionScopeSchema,
      providerId: z.string().min(1).max(100),
    }),
    output: agentCatalogSchema,
  },
  agents_config: {
    input: z.null(),
    output: z.object({
      autoCreate: z.boolean(),
      customTarget: z.enum(["file", "session", "both"]),
      startup: z.string(),
      template: z.string(),
      projectTemplate: z.string(),
      custom: z.string(),
      defaultTemplate: z.string().optional(),
      defaultProjectTemplate: z.string().optional(),
    }),
  },
  agents_config_save: {
    input: z.object({
      autoCreate: z.boolean(),
      template: z.string().max(20000),
      projectTemplate: z.string().max(20000),
      custom: z.string().max(20000),
      customTarget: z.enum(["file", "session", "both"]),
      startup: z.string().max(4000),
    }),
    output: z.object({
      autoCreate: z.boolean(),
      customTarget: z.enum(["file", "session", "both"]),
      startup: z.string(),
      template: z.string(),
      projectTemplate: z.string(),
      custom: z.string(),
      defaultTemplate: z.string().optional(),
      defaultProjectTemplate: z.string().optional(),
    }),
  },
  spawn: {
    input: targetSchema.extend({ request: requestSchema }),
    output: z.object({ id: z.string() }),
  },
  sync: {
    input: z.object({ threadId: z.string() }),
    output: z.object({ path: z.string() }),
  },
  prefs_save: {
    input: z.object({
      prefs: prefsSaveSchema,
      /** Replaces every per-item look when present (import, reset). */
      items: z.record(z.string(), itemStyleSchema).optional(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  item_style_save: {
    input: z.object({
      key: z.string().regex(/^[pfmg]:.{1,200}$/),
      style: itemStyleSchema.nullable(),
    }),
    output: z.object({ ok: z.literal(true) }),
  },
  ...projectGroupsRpc,
  ...cleanMoveRpc,
  folder_notifications_set: {
    input: z.object({
      projectId: z.string().min(1),
      folderId: z.string().min(1).nullable(),
      level: z.enum(["inherit", ...NOTIFICATION_LEVELS]),
    }),
    output: z.object({
      ok: z.literal(true),
      available: z.boolean(),
      applied: z.number().int().nonnegative(),
      preserved: z.number().int().nonnegative(),
    }),
  },
  backup_export: {
    input: z.null(),
    output: backupPayloadSchema,
  },
  backup_import: {
    input: z.object({
      backup: z.json(),
      mode: backupImportModeSchema.optional(),
    }),
    output: backupImportResultSchema,
  },
  cache_keepalive_get: {
    input: z.null(),
    output: cacheKeepaliveSchema,
  },
  cache_keepalive_save: {
    input: cacheKeepaliveSchema,
    output: cacheKeepaliveSchema,
  },
  auto_archive_get: {
    input: z.null(),
    output: autoArchiveSchema,
  },
  auto_archive_save: {
    input: autoArchiveSchema,
    output: autoArchiveSchema,
  },
  auto_archive_run: {
    input: z.null(),
    output: z.object({ archived: z.number().int() }),
  },
  gitignore_get: {
    input: z.null(),
    output: gitignoreConfigSchema,
  },
  gitignore_save: {
    input: gitignoreConfigSchema,
    output: gitignoreConfigSchema,
  },
  gitignore_apply_all: {
    input: z.null(),
    output: z.object({
      updated: z.number().int(),
      unchanged: z.number().int(),
      skipped: z.number().int(),
      failed: z.number().int(),
      error: z.string().optional(),
    }),
  },
});
/**
 * The bundle runs from dist/server.js. Newer BB (checked: 0.48.1) copies
 * package.json into dist/, BB 0.43 does not, and a throw here fails the whole
 * plugin load. So the plugin root is read too, and a missing file never stops
 * the plugin.
 */
export function readPluginVersion(
  from: string | URL = import.meta.url,
): string {
  for (const candidate of ["./package.json", "../package.json"]) {
    try {
      const pkg = JSON.parse(
        readFileSync(new URL(candidate, from), "utf8"),
      ) as { version?: unknown };
      if (typeof pkg.version === "string") return pkg.version;
    } catch {
      // Not at this place; try the next one.
    }
  }
  return "unknown";
}
const pluginVersion = readPluginVersion();
const safeJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const withinTree = within;

export function resolveFolderPath(root: string, relative: string) {
  if (
    isAbsoluteRemote(relative) ||
    relative
      .split(/[\\/]/)
      .some((p) => p === ".." || p === ".bb" || p === ".git") ||
    /[\x00-\x1f]/.test(relative)
  )
    throw userError("srv_path_relative_invalid");
  const normRoot = resolveRemote(root);
  const sep = sepFor(normRoot);
  const result = resolveRemote(normRoot, relative);
  if (
    result === normRoot ||
    !result.startsWith(normRoot.endsWith(sep) ? normRoot : normRoot + sep)
  )
    throw userError("srv_path_outside_parent");
  return result;
}
export default async function plugin(bb: BbPluginApi) {
  /** Pre-0.4.1 declarative fields: read once to migrate, then no longer registered. */
  const legacyDescriptors = {
    agents_auto_create: {
      type: "boolean",
      label: "Автосоздание AGENTS.md",
      description:
        "При создании проекта, раздела или подраздела сразу создать AGENTS.md и вписать шаблон в блок с метками в конце файла.",
      default: false,
    },
    agents_project_template: {
      type: "string",
      label: "Шаблон проектов",
      description: `Вписывается в конец AGENTS.md корня проекта между служебными метками ${AGENTS_BLOCK_START} и ${AGENTS_BLOCK_END}. Текст выше меток не меняется, а новый шаблон обновляет блок между теми же метками.`,
      experimental_multiline: true,
      experimental_schema: z.string().max(20000),
      default: defaultProjectTemplate,
    },
    agents_template: {
      type: "string",
      label: "Шаблон разделов",
      description: `Вписывается в конец AGENTS.md новых разделов любой глубины между служебными метками ${AGENTS_BLOCK_START} и ${AGENTS_BLOCK_END}. Раздел может задать свой шаблон в диалоге «Правила»; текст выше меток не меняется.`,
      experimental_multiline: true,
      experimental_schema: z.string().max(20000),
      default: defaultAgentsTemplate,
    },
    agents_custom: {
      type: "string",
      label: "Свои правила",
      description:
        "Необязательные индивидуальные правила (роутинг моделей, делегирование в Tasks или Агентство). Действуют во всём дереве, пока проект или раздел не задал свои.",
      experimental_multiline: true,
      experimental_schema: z.string().max(20000),
      default: "",
    },
    agents_custom_target: {
      type: "string",
      label: "Куда применять свои правила",
      description:
        "file — дописывать в AGENTS.md и CLAUDE.md, они действуют и в консоли; session — отдавать инструкциями агенту, запущенному из BB, не трогая файлы; both — и то и другое.",
      experimental_schema: z.enum(["file", "session", "both"]),
      default: "file",
    },
    agents_startup: {
      type: "string",
      label: "Стартовое поручение",
      description:
        "Одноразовый текст, который дописывается к первому сообщению нового чата: например «запусти скилл и пришли текущие задачи». В файлы не пишется и в следующих ходах не повторяется.",
      experimental_multiline: true,
      experimental_schema: z.string().max(4000),
      default: "",
    },
  } as const;
  const db = bb.storage.database();
  bb.storage.migrate(db, [
    `CREATE TABLE folders (id TEXT PRIMARY KEY, projectId TEXT NOT NULL, hostId TEXT NOT NULL, parentId TEXT, name TEXT NOT NULL, path TEXT NOT NULL, UNIQUE(projectId,hostId,path))`,
    `CREATE TABLE exports (threadId TEXT PRIMARY KEY, path TEXT, error TEXT, updatedAt INTEGER)`,
    `CREATE TABLE folder_archives (id TEXT PRIMARY KEY, createdAt INTEGER NOT NULL, data TEXT NOT NULL)`,
    `CREATE TABLE project_moves (id TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    `CREATE TABLE thread_moves (threadId TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    `CREATE TABLE folder_rules (folderId TEXT PRIMARY KEY, mode TEXT NOT NULL, template TEXT NOT NULL)`,
    `ALTER TABLE folders ADD COLUMN sort INTEGER NOT NULL DEFAULT 0`,
    `CREATE TABLE project_order (projectId TEXT PRIMARY KEY, sort INTEGER NOT NULL)`,
    `CREATE TABLE project_rules (projectId TEXT PRIMARY KEY, mode TEXT NOT NULL, projectTemplate TEXT NOT NULL, sectionTemplate TEXT NOT NULL)`,
    `ALTER TABLE folder_rules ADD COLUMN custom TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE project_rules ADD COLUMN custom TEXT NOT NULL DEFAULT ''`,
    // Where custom rules go: the files, the BB session instructions, or both.
    `ALTER TABLE folder_rules ADD COLUMN customTarget TEXT NOT NULL DEFAULT 'file'`,
    `ALTER TABLE project_rules ADD COLUMN customTarget TEXT NOT NULL DEFAULT 'file'`,
    // One-shot text appended to the first message of a new chat here.
    `ALTER TABLE folder_rules ADD COLUMN startup TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE project_rules ADD COLUMN startup TEXT NOT NULL DEFAULT ''`,
    // Section relocations: one persisted barrier per folder for retry after a failure.
    `CREATE TABLE section_moves (folderId TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    // Shared UI preferences and per-project/section looks (key p:<project> or f:<folder>).
    `CREATE TABLE preferences (key TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    `CREATE TABLE item_styles (key TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    // Groups arrange sections without a folder of their own.
    `ALTER TABLE folders ADD COLUMN kind TEXT NOT NULL DEFAULT 'folder'`,
    // Where a chat is filed by hand, when that is not where it works.
    `CREATE TABLE thread_places (threadId TEXT PRIMARY KEY, projectId TEXT NOT NULL, folderId TEXT)`,
    // Provider, model, permissions and agent a new chat starts with.
    // Key 'g' is the plugin-wide default, p:<project> and f:<folder> override it.
    `CREATE TABLE execution_defaults (key TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    // Session context rules (plugins, skills, MCP, CLI plugins); same keys.
    `CREATE TABLE session_policies (key TEXT PRIMARY KEY, data TEXT NOT NULL)`,
    `CREATE TABLE pending_exports (threadId TEXT PRIMARY KEY)`,
    `CREATE TABLE folder_paths (folderId TEXT NOT NULL, hostId TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY (folderId, hostId))`,
    `INSERT OR IGNORE INTO folder_paths (folderId, hostId, path) SELECT id, hostId, path FROM folders WHERE kind IS NULL OR kind = 'folder'`,
    `CREATE TABLE folders_v2 (id TEXT PRIMARY KEY, projectId TEXT NOT NULL, hostId TEXT NOT NULL, parentId TEXT, name TEXT NOT NULL, path TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'folder')`,
    `INSERT INTO folders_v2 (id, projectId, hostId, parentId, name, path, sort, kind) SELECT id, projectId, hostId, parentId, name, path, sort, kind FROM folders`,
    `DROP TABLE folders`,
    `ALTER TABLE folders_v2 RENAME TO folders`,
    `CREATE TABLE thread_keepalive (threadId TEXT PRIMARY KEY, idleAt INTEGER NOT NULL DEFAULT 0, wakes INTEGER NOT NULL DEFAULT 0, updatedAt INTEGER NOT NULL DEFAULT 0, lastPingAt INTEGER)`,
    `CREATE TABLE bb_section_imports (bbSectionId TEXT NOT NULL, projectId TEXT NOT NULL, folderId TEXT NOT NULL, PRIMARY KEY (bbSectionId, projectId))`,
    `CREATE TABLE bb_thread_section_imports (threadId TEXT PRIMARY KEY, bbSectionId TEXT NOT NULL)`,
    `CREATE TABLE delete_finalize_state (threadId TEXT PRIMARY KEY, firstAskedAt INTEGER NOT NULL, doneAt INTEGER, lastError TEXT)`,
    `ALTER TABLE delete_finalize_state ADD COLUMN deletedAt INTEGER`,
    `ALTER TABLE delete_finalize_state ADD COLUMN exportedUpdatedAt INTEGER`,
    `CREATE TABLE pending_native_exports (threadId TEXT PRIMARY KEY)`,
    `CREATE TABLE thread_export_snapshots (threadId TEXT PRIMARY KEY, projectId TEXT NOT NULL, environmentId TEXT, workEnvironmentIds TEXT, deletedAt INTEGER, updatedAt INTEGER)`,
    `CREATE TABLE managed_thread_notifications (threadId TEXT PRIMARY KEY, level TEXT NOT NULL)`,
    `CREATE TABLE project_groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE project_group_members (projectId TEXT PRIMARY KEY, groupId TEXT NOT NULL)`,
    `CREATE TABLE thread_flags (threadId TEXT PRIMARY KEY, flaggedAt INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS fork_group_parents(groupId TEXT PRIMARY KEY, parentId TEXT NOT NULL)`,
    `CREATE TABLE sidebar_places (threadId TEXT PRIMARY KEY, kind TEXT NOT NULL, id TEXT NOT NULL)`,
    `CREATE TRIGGER sidebar_folder_removed AFTER DELETE ON folders BEGIN
       DELETE FROM sidebar_places WHERE kind='folder' AND id=OLD.id;
     END`,
    `CREATE TRIGGER sidebar_group_removed AFTER DELETE ON project_groups BEGIN
       DELETE FROM sidebar_places WHERE kind='group' AND id=OLD.id;
     END`,
  ]);
  const sidebarPlaces = createSidebarPlaces(bb, db);
  const projectGroupsRepo = createProjectGroupsRepo(db);
  const bbSectionSync = createBbSectionSync({ db, sdk: bb.sdk, log: bb.log });
  const loadCacheKeepaliveConfig = (): CacheKeepaliveConfig => {
    const row = db
      .prepare("SELECT data FROM preferences WHERE key='cache_keepalive'")
      .get() as { data: string } | undefined;
    return row ? parseCacheKeepaliveConfig(safeJson(row.data)) : defaultCacheKeepaliveConfig;
  };
  let currentKeepaliveConfig = loadCacheKeepaliveConfig();
  const keepaliveStore = createSqliteKeepaliveStore(db);
  const cacheKeepalive = createCacheKeepalive({
    pluginId: bb.pluginId,
    sdk: bb.sdk,
    store: keepaliveStore,
    getConfig: () => currentKeepaliveConfig,
    log: bb.log,
  });
  bb.onDispose(() => cacheKeepalive.dispose());
  bb.events.on("thread.idle", ({ thread }) => cacheKeepalive.onThreadIdle(thread));
  bb.events.on("thread.archived", ({ thread }) => cacheKeepalive.onThreadRemoved(thread.id));
  bb.events.on("thread.deleted", ({ thread }) => cacheKeepalive.onThreadRemoved(thread.id));
  // Quiet chats older than N days go to BB's archive; off by default.
  const loadAutoArchiveConfig = (): AutoArchiveConfig => {
    const row = db
      .prepare("SELECT data FROM preferences WHERE key='auto_archive'")
      .get() as { data: string } | undefined;
    return row ? parseAutoArchiveConfig(safeJson(row.data)) : defaultAutoArchiveConfig;
  };
  let currentAutoArchiveConfig = loadAutoArchiveConfig();
  const loadGitignoreConfig = (): GitignoreConfig => {
    const row = db
      .prepare("SELECT data FROM preferences WHERE key='gitignore'")
      .get() as { data: string } | undefined;
    return row
      ? parseGitignoreConfig(safeJson(row.data))
      : defaultGitignoreConfig;
  };
  let currentGitignoreConfig = loadGitignoreConfig();
  const autoArchive = createAutoArchive({
    sdk: bb.sdk,
    getConfig: () => currentAutoArchiveConfig,
    log: bb.log,
  });
  bb.onDispose(() => autoArchive.dispose());
  type AgentsSettings = {
    agents_auto_create: boolean;
    agents_project_template: string;
    agents_template: string;
    agents_custom: string;
    agents_custom_target: RuleTarget;
    agents_startup: string;
  };
  const agentsDefaults: AgentsSettings = {
    agents_auto_create: false,
    agents_project_template: defaultProjectTemplate,
    agents_template: defaultAgentsTemplate,
    agents_custom: "",
    agents_custom_target: "file",
    agents_startup: "",
  };
  const agentsSchema = z.object({
    agents_auto_create: z.boolean(),
    agents_project_template: z.string().max(20000),
    agents_template: z.string().max(20000),
    agents_custom: z.string().max(20000),
    agents_custom_target: z.enum(["file", "session", "both"]),
    agents_startup: z.string().max(4000),
  });
  const parseAgents = (value: unknown): AgentsSettings => {
    const out = { ...agentsDefaults } as Record<string, unknown>;
    if (value && typeof value === "object")
      for (const [k, v] of Object.entries(value)) {
        const field = agentsSchema.shape[k as keyof typeof agentsSchema.shape];
        if (field?.safeParse(v).success) out[k] = v;
      }
    return out as AgentsSettings;
  };
  const saveAgents = (value: AgentsSettings) =>
    db
      .prepare(
        "INSERT INTO preferences (key, data) VALUES ('agents', ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      )
      .run(JSON.stringify(value));
  const agentsRow = db
    .prepare("SELECT data FROM preferences WHERE key='agents'")
    .get() as { data: string } | undefined;
  // The agent hook is synchronous, so the shared values are kept in memory.
  let shared: AgentsSettings;
  if (agentsRow) shared = parseAgents(safeJson(agentsRow.data));
  else {
    // Rules used to be declarative plugin settings, which BB renders as a raw
    // block above the plugin's own settings screen. Copy them once; from the
    // next load the fields are no longer registered and the block disappears.
    let legacy: unknown = null;
    try {
      legacy = await bb.settings.define(legacyDescriptors).get();
    } catch (e) {
      bb.log.warn(`Legacy settings migration: ${String(e)}`);
    }
    shared = parseAgents(legacy);
    saveAgents(shared);
  }
  const folders = () =>
    db.prepare("SELECT * FROM folders ORDER BY sort, name").all() as Folder[];
  const isGroup = (f: object | null | undefined) =>
    !!f && (f as { kind?: string }).kind === "group";
  const pathRows = () =>
    db.prepare("SELECT folderId, hostId, path FROM folder_paths").all() as {
      folderId: string;
      hostId: string;
      path: string;
    }[];
  const pathsOf = (folderId: string) =>
    pathRows().filter((r) => r.folderId === folderId);
  const writePath = (folderId: string, hostId: string, folderPath: string) =>
    db
      .prepare(
        "INSERT INTO folder_paths (folderId, hostId, path) VALUES (?, ?, ?) ON CONFLICT(folderId, hostId) DO UPDATE SET path=excluded.path",
      )
      .run(folderId, hostId, folderPath);
  const withPaths = (f: Folder): Folder => {
    if (isGroup(f)) return { ...f, paths: [] };
    const extra = pathsOf(f.id);
    return {
      ...f,
      paths: extra.length
        ? extra.map((r) => ({ hostId: r.hostId, path: r.path }))
        : [{ hostId: f.hostId, path: f.path }],
    };
  };
  const bindFolder = (f: Folder, hostId: string): Folder | null => {
    const p =
      pathsOf(f.id).find((r) => r.hostId === hostId)?.path ??
      (f.hostId === hostId ? f.path : null);
    return p ? { ...f, hostId, path: p, paths: withPaths(f).paths } : null;
  };
  const foldersAt = (
    hostId: string,
    workspace: string,
    projectId?: string | null,
  ) => {
    const p = canonicalPath(hostId, workspace);
    const ids = new Set(
      pathRows()
        .filter((r) => r.hostId === hostId && r.path === p)
        .map((r) => r.folderId),
    );
    return folders().filter(
      (f) =>
        !isGroup(f) &&
        (projectId == null || f.projectId === projectId) &&
        ((f.hostId === hostId && f.path === p) || ids.has(f.id)),
    );
  };
  const isAncestorOf = (ancestorId: string, node: Folder) => {
    const visited = new Set<string>();
    let cur: Folder | undefined = node;
    while (cur?.parentId && !visited.has(cur.id)) {
      visited.add(cur.id);
      cur = folders().find((x) => x.id === cur!.parentId);
      if (cur?.id === ancestorId) return true;
    }
    return false;
  };
  /** Unique match, or the ancestor when a section and its descendants share a folder. */
  const sectionForMatches = (matches: Folder[]): Folder | null => {
    if (matches.length <= 1) return matches[0] ?? null;
    return (
      matches.find((candidate) =>
        matches.every(
          (other) =>
            other.id === candidate.id || isAncestorOf(candidate.id, other),
        ),
      ) ?? null
    );
  };
  let notifyGithubChange = () => {};
  const readUiPreferences = () => {
    const row = db.prepare("SELECT data FROM preferences WHERE key='ui'").get() as { data: string } | undefined;
    return parsePrefs(row ? safeJson(row.data) : null);
  };
  const repoHosting = makeRepoHosting({
    preferences: () => readUiPreferences().projects,
    resolve: async (hostId, paths, hosts) => {
      const result = await bb.hosts.experimental_client({ contract: moveHostContract })
        .call("repo_remotes", { paths, hosts }, { hostId });
      return result.remotes;
    },
    changed: () => notifyGithubChange(),
  });
  bb.onDispose(repoHosting.dispose);
  const forgetGithub = repoHosting.forget;
  /**
   * Linked git worktrees (`git worktree add ../repo-feature-x`) sit beside the
   * section's folder, not in it. Their main checkout, read on the device, puts
   * a chat that moved into one back under the section it came from.
   */
  const WORKTREE_RETRY_MS = 10 * 60 * 1000;
  const worktreeCacheKey = (hostId: string, path: string) => `${hostId}\0${path}`;
  const worktreeMains = new Map<string, { main: string | null; at: number }>();
  const worktreeRefreshing = new Set<string>();
  const sectionForEnvironment = (
    hostId: string,
    envPath: string,
    projectId: string,
    rootPaths: readonly string[],
    additionalPaths?: readonly AdditionalPathEntry[] | null,
  ): Folder | null => {
    const atRoot = rootPaths.includes(canonicalPath(hostId, envPath));
    const own = atRoot ? null : sectionForMatches(foldersAt(hostId, envPath, projectId));
    if (own) return own;
    for (const replaced of replacedAdditionalPaths(additionalPaths)) {
      if (rootPaths.includes(canonicalPath(hostId, replaced))) continue;
      const fromAdditional = sectionForMatches(
        foldersAt(hostId, replaced, projectId),
      );
      if (fromAdditional) return fromAdditional;
    }
    if (atRoot) return null;
    const main = worktreeMains.get(worktreeCacheKey(hostId, envPath))?.main;
    if (!main) return null;
    // A worktree of the project's own checkout stays at the project root.
    if (rootPaths.includes(canonicalPath(hostId, main))) return null;
    return sectionForMatches(foldersAt(hostId, main, projectId));
  };
  const refreshWorktreeHost = async (hostId: string, paths: string[]) => {
    let dirty = false;
    const now = Date.now();
    try {
      const result = await bb.hosts
        .experimental_client({ contract: moveHostContract })
        .call("worktree_origins", { paths }, { hostId });
      const found = new Map(
        result.origins
          .filter((o) => paths.includes(o.path))
          .map((o) => [o.path, o.main] as const),
      );
      for (const p of paths) {
        const key = worktreeCacheKey(hostId, p);
        const main = found.get(p) ?? null;
        if ((worktreeMains.get(key)?.main ?? null) !== main) dirty = true;
        worktreeMains.set(key, { main, at: now });
      }
    } catch {
      // A device on an older plugin build has no worktree_origins: retry later.
      for (const p of paths) {
        const key = worktreeCacheKey(hostId, p);
        worktreeMains.set(key, { main: worktreeMains.get(key)?.main ?? null, at: now });
      }
    }
    return dirty;
  };
  const scheduleWorktreeRefresh = (
    connected: Set<string>,
    pending: { hostId: string; path: string }[],
  ) => {
    const byHost = new Map<string, string[]>();
    const now = Date.now();
    for (const { hostId, path: p } of pending) {
      if (!connected.has(hostId)) continue;
      const hit = worktreeMains.get(worktreeCacheKey(hostId, p));
      // A found main checkout does not change; an unknown one is asked again later.
      if (hit && (hit.main || now - hit.at < WORKTREE_RETRY_MS)) continue;
      const list = byHost.get(hostId) ?? [];
      if (!list.includes(p)) list.push(p);
      byHost.set(hostId, list);
    }
    for (const [hostId, paths] of byHost) {
      if (!paths.length || worktreeRefreshing.has(hostId)) continue;
      worktreeRefreshing.add(hostId);
      void refreshWorktreeHost(hostId, paths.slice(0, 128))
        .then((dirty) => {
          if (dirty) notifyGithubChange();
        })
        .finally(() => worktreeRefreshing.delete(hostId));
    }
  };
  /** Where custom rules apply: the AGENTS.md files, BB sessions, or both. */
  type RuleTarget = "file" | "session" | "both";
  type FolderRule = {
    mode: string;
    template: string;
    custom?: string;
    customTarget?: string;
    startup?: string;
  };
  const folderRule = (folderId: string): FolderRule | undefined =>
    db
      .prepare(
        "SELECT mode, template, custom, customTarget, startup FROM folder_rules WHERE folderId=?",
      )
      .get(folderId) as FolderRule | undefined;
  type ProjectRule = {
    mode: string;
    projectTemplate: string;
    sectionTemplate: string;
    custom?: string;
    customTarget?: string;
    startup?: string;
  };
  const projectRule = (projectId: string): ProjectRule | undefined =>
    db
      .prepare(
        "SELECT mode, projectTemplate, sectionTemplate, custom, customTarget, startup FROM project_rules WHERE projectId=?",
      )
      .get(projectId) as ProjectRule | undefined;
  const rulesAllowed = (f: Folder | null) => f === null || !isGroup(f);
  /** The nearest ancestor with a real folder (the group itself excluded); null is the project root. */
  const folderAnchor = (f: Folder | null): Folder | null => {
    let cur = f;
    const visited = new Set<string>();
    while (cur && isGroup(cur) && !visited.has(cur.id)) {
      visited.add(cur.id);
      const parentId: string | null = cur.parentId;
      cur = parentId
        ? (folders().find((x) => x.id === parentId) ?? null)
        : null;
    }
    return cur;
  };
  const ruleTemplate = (f: Folder | null, fallback: string) => {
    if (f === null) return fallback;
    const rule = folderRule(f.id);
    return rule?.mode === "custom" && rule.template.trim()
      ? rule.template
      : fallback;
  };
  /** Nearest custom override from the folder upwards, then the project rule, then the shared template. */
  const effectiveSectionTemplate = (
    f: Folder | null,
    projectId: string,
    fallback: string,
  ) => {
    let cur: Folder | undefined = f ?? undefined;
    const visited = new Set<string>();
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      const rule = folderRule(cur.id);
      if (rule?.mode === "custom" && rule.template.trim()) return rule.template;
      cur = cur.parentId
        ? (folders().find((x) => x.id === cur!.parentId) as Folder | undefined)
        : undefined;
    }
    const pr = projectRule(projectId);
    if (pr?.mode === "custom" && pr.sectionTemplate.trim())
      return pr.sectionTemplate;
    return fallback;
  };
  const effectiveProjectTemplate = (projectId: string, fallback: string) => {
    const pr = projectRule(projectId);
    return pr?.mode === "custom" && pr.projectTemplate.trim()
      ? pr.projectTemplate
      : fallback;
  };
  /**
   * Nearest individual ("custom") rules from the folder upwards, else the
   * project's, else the shared ones. Written into AGENTS.md (and existing CLAUDE.md).
   */
  const effectiveCustom = (
    f: Folder | null,
    projectId: string,
    sharedCustom: string,
  ) => {
    let cur: Folder | undefined = f ?? undefined;
    const visited = new Set<string>();
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      const rule = folderRule(cur.id);
      if (rule?.custom?.trim()) return rule.custom;
      cur = cur.parentId
        ? (folders().find((x) => x.id === cur!.parentId) as Folder | undefined)
        : undefined;
    }
    const pr = projectRule(projectId);
    if (pr?.custom?.trim()) return pr.custom;
    return sharedCustom.trim() ? sharedCustom : "";
  };
  /** One-shot text for the first message of a new chat, nearest place wins. */
  const effectiveStartup = (f: Folder | null, projectId: string) => {
    let cur: Folder | undefined = f ?? undefined;
    const visited = new Set<string>();
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      const own = folderRule(cur.id)?.startup?.trim();
      if (own) return own;
      cur = cur.parentId
        ? (folders().find((x) => x.id === cur!.parentId) as Folder | undefined)
        : undefined;
    }
    return (
      projectRule(projectId)?.startup?.trim() || shared.agents_startup.trim()
    );
  };
  const executionKey = (scope: ExecutionScope) =>
    scope.kind === "global"
      ? "g"
      : scope.kind === "machine"
        ? `m:${scope.hostId}`
        : scope.kind === "project"
          ? `p:${scope.projectId}`
          : `f:${scope.folderId}`;
  const executionAt = (key: string): Execution => {
    const row = db
      .prepare("SELECT data FROM execution_defaults WHERE key=?")
      .get(key) as { data: string } | undefined;
    if (!row) return {};
    const parsed = executionSchema.safeParse(safeJson(row.data));
    return parsed.success ? normalizeExecution(parsed.data) : {};
  };
  /** Project and section rows that pin a model or an agent of their own. */
  const executionOverrides = () =>
    (
      db.prepare("SELECT key FROM execution_defaults WHERE key LIKE 'p:%' OR key LIKE 'f:%' ORDER BY key").all() as {
        key: string;
      }[]
    )
      .map(({ key }) => ({ key, value: executionAt(key) }))
      .filter(({ value }) => hasModelPin(value) || hasAgentPin(value));
  const saveExecution = (key: string, value: Execution) => {
    const clean = normalizeExecution(value);
    if (Object.keys(clean).length === 0)
      db.prepare("DELETE FROM execution_defaults WHERE key=?").run(key);
    else
      db.prepare(
        "INSERT INTO execution_defaults (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(key, JSON.stringify(clean));
  };
  const machineExecution = makeMachineExecution<Folder>({
    executionAt,
    folders,
    roots,
    target,
    folderAnchor,
    bindFolder,
  });
  const { executionLayers } = machineExecution;
  const effectiveExecution = (
    f: Folder | null,
    projectId: string,
    hostId?: string | null,
  ) => resolveExecution(executionLayers(f, projectId, false, hostId));
  /**
   * Which CLI the agent list belongs to: the pin that applies here, else the
   * project's own remembered choice — the same provider BB would start with.
   */
  const executionProvider = async (
    scope: ExecutionScope,
    resolved: ReturnType<typeof resolveExecution>,
  ) => {
    if (resolved.model) return resolved.model.providerId;
    if (scope.kind === "global" || scope.kind === "machine") return "";
    const remembered = await bb.sdk.projects.defaultExecutionOptions({
      projectId: scope.projectId,
    });
    return remembered?.providerId ?? "";
  };
  /**
   * What BB would start with when nothing here is pinned: the project's
   * remembered execution defaults, else the catalog default of the first
   * available provider on this machine. Shown as the inherited value, and
   * used as the seed the moment a group is switched on.
   */
  const executionFallback = async (
    scope: ExecutionScope,
    hostId: string | null,
  ) => {
    const clean = (v: {
      providerId?: string;
      model?: string;
      reasoningLevel?: string;
      serviceTier?: string;
      permissionMode?: string;
    }) => {
      const parsed = executionFallbackSchema.safeParse({
        providerId: v.providerId ?? "",
        model: v.model ?? "",
        reasoningLevel: v.reasoningLevel ?? null,
        serviceTier: v.serviceTier ?? null,
        permissionMode: v.permissionMode ?? null,
      });
      return parsed.success && parsed.data.providerId && parsed.data.model
        ? parsed.data
        : null;
    };
    if (scope.kind !== "global" && scope.kind !== "machine") {
      try {
        const remembered = await bb.sdk.projects.defaultExecutionOptions({
          projectId: scope.projectId,
        });
        if (remembered) {
          const value = clean(remembered);
          if (value) return value;
        }
      } catch {}
    }
    try {
      const routing = hostId ? { hostId } : {};
      const providers = await bb.sdk.providers.list(routing);
      const provider = providers.find((p) => p.available) ?? providers[0];
      if (!provider) return null;
      const options = await bb.sdk.providers.models({
        ...routing,
        providerId: provider.id,
      });
      const model =
        options.models.find((m) => m.isDefault) ?? options.models[0];
      return model
        ? clean({
            providerId: provider.id,
            model: model.model,
            reasoningLevel: model.defaultReasoningEffort,
          })
        : null;
    } catch {
      return null;
    }
  };
  /** The provider is registered and has a live bridge on that machine. */
  const providerLive = async (hostId: string | null, providerId: string) => {
    const providers = await bb.sdk.providers.list(hostId ? { hostId } : {});
    return providers.some((p) => p.id === providerId && p.available);
  };
  const rememberedNow = async (projectId: string) => {
    try {
      return parseRemembered(
        await bb.sdk.projects.defaultExecutionOptions({ projectId }),
      );
    } catch {
      return null;
    }
  };
  /**
   * BB's remembered row against the plugin's project setting: the project's
   * own pins, else the plugin-wide default. Sections never count here — BB
   * keeps one row per project, and a chat started without a section lands in
   * the project root.
   */
  const bbDefaultsFor = async (projectId: string, hostId: string | null) => {
    const remembered = await rememberedNow(projectId);
    const wanted = wantedRemembered(
      effectiveExecution(null, projectId, hostId),
      remembered,
    );
    const live = async (id: string | undefined) => {
      if (!id) return false;
      try {
        return await providerLive(hostId, id);
      } catch {
        return false;
      }
    };
    return {
      remembered,
      rememberedAvailable: await live(remembered?.providerId),
      wanted,
      wantedAvailable: await live(wanted?.providerId),
      matches: !wanted || sameRemembered(remembered, wanted),
    };
  };
  /**
   * Compares the project setting with BB's remembered defaults. The plugin
   * never writes them: BB records them itself when a chat is created from the
   * composer, which the composer chip and the section action feed with the
   * pinned execution. A provider without a live bridge is reported, never
   * offered.
   */
  const rememberInBb = async (projectId: string): Promise<BbSync> => {
    const remembered = await rememberedNow(projectId);
    const wanted = wantedRemembered(
      effectiveExecution(null, projectId),
      remembered,
    );
    if (!wanted) return { status: "nothing", providerId: null, message: null };
    const { providerId } = wanted;
    if (sameRemembered(remembered, wanted))
      return { status: "unchanged", providerId, message: null };
    try {
      const { hostId } = await executionPlace({ kind: "project", projectId });
      if (!(await providerLive(hostId, providerId)))
        return {
          status: "unavailable",
          providerId,
          message: `Provider "${providerId}" has no live bridge on this project's machine.`,
        };
      return { status: "pending", providerId, message: null };
    } catch (e) {
      return {
        status: "failed",
        providerId,
        message: (e as Error).message || String(e),
      };
    }
  };
  const executionOrigin = (scope: ExecutionScope) => ({
    scope: scope.kind,
    folderId: scope.kind === "folder" ? scope.folderId : null,
  });
  /**
   * The section a scope points at and the machine its pickers resolve
   * against: a section keeps its own device, a project takes its default
   * copy, and the plugin-wide default has no machine of its own.
   */
  const executionPlace = async (scope: ExecutionScope) => {
    if (scope.kind === "global") return { folder: null, hostId: null };
    if (scope.kind === "machine") return { folder: null, hostId: scope.hostId };
    if (scope.kind === "folder") {
      const folder = folders().find((f) => f.id === scope.folderId);
      if (!folder) throw userError("srv_section_not_found");
      if (folder.projectId !== scope.projectId)
        throw userError("srv_section_other_project");
      return { folder, hostId: folder.hostId };
    }
    if (scope.hostId) return { folder: null, hostId: scope.hostId };
    const project = (await bb.sdk.projects.list()).find(
      (p) => p.id === scope.projectId,
    );
    const source =
      project?.sources.find((s) => s.isDefault) ?? project?.sources[0];
    return { folder: null, hostId: source?.hostId ?? null };
  };
  const executionKnownHosts = async () =>
    (await bb.sdk.hosts.list()).map((h) => ({ id: h.id, name: h.name }));
  /** Devices a place can pin: home host plus path copies, or every host globally. */
  const executionHosts = async (
    scope: ExecutionScope,
    place: { folder: Folder | null; hostId: string | null },
    known: readonly { id: string; name: string }[],
  ) => {
    const named = (ids: readonly string[]) =>
      ids.map((id) => ({
        id,
        name: known.find((h) => h.id === id)?.name ?? "",
      }));
    if (scope.kind === "global") return [...known];
    if (scope.kind === "machine") return [];
    if (scope.kind === "folder") {
      const folder = place.folder;
      if (!folder || isGroup(folder)) return [];
      return named(
        offeredMachineIds(
          folder.hostId,
          pathsOf(folder.id).map((r) => r.hostId),
        ),
      );
    }
    const project = (await bb.sdk.projects.list()).find(
      (p) => p.id === scope.projectId,
    );
    const sources = (project?.sources ?? []).filter(
      (s) => s.type === "local_path",
    );
    const home =
      sources.find((s) => s.isDefault)?.hostId ?? sources[0]?.hostId;
    return named(offeredMachineIds(home, sources.map((s) => s.hostId)));
  };
  /**
   * Agents belong to the CLI Agents plugin: it discovers them on the machine
   * and binds one to a chat. It is optional, so every call here reports what
   * is missing instead of pretending the list is simply empty.
   */
  const cliAgentsRunning = async () => {
    try {
      const list = await bb.sdk.plugins.list();
      return (
        list.plugins.find((p) => p.id === CLI_AGENTS_PLUGIN_ID)?.status ===
        "running"
      );
    } catch {
      return false;
    }
  };
  const callCliAgents = <T>(
    method: string,
    input: unknown,
    outputSchema: z.ZodType<T>,
  ) =>
    bb.sdk.plugins.callRpc({
      pluginId: CLI_AGENTS_PLUGIN_ID,
      method,
      input: input as never,
      outputSchema,
    });
  const cliAgentSelection = z.object({ token: z.string(), label: z.string() });
  const cliAgentCatalog = z.object({
    agents: z.array(
      z.object({
        id: z.string(),
        description: z.string().default(""),
        source: z.string().default(""),
        mode: z.string().default(""),
      }),
    ),
    supported: z.boolean(),
    warnings: z.array(z.string()).default([]),
  });
  const agentCatalogFor = async (
    projectId: string,
    hostId: string | null,
    providerId: string,
  ): Promise<AgentCatalog> => {
    const installed = await cliAgentsRunning();
    const supported = isAgentProvider(providerId);
    const empty = { installed, supported, agents: [], error: null };
    if (!installed || !supported || !hostId) return empty;
    try {
      const catalog = await callCliAgents(
        "catalog",
        { projectId, hostId, providerId, environmentId: null },
        cliAgentCatalog,
      );
      return {
        installed,
        supported: catalog.supported,
        agents: catalog.agents.slice(0, 500),
        error: catalog.warnings[0] ?? null,
      };
    } catch (e) {
      return { ...empty, error: (e as Error).message || String(e) };
    }
  };
  /**
   * Applies the agent pinned for this place to the chat being created, as the
   * marker CLI Agents reads from the first message. The marker binds the
   * choice to this one chat, so two chats started at the same moment never
   * take each other's agent.
   *
   * A pinned agent that cannot be applied stops the chat: starting the
   * default agent instead, silently, is the one outcome nobody asked for.
   * Switching the composer to a CLI without session agents is not a failure —
   * an agent belongs to its CLI.
   */
  const bindPinnedAgent = async (
    folder: Folder | null,
    projectId: string,
    hostId: string,
    request: {
      providerId: string;
      input: unknown[];
      pluginSubmission?: { pluginId: string };
    },
  ): Promise<string | null> => {
    const pin = effectiveExecution(folder, projectId).agent;
    if (!pin || pin.mode !== "agent" || !pin.agentId) return null;
    if (!isAgentProvider(request.providerId)) return null;
    // An agent chosen by hand in this very composer is the newer decision.
    if (AGENT_MARKER_PATTERN.test(JSON.stringify(request.input))) return null;
    // So is a Lane Pilot profile enabled in the composer; binding the pin too
    // would make Lane Pilot refuse the send as a second agent choice.
    if (request.pluginSubmission?.pluginId === "lane-pilot") return null;
    const fail = (reason: string | null) =>
      folder
        ? userError(
            reason === null ? "srv_agent_pin_section_off" : "srv_agent_pin_section_err",
            { agent: pin.agentId ?? "", section: folder.name, reason: reason ?? "" },
          )
        : userError(
            reason === null ? "srv_agent_pin_project_off" : "srv_agent_pin_project_err",
            { agent: pin.agentId ?? "", reason: reason ?? "" },
          );
    if (!(await cliAgentsRunning())) throw fail(null);
    try {
      const pending = await callCliAgents(
        "pending",
        { projectId, providerId: request.providerId },
        z.unknown(),
      );
      if (pending) return null;
      const selection = await callCliAgents(
        "select",
        {
          projectId,
          hostId,
          providerId: request.providerId,
          environmentId: null,
          agentId: pin.agentId,
        },
        cliAgentSelection,
      );
      // `select` also arms the project-wide pending choice, which belongs to
      // the composer's own picker. This chat carries its marker instead.
      await callCliAgents(
        "clearPending",
        { projectId, providerId: request.providerId },
        z.unknown(),
      );
      return agentMarker(selection.token);
    } catch (e) {
      throw fail((e as Error).message || String(e));
    }
  };
  /**
   * Workspace paths recorded before a finished relocation follow it to the
   * new tree: project moves first, then completed section moves. Only called
   * after the factory has finished, so the forward references are safe.
   */
  function canonicalPath(hostId: string, p: string): string {
    let result = moves.canonical(hostId, p);
    for (let i = 0; i < 100; i++) {
      const m = sectionMoves
        .list()
        .find(
          (m) => m.complete && m.hostId === hostId && within(result, m.source),
        );
      if (!m) return result;
      result = m.destination + result.slice(m.source.length);
    }
    throw userError("srv_relocation_links");
  }
  /**
   * What the folder uses: its own untouched file ("manual"), the shared
   * templates ("inherit") or its own ones ("custom"). Without a saved choice a
   * file that carries no plugin markers was written by hand, so it stays manual.
   */
  async function ruleMode(
    f: Folder,
    isRoot: boolean,
    known?: string | null,
  ): Promise<"manual" | "inherit" | "custom"> {
    const stored = (isRoot ? projectRule(f.projectId) : folderRule(f.id))?.mode;
    if (stored === "manual" || stored === "inherit" || stored === "custom")
      return stored;
    let content = known ?? null;
    if (known === undefined) {
      // An unreadable file is not a reason to skip: let the write report it.
      try {
        content = await readAgents(f);
      } catch {
        return "inherit";
      }
    }
    return content !== null && readManagedBlock(content) === null
      ? "manual"
      : "inherit";
  }
  /** Upsert both managed blocks into a file; returns the new content or null when unchanged. */
  const applyRuleBlocks = (
    existing: string | null,
    template: string,
    custom: string,
  ) => {
    let merged = applyAgentsBlock(existing, template) ?? existing ?? "";
    merged = applyCustomBlock(merged, custom) ?? merged;
    return merged === (existing ?? "") ? null : merged;
  };
  async function roots() {
    return rootsOf(await bb.sdk.projects.list());
  }
  function rootsOf(projects: Awaited<ReturnType<typeof bb.sdk.projects.list>>) {
    const order = new Map(
      (
        db.prepare("SELECT projectId, sort FROM project_order").all() as {
          projectId: string;
          sort: number;
        }[]
      ).map((r) => [r.projectId, r.sort]),
    );
    return projects
      .flatMap((p) => {
        const first = p.sources.find((s) => s.isDefault) ?? p.sources[0];
        return p.sources
          .filter((s) => s.type === "local_path")
          .sort((a, b) =>
            a === first ? -1 : b === first ? 1 : a.hostId < b.hostId ? -1 : 1,
          )
          .map((s) => ({
            id: p.id,
            projectId: p.id,
            hostId: s.hostId,
            parentId: null,
            name: p.name,
            path: s.path,
          }));
      })
      .sort(
        (a, b) =>
          (order.get(a.projectId) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(b.projectId) ?? Number.MAX_SAFE_INTEGER),
      );
  }
  async function target(
    input: z.infer<typeof targetSchema>,
    /** anyHost: the host picks where a new child goes, not the node's own device. */
    options: { allowGroup?: boolean; anyHost?: boolean } = {},
  ): Promise<Folder> {
    if (moves.busy(input.projectId))
      throw userError("srv_project_moving");
    if (!input.folderId && input.hostId) {
      const listedProjects = await bb.sdk.projects.list();
      if (!Array.isArray(listedProjects)) {
        throw new Error("projects.list returned an invalid response");
      }
      const project = listedProjects.find(
        (p) => p.id === input.projectId,
      );
      const source = project?.sources.find(
        (s) => s.type === "local_path" && s.hostId === input.hostId,
      );
      if (!project || !source || source.type !== "local_path")
        throw userError("srv_project_no_folder_device");
      return {
        id: project.id,
        projectId: project.id,
        hostId: source.hostId,
        parentId: null,
        name: project.name,
        path: source.path,
      };
    }
    const f = input.folderId
      ? folders().find((f) => f.id === input.folderId)
      : (await roots()).find((f) => f.projectId === input.projectId);
    if (!f || f.projectId !== input.projectId)
      throw userError("srv_section_or_project_missing");
    if (
      input.hostId &&
      f.hostId !== input.hostId &&
      !isGroup(f) &&
      !options.anyHost
    )
      throw userError("srv_nested_device", { section: f.name });
    if (isGroup(f) && !options.allowGroup)
      throw userError("srv_group_no_folder", { group: f.name });
    return f;
  }
  /**
   * Where new folders under a tree node go: the section itself or a group's
   * nearest real folder, or the project copy on another device picked for it.
   */
  async function folderBase(node: Folder, hostId?: string): Promise<Folder> {
    const anchor = isGroup(node) ? folderAnchor(node) : node;
    if (anchor) {
      if (!hostId || anchor.hostId === hostId) return anchor;
      const bound = bindFolder(anchor, hostId);
      if (bound) return bound;
    }
    return target({
      projectId: node.projectId,
      hostId: hostId ?? node.hostId,
      folderId: null,
    });
  }
  /**
   * A section folder outside its tree parent: another device or a path outside
   * the parent folder (a website on a server, for example). Such a section
   * joins neither its parent's archive nor its moves.
   */
  async function detached(f: Folder): Promise<boolean> {
    const parent = f.parentId
      ? (folders().find((x) => x.id === f.parentId) ?? null)
      : null;
    const base =
      folderAnchor(parent) ??
      (await roots()).find(
        (r) => r.projectId === f.projectId && r.hostId === f.hostId,
      );
    return !base || base.hostId !== f.hostId || !within(f.path, base.path);
  }
  /** An absolute section path on a device. Other sections may share it. */
  async function externalFolderPath(
    projectId: string,
    hostId: string,
    input: string,
  ) {
    if (/[\x00-\x1f]/.test(input) || !isAbsoluteRemote(input))
      throw userError("srv_path_not_absolute");
    const p = resolveRemote(input);
    if (
      p === rootOfRemote(p) ||
      p.split(sepFor(p)).some((s) => s === ".bb" || s === ".git")
    )
      throw userError("srv_path_disk_root");
    const projects = await bb.sdk.projects.list();
    const ownRoots = projects
      .filter((project) => project.id === projectId)
      .flatMap((project) => project.sources)
      .filter((s) => s.type === "local_path" && s.hostId === hostId)
      .map((s) => s.path);
    for (const project of projects)
      for (const s of project.sources) {
        if (s.type !== "local_path" || s.hostId !== hostId) continue;
        if (project.id === projectId) {
          if (p === s.path || within(p, s.path)) continue;
          if (within(s.path, p))
            throw userError("srv_path_overlaps_project", { project: project.name, path: p });
          continue;
        }
        // Allow paths inside our own project root when another project is strictly an outer umbrella containing our root
        if (ownRoots.some((own) => within(p, own) && within(own, s.path) && own !== s.path)) {
          continue;
        }
        if (within(p, s.path) || within(s.path, p))
          throw userError("srv_folder_taken", { project: project.name, path: p });
      }
    return p;
  }
  const invalidate = (tags: readonly string[]) => {
    bb.log.debug(`invalidate ${JSON.stringify({ tags })}`);
    bb.rpc.experimental_invalidate(tags);
  };
  let treeListCache: TreeListCache<unknown> | null = null;
  const changed = () => {
    treeListCache?.markLocalDirty();
    bb.realtime.publish("changed", {});
    invalidate(["tree"]);
  };
  const remoteChanged = () => {
    treeListCache?.markRemoteDirty();
    changed();
  };
  const prefsChanged = () => {
    bb.realtime.publish("prefs", {});
    invalidate(["prefs"]);
  };
  const flagsChanged = () => {
    bb.realtime.publish("thread-flags", {});
    invalidate([threadFlagsTag]);
  };
  /** The connected device, or a message naming it (its id when the list lacks it). */
  const connectedHost = async (hostId: string) => {
    const hosts = await bb.sdk.hosts.list();
    const host = hosts.find((h) => h.id === hostId && h.status === "connected");
    if (!host)
      throw userError("device_offline", {
        device: hosts.find((h) => h.id === hostId)?.name || hostId,
      });
    return host;
  };
  notifyGithubChange = changed;
  const agentsFile = (f: Folder) => joinRemote(f.path, "AGENTS.md");
  const isMissing = (e: unknown) =>
    /not.found|ENOENT|does not exist/i.test(String(e));
  async function readAgents(f: Folder, name = "AGENTS.md") {
    try {
      const raw: unknown = await bb.sdk.files.read({
        hostId: f.hostId,
        path: joinRemote(f.path, name),
        rootPath: f.path,
      });
      return typeof raw === "string"
        ? raw
        : ((raw as { content?: string } | undefined)?.content ?? null);
    } catch (e) {
      if (!isMissing(e)) throw e;
      return null;
    }
  }
  async function writeAgents(f: Folder, content: string) {
    const r = await bb.sdk.files.write({
      hostId: f.hostId,
      rootPath: f.path,
      path: agentsFile(f),
      content,
    });
    if (r.outcome === "conflict")
      throw userError("srv_agents_changed", { file: "AGENTS.md" });
  }
  async function seedAgents(folder: Folder, parent: Folder | null) {
    const { agents_auto_create, agents_template, agents_custom } = shared;
    // A new section at any depth gets the sections template. Groups never
    // reach this function: group_create inserts a group row and does not seed.
    if (!agents_auto_create) return;
    // An existing AGENTS.md belongs to the user: adopt the folder untouched.
    if ((await readAgents(folder)) !== null) return;
    const merged = applyRuleBlocks(
      null,
      effectiveSectionTemplate(parent, folder.projectId, agents_template),
      effectiveCustom(parent, folder.projectId, agents_custom),
    );
    if (merged !== null) await writeAgents(folder, merged);
  }
  /** Custom rules are written to the bottom of AGENTS.md and CLAUDE.md when it exists. */
  async function syncClaudeCustom(f: Folder, custom: string) {
    // Claude Code reads AGENTS.md itself when there is no CLAUDE.md (2.1.277+); a CLAUDE.md bridge with
    // `@AGENTS.md` breaks the root rules for every section, because Claude Code does not expand an import
    // above the session's folder without an approval a BB session never gets (Клиенты, 2026-10-09).
    // So only a CLAUDE.md the user keeps gets the custom block; none is created.
    const existing = await readAgents(f, "CLAUDE.md");
    if (existing === null) return;
    const merged = applyCustomBlock(existing, custom);
    if (merged !== null)
      await bb.sdk.files.write({
        hostId: f.hostId,
        rootPath: f.path,
        path: joinRemote(f.path, "CLAUDE.md"),
        content: merged,
      });
  }
  async function seedProjectAgents(f: Folder) {
    const { agents_auto_create, agents_project_template, agents_custom } =
      shared;
    if (!agents_auto_create) return;
    // An existing AGENTS.md belongs to the user: adopt the project untouched.
    if ((await readAgents(f)) !== null) {
      return;
    }
    const merged = applyRuleBlocks(
      null,
      effectiveProjectTemplate(f.projectId, agents_project_template),
      effectiveCustom(null, f.projectId, agents_custom),
    );
    if (merged !== null) await writeAgents(f, merged);
  }
  async function writeGitignoreIfNeeded(
    targetDir: { hostId: string; path: string },
    mergeExisting: boolean,
    template: string,
  ): Promise<"updated" | "unchanged" | "skipped"> {
    const stub = {
      id: "",
      projectId: "",
      hostId: targetDir.hostId,
      parentId: null,
      name: "",
      path: targetDir.path,
      sort: 0,
    };
    const existing = await readAgents(stub, ".gitignore");
    if (existing !== null && !mergeExisting) return "skipped";
    const merged = applyGitignoreBlock(existing, template);
    if (merged === null) return "unchanged";
    await bb.sdk.files.write({
      hostId: targetDir.hostId,
      rootPath: targetDir.path,
      path: joinRemote(targetDir.path, ".gitignore"),
      content: merged,
    });
    return "updated";
  }
  async function seedGitignore(
    targetDir: { hostId: string; path: string },
    kind: "project" | "section",
  ) {
    const enabled =
      kind === "project"
        ? currentGitignoreConfig.createOnProject
        : currentGitignoreConfig.createOnSection;
    if (!enabled) return;
    await writeGitignoreIfNeeded(
      targetDir,
      currentGitignoreConfig.mergeExisting,
      currentGitignoreConfig.template,
    );
  }
  async function create(input: z.infer<typeof createSchema>) {
    const node = await target(input, { allowGroup: true, anyHost: true });
    const parent = await folderBase(node, input.hostId);
    // An absolute path inside the parent is an ordinary subfolder; outside it
    // the section points at a folder elsewhere on the device.
    const absolute = isAbsoluteRemote(input.relativePath)
      ? resolveRemote(input.relativePath)
      : null;
    const external =
      absolute !== null && !within(absolute, parent.path)
        ? await externalFolderPath(parent.projectId, parent.hostId, absolute)
        : null;
    const relativePath =
      absolute !== null && external === null
        ? relativeRemote(parent.path, absolute)
        : input.relativePath;
    const sameAsParent =
      absolute !== null &&
      external === null &&
      resolveRemote(absolute) === resolveRemote(parent.path);
    if (archives.moving(parent.hostId, parent.path))
      throw userError("srv_section_moving", { section: parent.name });
    if (
      !input.allowFresh &&
      archives.matches(parent.projectId, parent.hostId, input.name).length
    )
      throw userError("srv_archived_name_exists", { name: input.name });
    const folder: Folder = {
      id: randomUUID(),
      projectId: parent.projectId,
      hostId: parent.hostId,
      parentId: input.folderId,
      name: input.name,
      path:
        external ??
        (sameAsParent
          ? parent.path
          : resolveFolderPath(parent.path, relativePath)),
      kind: "folder",
      sort:
        (
          db
            .prepare(
              "SELECT COALESCE(MAX(sort), -1) AS m FROM folders WHERE projectId=@projectId AND parentId IS @parentId",
            )
            .get({
              projectId: parent.projectId,
              parentId: input.folderId,
            }) as { m: number }
        ).m + 1,
    };
    await bb.sdk.files.mkdir({
      hostId: folder.hostId,
      path: folder.path,
      ...(external ? {} : { rootPath: parent.path }),
      recursive: true,
    });
    await bb.sdk.files.mkdir({
      hostId: folder.hostId,
      path: joinRemote(folder.path, ".bb/chats"),
      rootPath: folder.path,
      recursive: true,
    });
    db.prepare(
      "INSERT INTO folders (id,projectId,hostId,parentId,name,path,sort,kind) VALUES (@id,@projectId,@hostId,@parentId,@name,@path,@sort,@kind)",
    ).run(folder);
    writePath(folder.id, folder.hostId, folder.path);
    await bbSectionSync.mirrorFolderCreated(folder.id);
    await seedAgents(folder, input.folderId ? node : null).catch((e) =>
      bb.log.warn(`AGENTS.md template for ${folder.path}: ${String(e)}`),
    );
    await seedGitignore(folder, "section").catch((e) =>
      bb.log.warn(`.gitignore template for ${folder.path}: ${String(e)}`),
    );
    forgetGithub(folder.hostId, folder.path);
    changed();
    return folder;
  }
  function threadEnvironmentIds(
    t: Pick<Awaited<ReturnType<typeof bb.sdk.threads.get>>, "environmentId"> & {
      workEnvironmentIds?: readonly string[] | null;
      experimental_workEnvironmentIds?: readonly string[] | null;
    },
  ): string[] {
    const raw = [
      t.environmentId,
      ...(Array.isArray(t.workEnvironmentIds) ? t.workEnvironmentIds : []),
      ...(Array.isArray(t.experimental_workEnvironmentIds)
        ? t.experimental_workEnvironmentIds
        : []),
    ];
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const id of raw) {
      if (typeof id === "string" && id.length > 0 && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  }
  function rememberThreadSnapshot(t: FinalizeThreadSnapshot): void {
    const extra = threadEnvironmentIds(t).filter((id) => id !== t.environmentId);
    db.prepare(
      `INSERT INTO thread_export_snapshots (threadId, projectId, environmentId, workEnvironmentIds, deletedAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(threadId) DO UPDATE SET
         projectId = CASE WHEN excluded.projectId != '' THEN excluded.projectId ELSE thread_export_snapshots.projectId END,
         environmentId = COALESCE(excluded.environmentId, thread_export_snapshots.environmentId),
         workEnvironmentIds = CASE WHEN excluded.workEnvironmentIds != '[]' THEN excluded.workEnvironmentIds ELSE thread_export_snapshots.workEnvironmentIds END,
         deletedAt = excluded.deletedAt,
         updatedAt = COALESCE(excluded.updatedAt, thread_export_snapshots.updatedAt)`,
    ).run(
      t.id,
      t.projectId || "",
      t.environmentId ?? null,
      JSON.stringify(extra),
      t.deletedAt ?? null,
      t.updatedAt ?? null,
    );
  }
  function readThreadSnapshot(
    threadId: string,
    fallbackProjectId = "",
  ): FinalizeThreadSnapshot | null {
    const row = db
      .prepare(
        "SELECT threadId, projectId, environmentId, workEnvironmentIds, deletedAt, updatedAt FROM thread_export_snapshots WHERE threadId=?",
      )
      .get(threadId) as
      | {
          threadId: string;
          projectId: string;
          environmentId: string | null;
          workEnvironmentIds: string | null;
          deletedAt: number | null;
          updatedAt: number | null;
        }
      | undefined;
    if (!row) return null;
    let workEnvironmentIds: string[] = [];
    if (row.workEnvironmentIds) {
      try {
        const parsed = JSON.parse(row.workEnvironmentIds);
        if (Array.isArray(parsed)) {
          workEnvironmentIds = parsed.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          );
        }
      } catch {}
    }
    return {
      id: row.threadId,
      projectId: row.projectId || fallbackProjectId,
      environmentId: row.environmentId ?? null,
      workEnvironmentIds,
      deletedAt: row.deletedAt ?? null,
      updatedAt: row.updatedAt ?? null,
    };
  }
  async function exportFolder(
    t: FinalizeThreadSnapshot,
    confirmAbsence = false,
  ) {
    const placedId = (
      db
        .prepare("SELECT folderId FROM thread_places WHERE threadId=?")
        .get(t.id) as { folderId: string | null } | undefined
    )?.folderId;
    const placedNode = placedId
      ? folders().find((x) => x.id === placedId)
      : undefined;
    // A group has no folder: a chat filed there still works where it runs.
    const placed = isGroup(placedNode) ? undefined : placedNode;
    if (placed) return placed;

    const envIds = threadEnvironmentIds(t);
    if (envIds.length === 0) {
      if (t.environmentId === null) return null;
      throw userError("srv_export_waiting");
    }

    const allRoots = await roots();
    const resolveRootForPath = (
      ownRoots: Folder[],
      hostId: string,
      candidatePath: string | null | undefined,
    ) => {
      if (!candidatePath) return undefined;
      const normalized = canonicalPath(hostId, candidatePath);
      return ownRoots.find((r) => r.path === normalized);
    };

    let sawWaiting = false;
    for (const environmentId of envIds) {
      let env: Awaited<ReturnType<typeof bb.sdk.environments.get>>;
      try {
        env = await bb.sdk.environments.get({ environmentId });
      } catch (error) {
        // A secondary linked work environment may have been removed while
        // another attached environment still holds the thread's folder.
        if (
          envIds.length > 1 &&
          environmentId !== t.environmentId &&
          /not.found|http 404/i.test(String(error))
        ) {
          continue;
        }
        throw error;
      }

      const projectId = t.projectId || env.projectId || "";
      const ownRoots = allRoots.filter(
        (r) => (!projectId || r.projectId === projectId) && r.hostId === env.hostId,
      );
      const rootPaths = ownRoots.map((r) => r.path);
      const section = sectionForEnvironment(
        env.hostId,
        env.path ?? "",
        projectId,
        rootPaths,
        env.additionalPaths,
      );
      if (section) return bindFolder(section, env.hostId);

      const directRoot =
        resolveRootForPath(ownRoots, env.hostId, env.path) ??
        replacedAdditionalPaths(env.additionalPaths)
          .map((replaced) => resolveRootForPath(ownRoots, env.hostId, replaced))
          .find((found): found is Folder => Boolean(found)) ??
        resolveRootForPath(
          ownRoots,
          env.hostId,
          env.path ? worktreeMains.get(worktreeCacheKey(env.hostId, env.path))?.main : null,
        );
      if (directRoot) return directRoot;

      if (!env.path || !env.hostId) {
        sawWaiting = true;
        continue;
      }
      // A cold sidebar cache is not proof that a linked checkout has no section or project root.
      if (confirmAbsence && env.isWorktree) {
        const result = await bb.hosts
          .experimental_client({ contract: moveHostContract })
          .call("worktree_origins", { paths: [env.path] }, { hostId: env.hostId });
        const origin = result.origins.find((o) => o.path === env.path);
        if (!origin?.main) {
          sawWaiting = true;
          continue;
        }
        worktreeMains.set(worktreeCacheKey(env.hostId, env.path), {
          main: origin.main,
          at: Date.now(),
        });
        const resolved = sectionForEnvironment(
          env.hostId,
          env.path,
          projectId,
          rootPaths,
          env.additionalPaths,
        );
        if (resolved) return bindFolder(resolved, env.hostId);
        const originRoot = resolveRootForPath(ownRoots, env.hostId, origin.main);
        if (originRoot) return originRoot;
      }
    }

    if (sawWaiting) throw userError("srv_export_waiting");
    return null;
  }
  async function locate(threadId: string) {
    const t = await bb.sdk.threads.get({ threadId });
    rememberThreadSnapshot(t);
    const f = await exportFolder(t);
    if (!f) {
      const noWorkspace =
        t.environmentId === null && threadEnvironmentIds(t).length === 0;
      throw userError(noWorkspace ? "srv_chat_no_workspace" : "srv_chat_not_in_tree");
    }
    return { t, f };
  }
  /**
   * The section a chat belongs to through its working folder, null for the
   * project root and for a folder the tree does not know.
   */
  async function naturalPlace(threadId: string): Promise<string | null> {
    const t = await bb.sdk.threads.get({ threadId });
    const envIds = threadEnvironmentIds(t);
    if (envIds.length === 0) return null;
    const allRoots = await roots();
    for (const environmentId of envIds) {
      let env: Awaited<ReturnType<typeof bb.sdk.environments.get>>;
      try {
        env = await bb.sdk.environments.get({ environmentId });
      } catch {
        continue;
      }
      const projectId = t.projectId || env.projectId || "";
      const ownRoots = allRoots.filter(
        (r) => (!projectId || r.projectId === projectId) && r.hostId === env.hostId,
      );
      const found = sectionForEnvironment(
        env.hostId,
        env.path ?? "",
        projectId,
        ownRoots.map((r) => r.path),
        env.additionalPaths,
      );
      if (found) return found.id;
    }
    return null;
  }
  function readStoredItemStyles(): ItemStyles {
    const raw: ItemStyles = {};
    for (const r of db.prepare("SELECT key, data FROM item_styles").all() as {
      key: string;
      data: string;
    }[]) {
      try {
        raw[r.key] = JSON.parse(r.data);
      } catch {}
    }
    return parseItemStyles(raw);
  }
  function readThreadPlaces(): Record<string, string> {
    const places: Record<string, string> = {};
    for (const row of db
      .prepare("SELECT threadId, folderId FROM thread_places")
      .all() as { threadId: string; folderId: string | null }[]) {
      places[row.threadId] = row.folderId ?? "";
    }
    return places;
  }
  async function resolveEnvironmentBindings(): Promise<Record<string, string>> {
    const [all, projectRoots] = await Promise.all([
      listAll((p) => bb.sdk.environments.list(p)),
      roots(),
    ]);
    const bindings: Record<string, string> = {};
    for (const e of all) {
      const ownRoots = projectRoots.filter(
        (r) => r.projectId === e.projectId && r.hostId === e.hostId,
      );
      const bound = sectionForEnvironment(
        e.hostId,
        e.path ?? "",
        e.projectId,
        ownRoots.map((r) => r.path),
        e.additionalPaths,
      );
      if (bound) bindings[e.id] = bound.id;
    }
    return bindings;
  }
  const notificationStyles = () => inheritedStyles(projectGroupsRepo.listGroups(),readStoredItemStyles());
  const folderNotifications = createFolderNotificationsSync({
    db,
    sdk: bb.sdk,
    log: bb.log,
    folders,
    readItemStyles: notificationStyles,
    groupIncludes: (groupId, childId) => ancestors(projectGroupsRepo.listGroups(),childId).some(g=>g.id===groupId),
    projectGroupMembers: () => projectGroupsRepo.listMembers(),
    resolvePlaces: readThreadPlaces,
    resolveBindings: resolveEnvironmentBindings,
    resolveNaturalFolder: naturalPlace,
    threadEnvironmentIds,
  });
  const cleanMoves = createCleanMoveService(bb, { changed });
  const syncing = new Map<
    string,
    Promise<{
      path: string;
      hostId?: string;
      sectionRoot?: string;
      deletedAt?: number | null;
      updatedAt?: number | null;
    }>
  >();
  const exportedHeads = new Map<string, { digest: string; snapshot: string }>();
  async function exportChat(threadId: string, automatic = false) {
    const { t, f } = await locate(threadId);
    const dir = joinRemote(f.path, ".bb/chats", threadId);
    const write = async (name: string, content: string) => {
      await bb.sdk.files.write({
        hostId: f.hostId,
        rootPath: f.path,
        path: joinRemote(dir, name),
        content,
        createParents: true,
      });
    };
    const snapshot = randomUUID();
    let previous: string | null = null;
    try {
      const old = await bb.sdk.files.read({
        hostId: f.hostId,
        rootPath: f.path,
        path: joinRemote(dir, "history/index.json"),
      });
      const index = JSON.parse(old.content);
      if (
        typeof index.snapshot === "string" &&
        /^[a-f0-9-]{36}$/.test(index.snapshot)
      )
        previous = index.snapshot;
    } catch {}
    const first = await bb.sdk.threads.timeline({
      threadId,
      segmentLimit: "20",
      includeNestedRows: "true",
    });
    const cacheKey = JSON.stringify([f.hostId, f.path, threadId]);
    const digest = createHash("sha256")
      .update(JSON.stringify([t.title, t.projectId, f.id, first]))
      .digest("hex");
    const cached = exportedHeads.get(cacheKey);
    if (
      automatic &&
      typeof first.maxSeq === "number" &&
      cached?.digest === digest &&
      cached.snapshot === previous
    )
      return {
        path: dir,
        hostId: f.hostId,
        sectionRoot: f.path,
        deletedAt: t.deletedAt ?? null,
        updatedAt: t.updatedAt ?? null,
      };
    await write(
      "thread.json",
      JSON.stringify(
        {
          id: t.id,
          title: t.title,
          projectId: t.projectId,
          folderId: f.id,
          workspace: f.path,
          exportedAt: new Date().toISOString(),
          canonicalStorage: "BB database",
        },
        null,
        2,
      ),
    );
    let cursor: { anchorSeq: number; anchorId: string } | null = null;
    let page = 0;
    do {
      const timeline: typeof first = cursor
        ? await bb.sdk.threads.timeline({
            threadId,
            segmentLimit: "20",
            includeNestedRows: "true",
            beforeAnchorSeq: String(cursor.anchorSeq),
            beforeAnchorId: cursor.anchorId,
          })
        : first;
      await write(
        `history/${snapshot}/page-${String(page++).padStart(5, "0")}.json`,
        JSON.stringify(timeline, null, 2),
      );
      cursor = timeline.timelinePage.olderCursor ?? null;
      if (page > 10000) throw userError("srv_history_too_large");
      if (cursor) await new Promise((resolve) => setTimeout(resolve, 25));
    } while (cursor);
    await write(
      "history/index.json",
      JSON.stringify(
        {
          snapshot,
          pages: page,
          order: "newest-first",
          exportedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
    if (previous)
      await bb.sdk.files
        .remove({
          hostId: f.hostId,
          rootPath: f.path,
          path: joinRemote(dir, "history", previous),
          recursive: true,
        })
        .catch((e) => bb.log.debug(String(e)));
    await write(
      "README.md",
      "# Chat history export\n\nthread.json contains chat metadata. history/index.json indexes the full history (newest pages first). When archived or deleted, <threadId>.bb-thread holds BB's native export archive (restore with `bb thread import`).\nBB remains the canonical chat store; this is an automatically updated copy.\n",
    );
    const hadExportError = Boolean(
      db
        .prepare("SELECT 1 FROM exports WHERE threadId=? AND error IS NOT NULL")
        .get(threadId),
    );
    db.prepare("INSERT OR REPLACE INTO exports VALUES (?,?,NULL,?)").run(
      threadId,
      dir,
      Date.now(),
    );
    if (hadExportError) treeListCache?.markLocalDirty();
    exportedHeads.delete(cacheKey);
    exportedHeads.set(cacheKey, { digest, snapshot });
    if (exportedHeads.size > 256)
      exportedHeads.delete(exportedHeads.keys().next().value!);
    return {
      path: dir,
      hostId: f.hostId,
      sectionRoot: f.path,
      deletedAt: t.deletedAt ?? null,
      updatedAt: t.updatedAt ?? null,
    };
  }
  /** Export outcomes that mean "nothing to export here", not a broken export. */
  const IGNORED_EXPORT_ERROR =
    /not.found|http 404|environment|not registered in the tree|srv_chat_no_workspace|srv_chat_not_in_tree/i;
  const isNonExportableError = (error: unknown): boolean => {
    const id = parseUserError(String(error))?.id;
    return id === "srv_chat_no_workspace" || id === "srv_chat_not_in_tree";
  };
  function sync(
    threadId: string,
    automatic = false,
  ): Promise<{
    path: string;
    hostId?: string;
    sectionRoot?: string;
    deletedAt?: number | null;
    updatedAt?: number | null;
  }> {
    if (threadMoves.blocked(threadId) || archives.blocked(threadId))
      return Promise.resolve({ path: "" });
    const active = syncing.get(threadId);
    if (active) return automatic ? active : active.then(() => sync(threadId));
    const task = bb.sdk.threads
      .get({ threadId })
      .then((t) =>
        moves.busy(t.projectId)
          ? { path: "" }
          : exportChat(threadId, automatic),
      )
      .catch((e) => {
        const message = String(e);
        // Deleted chats, unstarted chats without a workspace, and chats outside
        // the section tree cannot export — drop stale errors instead of surfacing them.
        if (IGNORED_EXPORT_ERROR.test(message)) {
          const hadExportError = Boolean(
            db
              .prepare(
                "SELECT 1 FROM exports WHERE threadId=? AND error IS NOT NULL",
              )
              .get(threadId),
          );
          db.prepare("DELETE FROM exports WHERE threadId=?").run(threadId);
          if (hadExportError) treeListCache?.markLocalDirty();
        } else {
          db.prepare("INSERT OR REPLACE INTO exports VALUES (?,NULL,?,?)").run(
            threadId,
            message,
            Date.now(),
          );
          treeListCache?.markLocalDirty();
        }
        throw e;
      })
      .finally(() => syncing.delete(threadId));
    syncing.set(threadId, task);
    return task;
  }
  const moves = makeProjectMoves(bb, remoteChanged, () =>
    Promise.allSettled([...syncing.values()]),
  );
  const archives = makeArchives(bb, {
    canonical: canonicalPath,
    projectMoving: moves.busy,
    folders,
    root: (projectId, hostId) => target({ projectId, hostId, folderId: null }),
    sync: async (id) => {
      const result = await sync(id);
      if (!result.path || !result.hostId || !result.sectionRoot) {
        throw userError("srv_export_waiting");
      }
      const nativeResult = await historyExport.exportNative({
        threadId: id,
        hostId: result.hostId,
        directory: result.path,
        rootDirectory: result.sectionRoot,
      });
      if (!nativeResult.exported) {
        throw userError("srv_export_waiting");
      }
      historyExport.onExportDone(id, {
        deletedAt: result.deletedAt ?? null,
        updatedAt: result.updatedAt ?? null,
      });
      return result;
    },
    pending: () => Promise.allSettled([...syncing.values()]),
    changed,
  });
  const dropProjectRows = (projectId: string) => {
    db.prepare("DELETE FROM sidebar_places WHERE kind='project' AND id=?").run(projectId);
    db.prepare("DELETE FROM folders WHERE projectId=?").run(projectId);
    bbSectionSync.deleteProjectLinks(projectId);
    db.prepare("DELETE FROM project_order WHERE projectId=?").run(projectId);
    projectGroupsRepo.removeProjectMembership(projectId);
    db.prepare("DELETE FROM thread_places WHERE projectId=?").run(projectId);
    db.prepare("DELETE FROM project_rules WHERE projectId=?").run(projectId);
    db.prepare("DELETE FROM item_styles WHERE key=?").run(`p:${projectId}`);
    db.prepare("DELETE FROM execution_defaults WHERE key=?").run(
      `p:${projectId}`,
    );
    db.prepare(
      "DELETE FROM folder_paths WHERE folderId NOT IN (SELECT id FROM folders)",
    ).run();
    db.prepare(
      "DELETE FROM folder_rules WHERE folderId NOT IN (SELECT id FROM folders)",
    ).run();
    db.prepare(
      "DELETE FROM execution_defaults WHERE key LIKE 'f:%' AND substr(key,3) NOT IN (SELECT id FROM folders)",
    ).run();
    for (const a of archives.list()) {
      if (a.folder.projectId === projectId)
        db.prepare("DELETE FROM folder_archives WHERE id=?").run(a.id);
    }
    for (const row of db.prepare("SELECT id,data FROM project_moves").all() as {
      id: string;
      data: string;
    }[]) {
      const data = JSON.parse(row.data) as { projectId?: string };
      if (data.projectId === projectId)
        db.prepare("DELETE FROM project_moves WHERE id=?").run(row.id);
    }
    for (const row of db
      .prepare("SELECT folderId,data FROM section_moves")
      .all() as { folderId: string; data: string }[]) {
      const data = JSON.parse(row.data) as { projectId?: string };
      if (data.projectId === projectId)
        db.prepare("DELETE FROM section_moves WHERE folderId=?").run(
          row.folderId,
        );
    }
  };
  const projectDeleteDeps = {
    folders,
    busy: moves.busy,
    pendingArchives: (projectId: string) =>
      archives
        .list()
        .some(
          (a) => a.folder.projectId === projectId && a.state !== "archived",
        ),
    dropProjectRows,
    changed: remoteChanged,
  };
  const threadMoves = makeThreadMoves(bb, {
    target,
    canonical: canonicalPath,
    allowed: (threadId, folder) => {
      if (
        moves.busy(folder.projectId) ||
        archives.blocked(threadId) ||
        archives.moving(folder.hostId, folder.path)
      )
        throw userError("srv_chat_place_blocked", { section: folder.name });
    },
    pendingExports: () => Promise.allSettled([...syncing.values()]),
    changed: remoteChanged,
    settled: (threadId) =>
      void db
        .prepare("DELETE FROM thread_places WHERE threadId=?")
        .run(threadId),
    file: (threadId, folderId) => {
      const thread = db
        .prepare("SELECT projectId FROM thread_places WHERE threadId=?")
        .get(threadId) as { projectId: string } | undefined;
      const projectId =
        thread?.projectId ??
        folders().find((f) => f.id === folderId)?.projectId ??
        null;
      if (!projectId) return;
      db.prepare("INSERT OR REPLACE INTO thread_places VALUES (?,?,?)").run(
        threadId,
        projectId,
        folderId,
      );
    },
  });
  const sectionMoves = makeSectionMoves(bb, {
    folders,
    changed,
    pendingExports: () => Promise.allSettled([...syncing.values()]),
    pendingArchives: (projectId) =>
      archives
        .list()
        .some(
          (a) => a.folder.projectId === projectId && a.state !== "archived",
        ),
    busyProjectMoves: moves.busy,
    canonical: canonicalPath,
    detached,
  });
  bb.experimental_hooks.on("message.dispatch", (ctx) =>
    handleMessageDispatch(ctx, {
      threadMoves,
      moves,
      sectionMoves,
      archives,
      log: bb.log,
    }),
  );
  const sessionPolicies = makeSessionPolicies({
    bb,
    db,
    folders,
    canonicalPath,
    place: executionPlace,
  });
  const threadContextUsage = createThreadContextUsageModule(bb);
  const threadFlags = createThreadFlagsModule(db, flagsChanged);
  const isVitest = Boolean(process.env.VITEST);
  const listCache = createTreeListCache({
    remoteTtlMs: isVitest ? 0 : 15_000,
    sectionSyncIntervalMs: isVitest ? 0 : 30_000,
    cleanupIntervalMs: isVitest ? 0 : 60_000,
    fetchRemote: async () => {
      const prunePlaces = sidebarPlaces.preparePrune();
      const [environments, projects, machines] = await Promise.all([
        listAll((p) => bb.sdk.environments.list(p)),
        bb.sdk.projects.list(),
        bb.sdk.hosts.list(),
      ]);
      if (prunePlaces(projects)) changed();
      return {
        environments: environments as readonly CachedEnvironment[],
        projectRoots: rootsOf(projects),
        machines: machines.map((h) => ({
          id: h.id,
          name: h.name,
          status: h.status,
        })),
      };
    },
    fetchSingleEnvironment: async (environmentId) => {
      const env = await bb.sdk.environments
        .get({ environmentId })
        .catch(() => null);
      if (!env) return null;
      return env as CachedEnvironment;
    },
    runSectionSync: ({ projectRoots, bindings }) =>
      bbSectionSync.sync({ projectRoots, bindings }),
    computeBindings: (all, projectRoots) => {
      // Load folders and folder_paths ONCE per pass instead of issuing O(N)
      // SQLite table scans per environment (5,000+ environments on large hubs).
      const allFolders = folders();
      const allPathRows = pathRows();
      const folderById = new Map<string, Folder>(
        allFolders.map((f) => [f.id, f]),
      );
      const pathsByFolder = new Map<
        string,
        { hostId: string; path: string }[]
      >();
      for (const r of allPathRows) {
        let arr = pathsByFolder.get(r.folderId);
        if (!arr) {
          arr = [];
          pathsByFolder.set(r.folderId, arr);
        }
        arr.push({ hostId: r.hostId, path: r.path });
      }
      const byHostPath = new Map<string, Folder[]>();
      const addHostPath = (key: string, f: Folder) => {
        let arr = byHostPath.get(key);
        if (!arr) {
          arr = [];
          byHostPath.set(key, arr);
        }
        arr.push(f);
      };
      for (const f of allFolders) {
        if (isGroup(f)) continue;
        const primaryKey = `${f.hostId}\0${f.path}`;
        const seenKeys = new Set<string>([primaryKey]);
        addHostPath(primaryKey, f);
        const extra = pathsByFolder.get(f.id);
        if (extra) {
          for (const r of extra) {
            const k = `${r.hostId}\0${r.path}`;
            if (!seenKeys.has(k)) {
              seenKeys.add(k);
              addHostPath(k, f);
            }
          }
        }
      }
      const isAncestor = (ancestorId: string, node: Folder) => {
        const visited = new Set<string>();
        let cur: Folder | undefined = node;
        while (cur?.parentId && !visited.has(cur.id)) {
          visited.add(cur.id);
          cur = folderById.get(cur.parentId);
          if (cur?.id === ancestorId) return true;
        }
        return false;
      };
      const matchSection = (matches: Folder[]): Folder | null => {
        if (matches.length <= 1) return matches[0] ?? null;
        return (
          matches.find((candidate) =>
            matches.every(
              (other) =>
                other.id === candidate.id || isAncestor(candidate.id, other),
            ),
          ) ?? null
        );
      };
      const lookupFoldersAt = (
        hostId: string,
        workspace: string,
        projectId: string,
      ): Folder[] => {
        const p = canonicalPath(hostId, workspace);
        const list = byHostPath.get(`${hostId}\0${p}`);
        if (!list) return [];
        return list.filter((f) => f.projectId === projectId);
      };
      const rootsByProjectHost = new Map<string, Set<string>>();
      for (const r of projectRoots) {
        const key = `${r.projectId}\0${r.hostId}`;
        let set = rootsByProjectHost.get(key);
        if (!set) {
          set = new Set<string>();
          rootsByProjectHost.set(key, set);
        }
        set.add(r.path);
      }

      const bindings: Record<string, string> = {};
      const worktreesToRead: { hostId: string; path: string }[] = [];
      for (const e of all) {
        const envPath = e.path ?? "";
        const workspace = canonicalPath(e.hostId, envPath);
        const rootSet = rootsByProjectHost.get(`${e.projectId}\0${e.hostId}`);
        const atRoot = rootSet ? rootSet.has(workspace) : false;
        let bound: Folder | null = atRoot
          ? null
          : matchSection(lookupFoldersAt(e.hostId, envPath, e.projectId));
        if (!bound && e.additionalPaths?.length) {
          for (const replaced of replacedAdditionalPaths(e.additionalPaths)) {
            if (rootSet?.has(canonicalPath(e.hostId, replaced))) continue;
            const fromAdditional = matchSection(
              lookupFoldersAt(e.hostId, replaced, e.projectId),
            );
            if (fromAdditional) {
              bound = fromAdditional;
              break;
            }
          }
        }
        if (!bound && !atRoot) {
          const main = worktreeMains.get(worktreeCacheKey(e.hostId, envPath))?.main;
          if (main && !rootSet?.has(canonicalPath(e.hostId, main))) {
            bound = matchSection(lookupFoldersAt(e.hostId, main, e.projectId));
          }
        }
        if (bound) bindings[e.id] = bound.id;
        else if (
          !atRoot &&
          e.isWorktree &&
          e.path &&
          e.lifecycle?.phase !== "destroyed"
        )
          worktreesToRead.push({ hostId: e.hostId, path: e.path });
      }
      return { bindings, worktreesToRead };
    },
    runCleanup: () => {
      // Export failures re-record themselves while they keep failing; drop stale
      // rows and any non-actionable outcomes stored by earlier builds.
      db.prepare(
        "DELETE FROM exports WHERE error IS NOT NULL AND updatedAt < ?",
      ).run(Date.now() - 3600_000);
      for (const row of db
        .prepare("SELECT threadId, error FROM exports WHERE error IS NOT NULL")
        .all() as { threadId: string; error: string }[])
        if (IGNORED_EXPORT_ERROR.test(row.error))
          db.prepare("DELETE FROM exports WHERE threadId=?").run(row.threadId);
      // A section can disappear under a chat filed into it; fall back to where
      // the chat works rather than hiding it from the tree.
      db.prepare(
        "DELETE FROM thread_places WHERE folderId IS NOT NULL AND folderId NOT IN (SELECT id FROM folders)",
      ).run();
    },
    buildPayload: ({ projectRoots, machines, bindings, worktreesToRead }) => {
      const fs = folders();
      const pathsByFolder = new Map<
        string,
        { hostId: string; path: string }[]
      >();
      for (const r of pathRows()) {
        let arr = pathsByFolder.get(r.folderId);
        if (!arr) {
          arr = [];
          pathsByFolder.set(r.folderId, arr);
        }
        arr.push({ hostId: r.hostId, path: r.path });
      }
      const attachPaths = (f: Folder): Folder => {
        if (isGroup(f)) return { ...f, paths: [] };
        const extra = pathsByFolder.get(f.id);
        return {
          ...f,
          paths: extra?.length ? extra : [{ hostId: f.hostId, path: f.path }],
        };
      };
      const places: Record<string, string> = {};
      for (const row of db
        .prepare("SELECT threadId, folderId FROM thread_places")
        .all() as { threadId: string; folderId: string | null }[])
        places[row.threadId] = row.folderId ?? "";
      const listedFolders = fs.map((f) => repoHosting.decorate(attachPaths(f)));
      const listedRoots = projectRoots.map(repoHosting.decorate);
      const connected = new Set(
        machines.filter((h) => h.status === "connected").map((h) => h.id),
      );
      repoHosting.schedule(connected, [...listedFolders, ...listedRoots]);
      scheduleWorktreeRefresh(connected, worktreesToRead);
      return {
        folders: listedFolders,
        roots: listedRoots,
        bindings,
        places,
        sidebarPlaces: sidebarPlaces.list(),
        sectionIds: bbSectionSync.listSectionIds(),
        machines: machines.map((h) => ({
          id: h.id,
          name: h.name,
          connected: h.status === "connected",
        })),
        projectGroups: projectGroupsRepo.listGroups(),
        projectGroupMembers: projectGroupsRepo.listMembers(),
        errors: (
          db
            .prepare(
              "SELECT threadId,error FROM exports WHERE error IS NOT NULL LIMIT 10",
            )
            .all() as { threadId: string; error: string }[]
        ).map((e) => `${e.threadId}: ${e.error}`),
      };
    },
    onBackgroundChange: () => {
      bb.realtime.publish("changed", {});
      invalidate(["tree"]);
    },
  });
  treeListCache = listCache;
  if (!isVitest) {
    const warmupTimer = setTimeout(() => {
      void listCache.warm();
    }, 150);
    warmupTimer.unref?.();
    bb.onDispose(() => {
      clearTimeout(warmupTimer);
      listCache.dispose();
    });
  } else {
    bb.onDispose(() => listCache.dispose());
  }
  const sharedFiles = createSharedFilesModule(
    bb.sdk,
    (channel, payload) => bb.realtime.publish(channel, payload),
    (message) => bb.log.debug(message),
  );
  bb.onDispose(sharedFiles.dispose);
  const validateProjectOrder = async (ids: string[], complete = false) => {
    const known = new Set((await roots()).map((r) => r.projectId));
    if ((complete && ids.length !== known.size) ||
        new Set(ids).size !== ids.length || ids.some((id) => !known.has(id)))
      throw userError("srv_reorder_projects");
    if (ids.some((id) => moves.busy(id)))
      throw userError("srv_project_moving");
  };
  const writeProjectOrder = (ids: string[]) => {
    db.prepare("DELETE FROM project_order").run();
    const insert = db.prepare("INSERT INTO project_order VALUES (?,?)");
    ids.forEach((id, index) => insert.run(id, index));
  };
  const writeSectionOrder = (projectId: string, parentId: string | null, ids: string[]) => {
    const siblings = new Set(folders().filter(
      (f) => f.projectId === projectId && f.parentId === parentId,
    ).map((f) => f.id));
    if (siblings.size !== ids.length || ids.some((id) => !siblings.delete(id)))
      throw userError("srv_reorder_sections");
    const update = db.prepare("UPDATE folders SET sort=? WHERE id=?");
    ids.forEach((id, index) => update.run(index, id));
  };
  const handlers: PluginRpcHandlers<typeof rpcContract> = {
    ...sharedFiles.handlers,
    ...makeWorkingFolderHandlers(bb, connectedHost, changed),
    ...projectSettingsHandlers(bb, remoteChanged),
    ...machineExecutionHandlers(machineExecution),
    session_policy_capability: () => ({
      available: sessionPolicies.available,
    }),
    session_policy_read: ({ scope }) => sessionPolicies.read(scope),
    session_policy_save: async ({ scope, value }) => {
      await sessionPolicies.save(scope, value);
      changed();
      return { ok: true as const };
    },
    session_policy_inventory: ({ scope }) => sessionPolicies.inventory(scope),
    thread_move: async (input) => {
      const result = await threadMoves.move(input);
      if (sidebarPlaces.clear(input.threadId)) changed();
      await bbSectionSync.mirrorThreadPlace({
        threadId: input.threadId,
        projectId: input.projectId,
        folderId: input.folderId,
      });
      await sync(input.threadId);
      const movedThread = await bb.sdk.threads
        .get({ threadId: input.threadId })
        .catch(() => null);
      if (movedThread) {
        await folderNotifications
          .syncThread(movedThread, input.folderId)
          .catch(() => {});
      }
      changed();
      return result;
    },
    thread_section: async ({ threadId }) => {
      const thread = await bb.sdk.threads.get({ threadId });
      if (!thread.environmentId) return { section: null, pending: true };
      const located = await locate(threadId).catch(() => null);
      if (!located) return { section: null, pending: false };
      const { f } = located;
      const all = folders();
      if (!all.some((x) => x.id === f.id))
        return { section: null, pending: false };
      const project = (await bb.sdk.projects.list()).find(
        (p) => p.id === f.projectId,
      );
      if (!project) return { section: null, pending: false };
      const names: string[] = [];
      let current: Folder | undefined = f;
      const visited = new Set<string>();
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        names.unshift(current.name);
        current = current.parentId
          ? all.find((x) => x.id === current!.parentId)
          : undefined;
      }
      return {
        section: {
          label: [project.name, ...names].join(" / "),
          compactLabel: names[names.length - 1] ?? project.name,
          path: f.path,
          projectName: project.name,
        },
        pending: false,
      };
    },
    ...threadContextUsage.handlers,
    ...threadFlags.handlers,
    project_move: (input) => {
      if (threadMoves.any())
        throw userError("srv_finish_chat_moves");
      if (sectionMoves.busyProject(input.projectId))
        throw userError("srv_finish_section_moves");
      const destination = resolveProjectDestination(input.destination);
      for (const f of folders().filter((f) => f.projectId === input.projectId))
        forgetGithub(f.hostId, f.path);
      return moves.move({ ...input, destination });
    },
    pending_moves: async () => moves.list().filter((m) => !m.complete),
    group_create: async (input) => {
      const parent = await target(input, { allowGroup: true });
      const id = randomUUID();
      const parentId = input.folderId;
      const group: Folder = {
        id,
        projectId: parent.projectId,
        hostId: parent.hostId,
        parentId,
        name: input.name,
        // Not a filesystem path: it never matches a workspace or a section folder.
        path: `@group/${id}`,
        kind: "group",
        sort:
          (
            db
              .prepare(
                "SELECT COALESCE(MAX(sort), -1) AS m FROM folders WHERE projectId=@projectId AND parentId IS @parentId",
              )
              .get({ projectId: parent.projectId, parentId }) as { m: number }
          ).m + 1,
      };
      db.prepare(
        "INSERT INTO folders (id,projectId,hostId,parentId,name,path,sort,kind) VALUES (@id,@projectId,@hostId,@parentId,@name,@path,@sort,@kind)",
      ).run(group);
      await bbSectionSync.mirrorFolderCreated(group.id);
      changed();
      return group;
    },
    group_delete: async ({ folderId }) => {
      const all = folders();
      const g = all.find((f) => f.id === folderId);
      if (!g || !isGroup(g)) throw userError("srv_group_not_found");
      if (all.some((f) => f.parentId === g.id))
        throw userError("srv_group_not_empty", { group: g.name });
      const placedThreadIds = (
        db
          .prepare("SELECT threadId FROM thread_places WHERE folderId=?")
          .all(g.id) as { threadId: string }[]
      ).map((r) => r.threadId);
      db.prepare("DELETE FROM folders WHERE id=?").run(g.id);
      db.prepare("DELETE FROM thread_places WHERE folderId=?").run(g.id);
      db.prepare("DELETE FROM item_styles WHERE key=?").run(`f:${g.id}`);
      db.prepare("DELETE FROM execution_defaults WHERE key=?").run(`f:${g.id}`);
      await bbSectionSync.mirrorFoldersRemoved([g], placedThreadIds);
      if (placedThreadIds.length > 0) {
        await folderNotifications
          .syncTarget({ projectId: g.projectId, folderId: g.parentId ?? null })
          .catch(() => {});
      }
      changed();
      return { ok: true as const };
    },
    sidebar_place: async ({ threadIds, target }) => {
      await sidebarPlaces.set(threadIds, target);
      changed();
      return { ok: true as const };
    },
    thread_place: async ({ threadId, projectId, folderId }) => {
      const thread = await bb.sdk.threads.get({ threadId });
      if (thread.projectId !== projectId)
        throw userError("srv_thread_other_project");
      const all = folders();
      const f = folderId ? all.find((x) => x.id === folderId) : null;
      if (folderId && !f) throw userError("srv_section_not_found");
      if (f && f.projectId !== projectId)
        throw userError("srv_thread_other_project");
      // Filing a chat where it already works leaves nothing to remember.
      if ((await naturalPlace(threadId)) === (folderId ?? null))
        db.prepare("DELETE FROM thread_places WHERE threadId=?").run(threadId);
      else
        db.prepare("INSERT OR REPLACE INTO thread_places VALUES (?,?,?)").run(
          threadId,
          projectId,
          folderId,
        );
      sidebarPlaces.clear(threadId);
      await bbSectionSync.mirrorThreadPlace({
        threadId,
        projectId,
        folderId: folderId ?? null,
      });
      await folderNotifications
        .syncThread(thread, folderId ?? null)
        .catch(() => {});
      changed();
      return { ok: true as const };
    },
    thread_place_clear: async ({ threadId }) => {
      db.prepare("DELETE FROM thread_places WHERE threadId=?").run(threadId);
      sidebarPlaces.clear(threadId);
      const thread = await bb.sdk.threads.get({ threadId }).catch(() => null);
      if (thread) {
        const fallback = await naturalPlace(threadId).catch(() => null);
        await bbSectionSync.mirrorThreadPlace({
          threadId,
          projectId: thread.projectId,
          folderId: fallback,
        });
        await folderNotifications
          .syncThread(thread, fallback)
          .catch(() => {});
      }
      changed();
      return { ok: true as const };
    },
    section_reparent: async ({ folderId, parentId, order }) => {
      const all = folders();
      const f = all.find((x) => x.id === folderId);
      if (!f) throw userError("srv_section_not_found");
      if (moves.busy(f.projectId) || sectionMoves.busyProject(f.projectId))
        throw userError("srv_finish_moves");
      const parent = parentId ? all.find((x) => x.id === parentId) : null;
      if (parentId && !parent) throw userError("srv_destination_not_found");
      const current = f.parentId
        ? (all.find((x) => x.id === f.parentId) ?? null)
        : null;
      // A section whose folder is outside its tree parent is tied to no folder
      // in the tree, so it can go to any group or section of the project.
      const free = !isGroup(f) && (await detached(f));
      if (parent) {
        const anyDevice =
          free ||
          (isGroup(parent) &&
            folderAnchor(parent) === null &&
            folderAnchor(current) === null);
        if (
          parent.projectId !== f.projectId ||
          (parent.hostId !== f.hostId && !anyDevice)
        )
          throw userError("srv_destination_mismatch", { section: f.name });
        for (
          let cur: Folder | undefined = parent;
          cur;
          cur = cur.parentId
            ? all.find((x) => x.id === cur!.parentId)
            : undefined
        )
          if (cur.id === f.id)
            throw userError("srv_section_into_itself", { section: f.name });
      }
      // Only the place in the tree changes, so the folder containment must stay the same.
      if (
        !free &&
        folderAnchor(current)?.id !== folderAnchor(parent ?? null)?.id
      )
        throw userError("srv_tree_only_same_parent", { section: f.name });
      if (f.parentId === parentId) {
        if (order) {
          db.transaction(() => writeSectionOrder(f.projectId, parentId, order))();
          changed();
        }
        return { ok: true as const };
      }
      db.transaction(() => {
        const sort = db.prepare(
          "SELECT COALESCE(MAX(sort), -1) + 1 AS next FROM folders WHERE projectId=? AND parentId IS ?",
        ).get(f.projectId, parentId) as { next: number };
        db.prepare("UPDATE folders SET parentId=?, sort=? WHERE id=?").run(
          parentId, sort.next, f.id,
        );
        if (order) writeSectionOrder(f.projectId, parentId, order);
      })();
      await bbSectionSync.mirrorFolderRenamed(f.id);
      if (readStoredItemStyles()[folderKey(f.id)]?.notifications === undefined) {
        await folderNotifications
          .syncTarget({ projectId: f.projectId, folderId: f.id })
          .catch(() => {});
      }
      changed();
      return { ok: true as const };
    },
    section_move: (input) => {
      if (threadMoves.any())
        throw userError("srv_finish_chat_moves");
      const before = folders().find((f) => f.id === input.folderId);
      if (before) forgetGithub(before.hostId, before.path);
      return sectionMoves.move(input);
    },
    pending_section_moves: async () =>
      sectionMoves
        .list()
        .filter((m) => !m.complete)
        .map((m) => ({
          folderId: m.folderId,
          destination: m.destination,
          error: m.error,
        })),
    archive_list: async () => ({ archives: archives.list() }),
    archive_matches: async (input) => {
      const f = await folderBase(
        await target(input, { allowGroup: true, anyHost: true }),
        input.hostId,
      );
      return { archives: archives.matches(f.projectId, f.hostId, input.name) };
    },
    archive: ({ folderId }) => {
      if (isGroup(folders().find((f) => f.id === folderId)))
        throw userError("srv_group_no_archive");
      if (threadMoves.any())
        throw userError("srv_finish_chat_moves");
      const archived = folders().find((f) => f.id === folderId);
      if (archived) forgetGithub(archived.hostId, archived.path);
      return archives.archive(folderId);
    },
    section_remove: async (input) => {
      let droppedMembers: Folder[] = [];
      let droppedThreadIds: string[] = [];
      const result = await removeSection(
        bb,
        {
          folders,
          root: (projectId, hostId) =>
            target({ projectId, hostId, folderId: null }),
          canonical: canonicalPath,
          sync,
          pending: () => Promise.allSettled([...syncing.values()]),
          pendingArchives: (projectId) =>
            archives
              .list()
              .some(
                (a) =>
                  a.folder.projectId === projectId && a.state !== "archived",
              ),
          sectionMoving: (folderId) =>
            sectionMoves
              .list()
              .some((m) => m.folderId === folderId && !m.complete),
          chatMoving: () => threadMoves.any(),
          dropMembers: (members) => {
            droppedMembers = [...members];
            db.transaction(() => {
              for (const m of members) {
                for (const r of db
                  .prepare("SELECT threadId FROM thread_places WHERE folderId=?")
                  .all(m.id) as { threadId: string }[])
                  droppedThreadIds.push(r.threadId);
                db.prepare("DELETE FROM folder_paths WHERE folderId=?").run(
                  m.id,
                );
                db.prepare("DELETE FROM folders WHERE id=?").run(m.id);
                db.prepare("DELETE FROM folder_rules WHERE folderId=?").run(
                  m.id,
                );
                db.prepare("DELETE FROM item_styles WHERE key=?").run(
                  `f:${m.id}`,
                );
                db.prepare("DELETE FROM execution_defaults WHERE key=?").run(
                  `f:${m.id}`,
                );
                db.prepare("DELETE FROM thread_places WHERE folderId=?").run(
                  m.id,
                );
                db.prepare("DELETE FROM section_moves WHERE folderId=?").run(
                  m.id,
                );
              }
            })();
          },
          forgetGithub,
          changed,
          archive: (folderId) => archives.archive(folderId),
        },
        input,
      );
      if (droppedMembers.length)
        await bbSectionSync.mirrorFoldersRemoved(
          droppedMembers,
          droppedThreadIds,
        );
      return result;
    },
    restore: ({ id }) => {
      const a = archives.list().find((a) => a.id === id);
      if (a && moves.busy(a.folder.projectId))
        throw userError("srv_project_moving");
      return archives.restore(id);
    },
    list: () => listCache.getList(),
    i18n_bundle: (input) => getI18nBundle(input),
    machines: async () => ({
      machines: (await bb.sdk.hosts.list()).map((h) => ({
        id: h.id,
        name: h.name,
        connected: h.status === "connected",
      })),
    }),
    folder_edit: async (input) => {
      if (
        !isAbsoluteRemote(input.parent) ||
        input.name === "." ||
        input.name === ".." ||
        /[\\/\x00-\x1f]/.test(input.name)
      )
        throw userError("srv_folder_name_invalid");
      const host = await connectedHost(input.hostId);
      let protectedPaths: string[] = [];
      if (input.action === "delete") {
        const target = resolveRemote(input.parent, input.name);
        const projects = await bb.sdk.projects.list();
        protectedPaths = [
          ...folders()
            .filter((f) => f.hostId === host.id)
            .map((f) => f.path),
          ...projects.flatMap((p) =>
            p.sources.flatMap((s) =>
              s.type === "local_path" && s.hostId === host.id ? [s.path] : [],
            ),
          ),
        ];
        if (
          folders().some(
            (f) => f.hostId === host.id && resolveRemote(f.path) === target,
          ) ||
          projects.some((p) =>
            p.sources.some(
              (s) =>
                s.type === "local_path" &&
                s.hostId === host.id &&
                resolveRemote(s.path) === target,
            ),
          )
        )
          throw userError("srv_folder_has_project", { path: target });
      }
      return bb.hosts
        .experimental_client({ contract: moveHostContract })
        .call("folder_edit", { ...input, protectedPaths }, { hostId: host.id });
    },
    project_browse: async (input) => {
      await connectedHost(input.hostId);
      const d = await bb.sdk.hosts.directory(input);
      return {
        path: d.directory,
        parent: d.parent,
        roots: d.roots,
        directories: d.entries
          .filter((e) => e.kind === "directory" && !e.name.startsWith("."))
          .map((e) => ({ name: e.name, path: e.path })),
      };
    },
    project_create: async (input) => {
      const p = resolveProjectDestination(input.path);
      const h = await connectedHost(input.hostId);
      const projects = await bb.sdk.projects.list();
      const taken = projects.find((project) =>
        project.sources.some(
          (s) => s.type === "local_path" && s.hostId === h.id && s.path === p,
        ),
      );
      if (taken)
        throw userError("srv_folder_taken", { project: taken.name, path: p });
      await bb.sdk.files.mkdir({ hostId: h.id, path: p, recursive: true });
      const project = await bb.sdk.projects.create({
        name: input.name,
        source: { type: "local_path", hostId: h.id, path: p },
      });
      await seedProjectAgents({
        id: project.id,
        projectId: project.id,
        hostId: h.id,
        parentId: null,
        name: input.name,
        path: p,
        sort: 0,
      }).catch((e) => bb.log.warn(`AGENTS.md template for ${p}: ${String(e)}`));
      await seedGitignore({ hostId: h.id, path: p }, "project").catch((e) =>
        bb.log.warn(`.gitignore template for ${p}: ${String(e)}`),
      );
      remoteChanged();
      return { id: project.id };
    },
    project_delete: (input) => deleteProject(bb, projectDeleteDeps, input),
    copy_add: async (input) => {
      if (moves.busy(input.projectId))
        throw userError("srv_project_moving");
      const p = resolveProjectDestination(input.path);
      const h = await connectedHost(input.hostId);
      const project = (await bb.sdk.projects.list()).find(
        (x) => x.id === input.projectId,
      );
      if (!project) throw userError("srv_project_not_found");
      if (
        project.sources.some(
          (s) => s.type === "local_path" && s.hostId === h.id,
        )
      )
        throw userError("srv_copy_exists", { project: project.name, device: h.name || h.id });
      const takenBy = (await bb.sdk.projects.list()).find((x) =>
        x.sources.some(
          (s) => s.type === "local_path" && s.hostId === h.id && s.path === p,
        ),
      );
      if (takenBy)
        throw userError("srv_folder_taken", { project: takenBy.name, path: p });
      await bb.sdk.files.mkdir({ hostId: h.id, path: p, recursive: true });
      await bb.sdk.projects.sources.add({
        projectId: project.id,
        type: "local_path",
        hostId: h.id,
        path: p,
      });
      await seedProjectAgents({
        id: project.id,
        projectId: project.id,
        hostId: h.id,
        parentId: null,
        name: project.name,
        path: p,
        sort: 0,
      }).catch((e) => bb.log.warn(`AGENTS.md template for ${p}: ${String(e)}`));
      await seedGitignore({ hostId: h.id, path: p }, "project").catch((e) =>
        bb.log.warn(`.gitignore template for ${p}: ${String(e)}`),
      );
      remoteChanged();
      return { ok: true as const };
    },
    copy_remove: async (input) => {
      if (moves.busy(input.projectId))
        throw userError("srv_project_moving");
      const project = (await bb.sdk.projects.list()).find(
        (x) => x.id === input.projectId,
      );
      const source = project?.sources.find(
        (s) => s.type === "local_path" && s.hostId === input.hostId,
      );
      if (!project || !source)
        throw userError("srv_copy_missing", { project: project?.name ?? input.projectId });
      if (project.sources.length <= 1)
        throw userError("srv_copy_last", { project: project.name });
      if (
        folders().some(
          (f) => f.projectId === project.id && f.hostId === input.hostId,
        )
      )
        throw userError("srv_copy_has_sections", { project: project.name });
      if (
        (
          await listAll((p) =>
            bb.sdk.environments.list({
              ...p,
              projectId: project.id,
              hostId: input.hostId,
            }),
          )
        ).some(
          (e) => e.projectId === project.id && e.hostId === input.hostId,
        )
      )
        throw userError("srv_copy_has_chats", { project: project.name });
      await bb.sdk.projects.sources.delete({
        projectId: project.id,
        sourceId: source.id,
      });
      remoteChanged();
      return { ok: true as const };
    },
    copy_edit: async (input) => {
      if (moves.busy(input.projectId))
        throw userError("srv_project_moving");
      const p = resolveProjectDestination(input.path);
      const h = await connectedHost(input.hostId);
      const project = (await bb.sdk.projects.list()).find(
        (x) => x.id === input.projectId,
      );
      const source = project?.sources.find(
        (s) => s.type === "local_path" && s.hostId === input.hostId,
      );
      if (!project || !source)
        throw userError("srv_copy_missing", { project: project?.name ?? input.projectId });
      if (source.path === p) return { ok: true as const };
      const takenBy = (await bb.sdk.projects.list()).find((x) =>
        x.sources.some(
          (s) => s.type === "local_path" && s.hostId === h.id && s.path === p,
        ),
      );
      if (takenBy)
        throw userError("srv_folder_taken", { project: takenBy.name, path: p });
      const oldRoot = source.path;
      forgetGithub(input.hostId, oldRoot);
      for (const f of folders())
        if (
          f.projectId === project.id &&
          f.hostId === input.hostId &&
          withinTree(f.path, oldRoot)
        )
          forgetGithub(f.hostId, f.path);
      const remap = (q: string) => rebaseRemotePath(q, oldRoot, p);
      await bb.sdk.projects.sources.update({
        projectId: project.id,
        sourceId: source.id,
        type: "local_path",
        path: p,
      });
      // Sections, chat exports and archives registered under the old root follow it.
      db.transaction(() => {
        for (const f of folders())
          if (
            f.projectId === project.id &&
            f.hostId === input.hostId &&
            withinTree(f.path, oldRoot)
          )
            db.prepare("UPDATE folders SET path=? WHERE id=?").run(
              remap(f.path),
              f.id,
            );
        for (const row of db
          .prepare("SELECT folderId, hostId, path FROM folder_paths")
          .all() as { folderId: string; hostId: string; path: string }[])
          if (row.hostId === input.hostId && withinTree(row.path, oldRoot))
            db.prepare(
              "UPDATE folder_paths SET path=? WHERE folderId=? AND hostId=?",
            ).run(remap(row.path), row.folderId, row.hostId);
        for (const e of db
          .prepare("SELECT threadId,path FROM exports")
          .all() as { threadId: string; path: string | null }[])
          if (e.path && withinTree(e.path, oldRoot))
            db.prepare("UPDATE exports SET path=? WHERE threadId=?").run(
              remap(e.path),
              e.threadId,
            );
        for (const row of db
          .prepare("SELECT id,data FROM folder_archives")
          .all() as { id: string; data: string }[]) {
          const a = JSON.parse(row.data) as {
            rootPath: string;
            archivePath: string;
            folder: { projectId: string; hostId: string; path: string };
            members: { path: string }[];
          };
          if (
            a.folder?.projectId === project.id &&
            a.folder?.hostId === input.hostId
          ) {
            db.prepare("UPDATE folder_archives SET data=? WHERE id=?").run(
              JSON.stringify({
                ...a,
                rootPath: remap(a.rootPath),
                archivePath: remap(a.archivePath),
                folder: { ...a.folder, path: remap(a.folder.path) },
                members: (a.members ?? []).map((m) => ({
                  ...m,
                  path: remap(m.path),
                })),
              }),
              row.id,
            );
          }
        }
        for (const row of db
          .prepare("SELECT folderId,data FROM section_moves")
          .all() as { folderId: string; data: string }[]) {
          const s = JSON.parse(row.data) as {
            hostId: string;
            source: string;
            destination: string;
          };
          if (
            s.hostId === input.hostId &&
            (withinTree(s.source, oldRoot) ||
              withinTree(s.destination, oldRoot))
          ) {
            const nextSource = remap(s.source);
            const nextDest = remap(s.destination);
            if (
              nextSource === nextDest ||
              withinTree(nextSource, nextDest) ||
              withinTree(nextDest, nextSource)
            )
              db.prepare("DELETE FROM section_moves WHERE folderId=?").run(
                row.folderId,
              );
            else
              db.prepare("UPDATE section_moves SET data=? WHERE folderId=?").run(
                JSON.stringify({
                  ...s,
                  source: nextSource,
                  destination: nextDest,
                }),
                row.folderId,
              );
          }
        }
        moves.recordCompleted({
          projectId: project.id,
          hostId: input.hostId,
          sourceId: source.id,
          source: oldRoot,
          destination: p,
        });
      })();
      remoteChanged();
      return { ok: true as const };
    },
    section_path_set: async (input) => {
      const folder = folders().find((f) => f.id === input.folderId);
      if (!folder || isGroup(folder)) throw userError("srv_section_not_found");
      const host = await connectedHost(input.hostId);
      const p = await externalFolderPath(
        folder.projectId,
        input.hostId,
        input.path,
      );
      const oldPath =
        pathsOf(folder.id).find((r) => r.hostId === input.hostId)?.path ??
        (folder.hostId === input.hostId ? folder.path : null);
      await bb.sdk.files.mkdir({
        hostId: input.hostId,
        path: p,
        recursive: true,
      });
      await bb.sdk.files.mkdir({
        hostId: input.hostId,
        path: joinRemote(p, ".bb/chats"),
        rootPath: p,
        recursive: true,
      });
      writePath(folder.id, input.hostId, p);
      if (folder.hostId === input.hostId)
        db.prepare("UPDATE folders SET path=? WHERE id=?").run(p, folder.id);
      if (oldPath && oldPath !== p) {
        forgetGithub(input.hostId, oldPath);
        const prior = sectionMoves
          .list()
          .find((m) => m.folderId === folder.id);
        if (!prior || (prior.complete && prior.hostId === input.hostId)) {
          const source =
            prior && prior.destination === oldPath ? prior.source : oldPath;
          if (
            source === p ||
            withinTree(source, p) ||
            withinTree(p, source)
          ) {
            if (prior)
              db.prepare("DELETE FROM section_moves WHERE folderId=?").run(
                folder.id,
              );
          } else {
            db.prepare("INSERT OR REPLACE INTO section_moves VALUES (?,?)").run(
              folder.id,
              JSON.stringify({
                folderId: folder.id,
                projectId: folder.projectId,
                hostId: input.hostId,
                source,
                destination: p,
                complete: true,
                error: null,
              }),
            );
          }
        }
      }
      forgetGithub(input.hostId, p);
      await seedAgents(
        { ...folder, hostId: input.hostId, path: p },
        null,
      ).catch((e) => bb.log.warn(`AGENTS.md template for ${p}: ${String(e)}`));
      await seedGitignore({ hostId: input.hostId, path: p }, "section").catch(
        (e) => bb.log.warn(`.gitignore template for ${p}: ${String(e)}`),
      );
      changed();
      return { ok: true as const, path: p };
    },
    section_path_remove: async (input) => {
      const folder = folders().find((f) => f.id === input.folderId);
      if (!folder || isGroup(folder)) throw userError("srv_section_not_found");
      const extra = pathsOf(folder.id);
      const listed = extra.length
        ? extra
        : [{ hostId: folder.hostId, path: folder.path }];
      if (listed.length <= 1)
        throw userError("srv_section_path_last", { section: folder.name });
      if (folder.hostId === input.hostId)
        throw userError("srv_section_path_home", { section: folder.name });
      db.prepare("DELETE FROM folder_paths WHERE folderId=? AND hostId=?").run(
        folder.id,
        input.hostId,
      );
      forgetGithub(
        input.hostId,
        listed.find((r) => r.hostId === input.hostId)?.path ?? "",
      );
      changed();
      return { ok: true as const };
    },
    /** Make a device copy the section's home; the old home stays a device copy. */
    section_home_set: async (input) => {
      const folder = folders().find((f) => f.id === input.folderId);
      if (!folder || isGroup(folder)) throw userError("srv_section_not_found");
      if (sectionMoves.busyProject(folder.projectId))
        throw userError("srv_finish_section_moves");
      const next = pathsOf(folder.id).find((r) => r.hostId === input.hostId);
      if (!next) throw userError("srv_section_no_folder_here", { section: folder.name });
      if (folder.hostId !== next.hostId) {
        writePath(folder.id, folder.hostId, folder.path);
        db.prepare("UPDATE folders SET hostId=?, path=? WHERE id=?").run(
          next.hostId,
          next.path,
          folder.id,
        );
        forgetGithub(next.hostId, next.path);
        bb.log.info(
          `Section ${folder.id} home: ${folder.hostId} -> ${next.hostId}`,
        );
        changed();
      }
      return { ok: true as const, hostId: next.hostId, path: next.path };
    },
    create,
    locations: async (input) => {
      const hosts = await bb.sdk.hosts.list();
      const project = (await bb.sdk.projects.list()).find(
        (p) => p.id === input.projectId,
      );
      if (!project) throw userError("srv_project_not_found");
      const node = input.folderId
        ? await target(input, { allowGroup: true })
        : null;
      // Every device is offered: the parent's own folder on its device, the
      // project copy on the others.
      const anchor = node && isGroup(node) ? folderAnchor(node) : node;
      return {
        locations: hosts.map((h) => {
          const source = project.sources.find(
            (s) => s.type === "local_path" && s.hostId === h.id,
          );
          const p =
            (anchor ? bindFolder(anchor, h.id)?.path : null) ??
            (source?.type === "local_path" ? source.path : null);
          const reason =
            h.status !== "connected"
              ? "Device offline"
              : !p
                ? "No project folder here yet: add one in the project card"
                : null;
          return {
            hostId: h.id,
            name: h.name,
            path: p,
            available: reason === null,
            reason,
          };
        }),
      };
    },
    browse: async (input) => {
      const f = await folderBase(
        await target(input, { allowGroup: true, anyHost: true }),
        input.hostId,
      );
      const p = input.relative
        ? resolveFolderPath(f.path, input.relative)
        : f.path;
      const d = await bb.sdk.hosts.directory({ hostId: f.hostId, path: p });
      return {
        relative: input.relative,
        directories: d.entries
          .filter((e) => e.kind === "directory" && !e.name.startsWith("."))
          .map((e) => ({
            name: e.name,
            relative: relativeRemote(f.path, e.path),
          })),
      };
    },
    rename: async (input) => {
      const f = await target(input, { allowGroup: true });
      if (input.folderId) {
        db.prepare("UPDATE folders SET name=? WHERE id=?").run(
          input.name,
          f.id,
        );
        await bbSectionSync.mirrorFolderRenamed(f.id);
      } else
        await bb.sdk.projects.update({
          projectId: f.projectId,
          name: input.name,
        });
      if (!isGroup(f)) forgetGithub(f.hostId, f.path);
      if (input.folderId) changed();
      else remoteChanged();
      return { ok: true };
    },
    forget: async (input) => {
      if (!input.folderId)
        throw userError("srv_forget_project");
      await archives.archive(input.folderId);
      return { ok: true };
    },
    rules_read: async (input) => {
      const raw = await target(input, { anyHost: !!input.hostId });
      const f =
        input.folderId && input.hostId
          ? (bindFolder(raw, input.hostId) ?? raw)
          : raw;
      if (!rulesAllowed(input.folderId ? f : null))
        throw userError("srv_rules_groups");
      const p = joinRemote(f.path, "AGENTS.md");
      const folderOverride = input.folderId ? folderRule(f.id) : undefined;
      const projectOverride = projectRule(f.projectId);
      const s = shared;
      const content = await readAgents(f);
      const mode = await ruleMode(f, !input.folderId, content);
      const storedSection =
        folderOverride?.template ?? projectOverride?.sectionTemplate ?? "";
      const storedProject = projectOverride?.projectTemplate ?? "";
      // Prefill the editor with what currently applies: the managed block in
      // this folder's AGENTS.md, else the effective template.
      const suggestedSection =
        readManagedBlock(input.folderId ? content : null) ??
        effectiveSectionTemplate(
          input.folderId ? f : null,
          f.projectId,
          s.agents_template,
        );
      const suggestedProject =
        readManagedBlock(input.folderId ? null : content) ??
        effectiveProjectTemplate(f.projectId, s.agents_project_template);
      const own = input.folderId ? folderOverride : projectOverride;
      const custom = folderOverride?.custom ?? projectOverride?.custom ?? "";
      return {
        content: content ?? "",
        claude: await readAgents(f, "CLAUDE.md"),
        sha: null,
        path: p,
        mode,
        template: storedSection,
        projectTemplate: storedProject,
        custom,
        customTarget: "file" as const,
        startup: own?.startup ?? "",
        suggestedSection,
        suggestedProject,
      };
    },
    rules_save: async (input) => {
      const raw = await target(input, { anyHost: !!input.hostId });
      const f =
        input.folderId && input.hostId
          ? (bindFolder(raw, input.hostId) ?? raw)
          : raw;
      if (!rulesAllowed(input.folderId ? f : null))
        throw userError("srv_rules_groups");
      const file = input.file ?? "AGENTS.md";
      const r = await bb.sdk.files.write({
        hostId: f.hostId,
        rootPath: f.path,
        path: joinRemote(f.path, file),
        content: input.content,
        expectedSha256: input.sha,
      });
      if (r.outcome === "conflict")
        throw userError("srv_agents_changed", { file });
      return { ok: true as const };
    },
    rules_settings_save: async (input) => {
      const f = await target(input);
      if (!rulesAllowed(input.folderId ? f : null))
        throw userError("srv_rules_groups");
      const custom = input.custom ?? "";
      const customTarget: RuleTarget = "file";
      const startup = input.startup ?? "";
      if (input.folderId) {
        db.prepare(
          "INSERT OR REPLACE INTO folder_rules VALUES (?,?,?,?,?,?)",
        ).run(
          f.id,
          input.mode,
          input.sectionTemplate,
          custom,
          customTarget,
          startup,
        );
      } else {
        db.prepare(
          "INSERT OR REPLACE INTO project_rules VALUES (?,?,?,?,?,?,?)",
        ).run(
          f.projectId,
          input.mode,
          input.projectTemplate ?? "",
          input.sectionTemplate,
          custom,
          customTarget,
          startup,
        );
      }
      // Individual rules land at the bottom of AGENTS.md and existing CLAUDE.md right away.
      // A project root has one copy per device: apply to every copy of it.
      // "Manual" means the files belong to the user: nothing is written there.
      if (input.mode === "manual") return { ok: true as const };
      const targets = input.folderId
        ? [f]
        : (await roots()).filter((r) => r.projectId === f.projectId);
      const failed: string[] = [];
      for (const t of targets) {
        try {
          if (input.mode === "custom") {
            // Its own template belongs in its own AGENTS.md right away: a
            // section that was given rules and shows none on disk until some
            // later Apply is a promise the card did not keep. A project has
            // one copy per device, so every copy is stamped.
            const merged = applyRuleBlocks(
              await readAgents(t),
              (input.folderId
                ? input.sectionTemplate
                : input.projectTemplate) ?? "",
              custom,
            );
            if (merged !== null) await writeAgents(t, merged);
            await syncClaudeCustom(t, custom);
          } else {
            const merged = applyCustomBlock(await readAgents(t), custom);
            if (merged !== null) await writeAgents(t, merged);
            await syncClaudeCustom(t, custom);
          }
        } catch (e) {
          failed.push(t.path);
          bb.log.warn(`Custom rules for ${t.path}: ${String(e)}`);
        }
      }
      if (failed.length)
        throw userError("srv_rules_partial", { paths: failed.join(", ") });
      return { ok: true as const };
    },
    execution_read: async ({ scope }) => {
      const place = await executionPlace(scope);
      const own = executionAt(executionKey(scope));
      const layers =
        scope.kind === "global"
          ? []
          : scope.kind === "machine"
            ? [{ origin: { scope: "global" as const, folderId: null }, value: executionAt("g") }]
            : executionLayers(place.folder, scope.projectId, true, place.hostId);
      const inherited = resolveExecution(layers);
      const effective = resolveExecution([
        { origin: executionOrigin(scope), value: own },
        ...layers,
      ]);
      const providerId = await executionProvider(scope, effective);
      const knownHosts = await executionKnownHosts();
      return {
        own,
        effective,
        inherited,
        hostId: place.hostId,
        hosts: await executionHosts(scope, place, knownHosts),
        knownHosts,
        fallback: await executionFallback(scope, place.hostId),
        bb:
          scope.kind === "project"
            ? await bbDefaultsFor(scope.projectId, place.hostId)
            : null,
        agents:
          scope.kind === "global" || scope.kind === "machine" || !providerId
            ? {
                installed: await cliAgentsRunning(),
                supported: false,
                agents: [],
                error: null,
              }
            : await agentCatalogFor(scope.projectId, place.hostId, providerId),
      };
    },
    execution_save: async ({ scope, value }) => {
      const place = await executionPlace(scope);
      if (
        scope.kind !== "global" &&
        scope.kind !== "machine" &&
        value.agentMode === "agent"
      ) {
        // A pinned agent that cannot be resolved now would fail every new chat
        // here later, with nothing on screen explaining why. Check it once.
        const catalog = await agentCatalogFor(
          scope.projectId,
          place.hostId,
          await executionProvider(
            scope,
            resolveExecution([
              { origin: executionOrigin(scope), value },
              ...executionLayers(place.folder, scope.projectId, true, place.hostId),
            ]),
          ),
        );
        if (!catalog.installed)
          throw userError("srv_agent_plugin_missing");
        if (!catalog.agents.some((a) => a.id === value.agentId))
          throw catalog.error
            ? userError("srv_agent_unavailable_detail", { detail: catalog.error })
            : userError("srv_agent_unavailable");
      }
      saveExecution(executionKey(scope), value);
      changed();
      // Only the project level is compared with BB's row; sections and the
      // plugin-wide default are not (BB keeps one row per project).
      if (scope.kind !== "project") return { ok: true as const };
      return { ok: true as const, bb: await rememberInBb(scope.projectId) };
    },
    execution_overrides: async () => {
      const names = new Map<string, string>();
      try {
        for (const p of await bb.sdk.projects.list()) names.set(p.id, p.name);
      } catch {
        // ids only
      }
      const byId = new Map(folders().map((f) => [f.id, f]));
      return {
        places: executionOverrides().map(({ key, value }) => {
          const folder = key.startsWith("f:") ? byId.get(key.slice(2)) : undefined;
          const projectId = folder?.projectId ?? key.slice(2);
          return {
            projectId,
            projectName: names.get(projectId) ?? null,
            folderId: key.startsWith("f:") ? key.slice(2) : null,
            folderName: folder?.name ?? null,
            model: hasModelPin(value),
            agent: hasAgentPin(value),
          };
        }),
      };
    },
    execution_reset_all: async () => {
      const reset = executionOverrides();
      for (const { key, value } of reset)
        saveExecution(key, {
          ...value,
          providerId: undefined,
          model: undefined,
          reasoningLevel: undefined,
          serviceTier: undefined,
          agentMode: undefined,
          agentId: undefined,
        });
      changed();
      return { ok: true as const, places: reset.length };
    },
    execution_remember: ({ projectId }) => rememberInBb(projectId),
    section_bb_id: async ({ folderId }) => {
      const before = bbSectionSync.listSectionIds()[folderId] ?? null;
      const bbSectionId = await bbSectionSync.mirrorFolderCreated(folderId);
      if (bbSectionId && bbSectionId !== before) changed();
      return { bbSectionId };
    },
    execution_agents: async ({ scope, providerId }) => {
      const place = await executionPlace(scope);
      if (scope.kind === "global" || scope.kind === "machine")
        return {
          installed: await cliAgentsRunning(),
          supported: false,
          agents: [],
          error: null,
        };
      return agentCatalogFor(scope.projectId, place.hostId, providerId);
    },
    agents_config: async () => {
      const s = shared;
      return {
        autoCreate: s.agents_auto_create,
        customTarget: "file" as const,
        startup: s.agents_startup,
        template: s.agents_template,
        projectTemplate: s.agents_project_template,
        custom: s.agents_custom,
        defaultTemplate: defaultAgentsTemplate,
        defaultProjectTemplate,
      };
    },
    agents_config_save: async (input) => {
      const s = parseAgents({
        agents_auto_create: input.autoCreate,
        agents_template: input.template,
        agents_project_template: input.projectTemplate,
        agents_custom: input.custom,
        agents_custom_target: "file",
        agents_startup: input.startup,
      });
      saveAgents(s);
      shared = s;
      return {
        autoCreate: s.agents_auto_create,
        customTarget: "file" as const,
        startup: s.agents_startup,
        template: s.agents_template,
        projectTemplate: s.agents_project_template,
        custom: s.agents_custom,
        defaultTemplate: defaultAgentsTemplate,
        defaultProjectTemplate,
      };
    },
    reorder: async (input) => {
      if (input.kind === "projects") {
        await validateProjectOrder(input.ids);
        db.transaction(() => writeProjectOrder(input.ids))();
        remoteChanged();
        return { ok: true as const };
      }
      if (moves.busy(input.projectId))
        throw userError("srv_project_moving");
      db.transaction(() => writeSectionOrder(input.projectId, input.parentId, input.ids))();
      changed();
      return { ok: true as const };
    },
    agents_apply: async () => {
      const s = shared;
      const targets: { folder: Folder; template: string; custom: string }[] =
        [];
      // Folders kept on their own file are never stamped, here or on create.
      for (const r of await roots()) {
        if ((await ruleMode(r, true)) === "manual") continue;
        targets.push({
          folder: r,
          template: effectiveProjectTemplate(
            r.projectId,
            s.agents_project_template,
          ),
          custom: effectiveCustom(null, r.projectId, s.agents_custom),
        });
      }
      for (const f of folders()) {
        if (isGroup(f)) continue;
        if ((await ruleMode(f, false)) === "manual") continue;
        targets.push({
          folder: f,
          template: effectiveSectionTemplate(f, f.projectId, s.agents_template),
          custom: effectiveCustom(f, f.projectId, s.agents_custom),
        });
      }
      let updated = 0;
      let unchanged = 0;
      let failed = 0;
      let error: string | null = null;
      for (const { folder, template, custom } of targets) {
        try {
          const merged = applyRuleBlocks(
            await readAgents(folder),
            template,
            custom,
          );
          if (merged === null) unchanged++;
          else {
            await writeAgents(folder, merged);
            updated++;
          }
          await syncClaudeCustom(folder, custom);
        } catch (e) {
          failed++;
          error ??= `${folder.path}: ${String(e)}`;
        }
      }
      return { updated, unchanged, failed, error };
    },
    spawn: async ({ request, ...input }) => {
      const req = request as NewThreadRequest;
      const reusedEnv =
        req.environment.type === "reuse"
          ? await bb.sdk.environments.get({
              environmentId: req.environment.environmentId,
            })
          : null;
      const picked =
        reusedEnv
          ? reusedEnv.hostId
          : req.environment.type === "provider" &&
              req.environment.machine?.type === "existing"
            ? req.environment.machine.hostId
            : req.environment.type === "host"
              ? req.environment.hostId
              : undefined;
      const { folder: f, grouped, sectionId, pinnedHost } =
        await machineExecution.spawnPlace(input, req.projectId, picked);
      const managedWorktree =
        req.environment.type === "host" &&
        req.environment.workspace.type === "managed-worktree"
          ? req.environment.workspace
          : null;
      if (
        req.environment.type === "host" &&
        ((req.environment.hostId &&
          req.environment.hostId !== f.hostId &&
          req.environment.hostId !== pinnedHost) ||
          (req.environment.workspace.type !== "unmanaged" && !managedWorktree))
      )
        throw userError("srv_section_chat_device", { section: f.name });
      if (reusedEnv) {
        const matchesPath =
          canonicalPath(reusedEnv.hostId, reusedEnv.path ?? "") === f.path ||
          replacedAdditionalPaths(reusedEnv.additionalPaths).some(
            (replaced) => canonicalPath(reusedEnv.hostId, replaced) === f.path,
          );
        let matchesWorktree = false;
        if (
          !matchesPath &&
          (reusedEnv.isWorktree ||
            reusedEnv.environmentProviderId === GIT_WORKTREE_PROVIDER_ID) &&
          reusedEnv.projectId === f.projectId &&
          reusedEnv.path
        ) {
          const cacheKey = worktreeCacheKey(reusedEnv.hostId, reusedEnv.path);
          if (!worktreeMains.get(cacheKey)?.main) {
            await refreshWorktreeHost(reusedEnv.hostId, [reusedEnv.path]);
          }
          const main = worktreeMains.get(cacheKey)?.main ?? null;
          matchesWorktree =
            Boolean(main) && canonicalPath(reusedEnv.hostId, main!) === f.path;
        }
        if (
          reusedEnv.projectId !== f.projectId ||
          reusedEnv.hostId !== f.hostId ||
          (!matchesPath && !matchesWorktree)
        )
          throw userError("srv_workspace_mismatch", { section: f.name });
      }
      const worktreeProvider =
        req.environment.type === "provider" &&
        req.environment.environmentProviderId === GIT_WORKTREE_PROVIDER_ID
          ? req.environment
          : null;
      const sectionProvider =
        req.environment.type === "provider" &&
        req.environment.environmentProviderId === SECTION_ENVIRONMENT_ID
          ? req.environment
          : null;
      const sectionProviderFolderId =
        sectionProvider &&
        sectionProvider.inputs &&
        typeof sectionProvider.inputs === "object" &&
        !Array.isArray(sectionProvider.inputs) &&
        typeof (sectionProvider.inputs as { folderId?: unknown }).folderId ===
          "string"
          ? (sectionProvider.inputs as { folderId: string }).folderId
          : null;
      if (
        req.environment.type === "provider" &&
        ((!worktreeProvider &&
          !sectionProvider &&
          req.environment.environmentProviderId !== "project-checkout") ||
          req.environment.machine?.type !== "existing" ||
          (req.environment.machine.hostId !== f.hostId &&
            req.environment.machine.hostId !== pinnedHost))
      ) {
        const hostName = (
          (await bb.sdk.hosts.list()) as { id: string; name?: string }[]
        ).find((h) => h.id === f.hostId)?.name;
        throw userError("srv_section_on_device", { section: f.name, device: hostName ?? f.hostId });
      }
      if (
        worktreeProvider &&
        !worktreeMatchesFolder(worktreeProvider.inputs, f.path)
      )
        throw userError("srv_workspace_mismatch", { section: f.name });
      if (
        sectionProvider &&
        (!sectionId ||
          (sectionProviderFolderId && sectionProviderFolderId !== sectionId))
      )
        throw userError("srv_workspace_mismatch", { section: f.name });
      if (
        sectionId &&
        (managedWorktree || worktreeProvider) &&
        archives.moving(f.hostId, f.path)
      )
        throw userError("srv_chat_place_blocked", { section: f.name });
      const branch =
        req.environment.type === "host" &&
        req.environment.workspace.type === "unmanaged"
          ? req.environment.workspace.branch
          : undefined;
      // A one-shot startup instruction rides along with the first message and
      // is never repeated: later turns carry nothing of it.
      const startup = effectiveStartup(sectionId ? f : null, f.projectId);
      const agentMark = await bindPinnedAgent(
        sectionId ? f : null,
        f.projectId,
        f.hostId,
        req,
      );
      const agentOnly = (text: string) => ({
        type: "text" as const,
        text,
        mentions: [],
        visibility: "agent-only" as const,
      });
      const startupInput = [
        ...req.input,
        ...(startup ? [agentOnly(startup)] : []),
        ...(agentMark ? [agentOnly(agentMark)] : []),
      ];
      const t = await bb.sdk.threads.spawn({
        ...req,
        input: startupInput,
        projectId: f.projectId,
        environment: managedWorktree
          ? {
              type: "host" as const,
              hostId: f.hostId,
              workspace: managedWorktree,
            }
          : reusedEnv
            ? {
                type: "reuse" as const,
                environmentId: reusedEnv.id,
              }
            : req.environment.type === "provider"
              ? {
                  ...req.environment,
                  machine: {
                    type: "existing" as const,
                    hostId: f.hostId,
                  },
                  inputs: worktreeProvider
                    ? worktreeProvider.inputs
                    : sectionProvider && sectionId
                      ? { folderId: sectionId }
                      : {
                          ...(req.environment.inputs &&
                          typeof req.environment.inputs === "object" &&
                          !Array.isArray(req.environment.inputs)
                            ? req.environment.inputs
                            : {}),
                          path: f.path,
                        },
                }
              : {
                  type: "host",
                  hostId: f.hostId,
                  workspace: {
                    type: "unmanaged",
                    path: f.path,
                    ...(branch ? { branch } : {}),
                  },
                },
      });
      enqueueExport(t.id);
      if (input.folderId)
        await handlers.thread_place({
          threadId: t.id,
          projectId: f.projectId,
          folderId: grouped ? input.folderId : f.id,
        });
      changed();
      return { id: t.id };
    },
    sync: async ({ threadId }) => ({ path: (await sync(threadId)).path }),
    prefs_get: () => {
      const row = db
        .prepare("SELECT data FROM preferences WHERE key='ui'")
        .get() as { data: string } | undefined;
      const items: ItemStyles = {};
      for (const r of db.prepare("SELECT key, data FROM item_styles").all() as {
        key: string;
        data: string;
      }[]) {
        try {
          items[r.key] = JSON.parse(r.data);
        } catch {}
      }
      return {
        prefs: parsePrefs(row ? safeJson(row.data) : null),
        items: parseItemStyles(items),
        stored: !!row,
      };
    },
    prefs_save: ({ prefs, items }) => {
      const next = parsePrefs({ ...prefs, projects: {
        ...prefs.projects, repoHosts: prefs.projects?.repoHosts ?? readUiPreferences().projects.repoHosts,
      } });
      db.transaction(() => {
        db.prepare(
          "INSERT INTO preferences (key, data) VALUES ('ui', ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
        ).run(JSON.stringify(next));
        if (items) {
          db.prepare("DELETE FROM item_styles").run();
          for (const [key, style] of Object.entries(parseItemStyles(items)))
            db.prepare("INSERT INTO item_styles (key, data) VALUES (?, ?)").run(
              key,
              JSON.stringify(style),
            );
        }
      })();
      repoHosting.sync();
      prefsChanged();
      changed();
      return { ok: true as const };
    },
    item_style_save: ({ key, style }) => {
      const existingNotifications = readStoredItemStyles()[key]?.notifications;
      const merged =
        style === null
          ? existingNotifications
            ? { notifications: existingNotifications }
            : null
          : style.notifications === undefined && existingNotifications
            ? { ...style, notifications: existingNotifications }
            : style;
      const clean = merged ? parseItemStyles({ [key]: merged })[key] : undefined;
      if (clean)
        db.prepare(
          "INSERT INTO item_styles (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
        ).run(key, JSON.stringify(clean));
      else db.prepare("DELETE FROM item_styles WHERE key=?").run(key);
      prefsChanged();
      return { ok: true as const };
    },
    folder_notifications_set: async ({ projectId, folderId, level }) => {
      if (folderId !== null) {
        const folder = folders().find((f) => f.id === folderId);
        if (!folder || folder.projectId !== projectId) {
          throw userError("srv_section_not_found");
        }
      }
      const key = folderId === null ? projectKey(projectId) : folderKey(folderId);
      const current = readStoredItemStyles()[key] ?? {};
      const next = {
        ...current,
        notifications: level === "inherit" ? undefined : level,
      };
      const clean = parseItemStyles({ [key]: next })[key];
      if (clean) {
        db.prepare(
          "INSERT INTO item_styles (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
        ).run(key, JSON.stringify(clean));
      } else {
        db.prepare("DELETE FROM item_styles WHERE key=?").run(key);
      }
      prefsChanged();
      const result = await folderNotifications.syncTarget({
        projectId,
        folderId,
      });
      return { ok: true as const, ...result };
    },
    project_group_create: ({ name,parentId }) => {
      const created = projectGroupsRepo.createGroup(name,parentId);
      changed();
      return created;
    },
    project_group_rename: async ({ groupId, name,parentId }) => {
      const key=projectGroupKey(groupId);
      const before=notificationStyles()[key]?.notifications;
      projectGroupsRepo.renameGroup(groupId, name,parentId);
      if(before!==notificationStyles()[key]?.notifications) await folderNotifications.syncProjectGroup(groupId).catch(()=>{});
      changed();
      return { ok: true as const };
    },
    project_group_delete: async ({ groupId }) => {
      const hadNotificationRule =
        notificationStyles()[projectGroupKey(groupId)]?.notifications !==
        undefined;
      const affectedProjects = projectGroupsRepo.deleteGroup(groupId);
      prefsChanged();
      changed();
      if (hadNotificationRule && affectedProjects.length > 0) {
        await folderNotifications
          .syncProjectGroup(groupId, affectedProjects)
          .catch(() => {});
      }
      return { ok: true as const };
    },
    project_group_assign: async ({ projectId, groupId, order }) => {
      if (order) {
        if (!order.includes(projectId)) throw userError("srv_reorder_projects");
        await validateProjectOrder(order, true);
      }
      const prevGroupId = db.transaction(() => {
        const previous = projectGroupsRepo.assignProject(projectId, groupId);
        if (order) writeProjectOrder(order);
        return previous;
      })();
      if (order) remoteChanged();
      else changed();
      if (prevGroupId !== groupId) {
        const stored = notificationStyles();
        const prevRule = prevGroupId
          ? stored[projectGroupKey(prevGroupId)]?.notifications
          : undefined;
        const nextRule = groupId
          ? stored[projectGroupKey(groupId)]?.notifications
          : undefined;
        if (
          prevRule !== nextRule &&
          stored[projectKey(projectId)]?.notifications === undefined
        ) {
          await folderNotifications
            .syncTarget({ projectId, folderId: null })
            .catch(() => {});
        }
      }
      return { ok: true as const };
    },
    project_group_reorder: async ({ ids, move }) => {
      const key = move && projectGroupKey(move.groupId);
      const before = key ? notificationStyles()[key]?.notifications : undefined;
      projectGroupsRepo.reorderGroups(ids, move);
      changed();
      if (move && key && before !== notificationStyles()[key]?.notifications) {
        await folderNotifications.syncProjectGroup(move.groupId).catch(() => {});
      }
      return { ok: true as const };
    },
    project_group_notifications_set: async ({ groupId, level }) => {
      if (!projectGroupsRepo.getGroup(groupId)) {
        throw userError("srv_project_group_not_found");
      }
      const key = projectGroupKey(groupId);
      const current = readStoredItemStyles()[key] ?? {};
      const next = {
        ...current,
        notifications: level === "inherit" ? undefined : level,
      };
      const clean = parseItemStyles({ [key]: next })[key];
      if (clean) {
        db.prepare(
          "INSERT INTO item_styles (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
        ).run(key, JSON.stringify(clean));
      } else {
        db.prepare("DELETE FROM item_styles WHERE key=?").run(key);
      }
      prefsChanged();
      const result = await folderNotifications.syncProjectGroup(groupId);
      return { ok: true as const, ...result };
    },
    move_links_list: (input) => cleanMoves.listLinks(input),
    move_migrate_chats: (input) => cleanMoves.migrateChats(input),
    move_unlink_symlink: (input) => cleanMoves.unlinkSymlink(input),
    backup_export: () => ({
      kind: BACKUP_KIND,
      version: BACKUP_VERSION,
      exportedAt: Date.now(),
      pluginVersion,
      settings: {},
      tables: exportTables(db),
    }),
    backup_import: ({ backup, mode }) => {
      const projectsBeforeImport = folderNotifications.configuredProjectIds();
      const parsed = parseBackup(backup);
      const counts = importTables(db, parsed.tables, mode ?? "replace");
      repoHosting.sync();
      const agentsRow = db
        .prepare("SELECT data FROM preferences WHERE key='agents'")
        .get() as { data: string } | undefined;
      shared = agentsRow
        ? parseAgents(safeJson(agentsRow.data))
        : agentsDefaults;
      const giRow = db
        .prepare("SELECT data FROM preferences WHERE key='gitignore'")
        .get() as { data: string } | undefined;
      currentGitignoreConfig = giRow
        ? parseGitignoreConfig(safeJson(giRow.data))
        : defaultGitignoreConfig;
      remoteChanged();
      prefsChanged();
      flagsChanged();
      void folderNotifications
        .syncAllConfigured(projectsBeforeImport)
        .catch(() => {});
      return Object.keys(parsed.settings).length > 0
        ? { ...counts, settingsNotRestored: true }
        : counts;
    },
    cache_keepalive_get: () => {
      return currentKeepaliveConfig;
    },
    cache_keepalive_save: (config) => {
      currentKeepaliveConfig = parseCacheKeepaliveConfig(config);
      db.prepare(
        "INSERT INTO preferences (key, data) VALUES ('cache_keepalive', ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(JSON.stringify(currentKeepaliveConfig));
      return currentKeepaliveConfig;
    },
    auto_archive_get: () => currentAutoArchiveConfig,
    auto_archive_save: (config) => {
      currentAutoArchiveConfig = parseAutoArchiveConfig(config);
      db.prepare(
        "INSERT INTO preferences (key, data) VALUES ('auto_archive', ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(JSON.stringify(currentAutoArchiveConfig));
      return currentAutoArchiveConfig;
    },
    auto_archive_run: async () => ({ archived: await autoArchive.sweep() }),
    gitignore_get: () => currentGitignoreConfig,
    gitignore_save: (config) => {
      currentGitignoreConfig = parseGitignoreConfig(config);
      db.prepare(
        "INSERT INTO preferences (key, data) VALUES ('gitignore', ?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(JSON.stringify(currentGitignoreConfig));
      return currentGitignoreConfig;
    },
    gitignore_apply_all: async () => {
      const seen = new Set<string>();
      const targets: { hostId: string; path: string }[] = [];
      if (currentGitignoreConfig.createOnProject) {
        const projects = await bb.sdk.projects.list();
        for (const p of projects) {
          for (const s of p.sources) {
            if (s.type !== "local_path" || !s.hostId || !s.path) continue;
            const key = `${s.hostId}:${s.path}`;
            if (seen.has(key)) continue;
            seen.add(key);
            targets.push({ hostId: s.hostId, path: s.path });
          }
        }
      }
      if (currentGitignoreConfig.createOnSection) {
        for (const f of folders()) {
          if (f.kind === "group" || !f.hostId || !f.path) continue;
          const key = `${f.hostId}:${f.path}`;
          if (seen.has(key)) continue;
          seen.add(key);
          targets.push({ hostId: f.hostId, path: f.path });
        }
      }
      const connected = new Set(
        (await bb.sdk.hosts.list())
          .filter((h) => h.status === "connected")
          .map((h) => h.id),
      );
      let updated = 0;
      let unchanged = 0;
      let skipped = 0;
      let failed = 0;
      let firstError: string | undefined;
      for (const tDir of targets) {
        if (!connected.has(tDir.hostId)) {
          skipped++;
          continue;
        }
        try {
          const outcome = await writeGitignoreIfNeeded(
            tDir,
            currentGitignoreConfig.mergeExisting,
            currentGitignoreConfig.template,
          );
          if (outcome === "updated") updated++;
          else if (outcome === "unchanged") unchanged++;
          else skipped++;
        } catch (e) {
          failed++;
          if (!firstError)
            firstError = e instanceof Error ? e.message : String(e);
        }
      }
      return {
        updated,
        unchanged,
        skipped,
        failed,
        ...(firstError ? { error: firstError } : {}),
      };
    },
  };
  bb.rpc.register(rpcContract, handlers);
  // Crashes in the plugin's browser surfaces, so they can be read from the log.
  const reportClientError = createClientErrorReporter((m) => bb.log.error(m));
  bb.rpc.register(clientErrorRpc, {
    client_error_report: (input) => reportClientError(input),
  });
  threadContextUsage.registerWatchers();
  // Read-only section tree for other plugins (Lane Pilot scopes its settings by section).
  bb.rpc.register(
    sectionsContract,
    {
      sections_list: ({ projectId }) => ({
        sections: folders()
          .filter((f) => !projectId || f.projectId === projectId)
          .map((f) => ({
            id: f.id,
            projectId: f.projectId,
            parentId: f.parentId,
            name: f.name,
            path: f.path,
            hostId: f.hostId,
            kind: f.kind ?? "folder",
            paths: withPaths(f).paths ?? [],
          })),
      }),
    },
    {
      experimental_discoverable: true,
      experimental_description:
        "Project sections with their folders, for plugins that work per section.",
    },
  );
  bb.agents.configure((ctx) => agentConfiguration(ctx));
  const persistPendingExport = (threadId: string) => {
    db.prepare("INSERT OR IGNORE INTO pending_exports (threadId) VALUES (?)").run(
      threadId,
    );
  };
  const historyExport = createHistoryExportModule({
    bb,
    db,
    isExportEnabled: () => true,
    isExportable: (threadId) => !archives.blocked(threadId),
    hasExportDestination: async (thread) => {
      if (threadMoves.blocked(thread.id) || moves.busy(thread.projectId)) throw userError("srv_export_waiting");
      return (await exportFolder(thread, true)) !== null;
    },
    getDeletedSnapshot: (threadId, projectId) =>
      readThreadSnapshot(threadId, projectId),
    persistFinalExport: persistPendingExport,
    enqueueFinalExport: (threadId) =>
      exportQueue.enqueue(threadId, { urgent: true }),
  });
  const isThreadGoneForExport = (error: unknown): boolean => {
    if (isThreadNotFoundError(error)) return true;
    const err = error as { status?: unknown; code?: unknown };
    return (
      err?.status === 409 &&
      err?.code === "thread_being_purged"
    );
  };
  const exportQueue = makeExportQueue({
    async run(threadId) {
      const exportStartedAt = Date.now();
      try {
        if (archives.blocked(threadId)) return;
        await threadMoves.finish(threadId);
        let result: {
          path: string;
          hostId?: string;
          sectionRoot?: string;
          deletedAt?: number | null;
          updatedAt?: number | null;
        };
        try {
          result = await sync(threadId, true);
        } catch (error) {
          if (
            !isThreadNotFoundError(error) ||
            !historyExport.shouldExportNative(threadId)
          ) {
            throw error;
          }
          // On BB 0.51–0.52, GET /threads/:id and /timeline return 404 after soft
          // deletion while threads.experimental_export still reads the thread.
          const snapshot = readThreadSnapshot(threadId);
          const f = await exportFolder(
            snapshot ?? { id: threadId, projectId: "", environmentId: null },
            true,
          );
          if (!f) {
            const noWorkspace =
              !snapshot ||
              (snapshot.environmentId === null &&
                threadEnvironmentIds(snapshot).length === 0);
            throw userError(
              noWorkspace ? "srv_chat_no_workspace" : "srv_chat_not_in_tree",
            );
          }
          result = {
            path: joinRemote(f.path, ".bb/chats", threadId),
            hostId: f.hostId,
            sectionRoot: f.path,
            deletedAt: snapshot?.deletedAt ?? null,
            updatedAt: snapshot?.updatedAt ?? null,
          };
        }
        if (!result.path)
          throw userError("srv_export_waiting");
        if (historyExport.shouldExportNative(threadId)) {
          if (!result.hostId || !result.sectionRoot) {
            throw userError("srv_export_waiting");
          }
          let nativeResult: Awaited<ReturnType<typeof historyExport.exportNative>>;
          try {
            nativeResult = await historyExport.exportNative({
              threadId,
              hostId: result.hostId,
              directory: result.path,
              rootDirectory: result.sectionRoot,
            });
          } catch (nativeError) {
            if (isThreadGoneForExport(nativeError)) {
              historyExport.onExportDone(threadId, {
                exportStartedAt,
                deletedAt: result.deletedAt ?? null,
                updatedAt: result.updatedAt ?? null,
              });
              return;
            }
            throw nativeError;
          }
          if (!nativeResult.exported) {
            throw userError("srv_export_waiting");
          }
          historyExport.onExportDone(threadId, {
            exportStartedAt,
            deletedAt: result.deletedAt ?? null,
            updatedAt: result.updatedAt ?? null,
          });
        }
        changed();
      } catch (error) {
        if (isNonExportableError(error)) {
          if (historyExport.store.get(threadId)?.doneAt === null) {
            historyExport.store.clearNativePending(threadId);
            bb.log.debug(`Chat export ${threadId}: no destination; parked until delete-finalize confirms`);
            return;
          }
          if (historyExport.shouldExportNative(threadId)) {
            historyExport.store.clearNativePending(threadId);
            bb.log.debug(`Chat export ${threadId}: no destination; cleared pending native export`);
            return;
          }
          return;
        }
        historyExport.onExportFailed(threadId, error);
        throw error;
      }
    },
    settled(threadId) {
      db.prepare("DELETE FROM pending_exports WHERE threadId=?").run(threadId);
    },
    failed(threadId, error) {
      bb.log.debug(`Chat export ${threadId}: ${String(error)}`);
    },
  });
  bb.onDispose(() => exportQueue.stop());
  const recoveredExports = db
    .prepare(
      `SELECT threadId, MAX(urgent) AS urgent FROM (
         SELECT threadId, 0 AS urgent FROM pending_exports
         UNION ALL
         SELECT threadId, 1 AS urgent FROM pending_native_exports
         UNION ALL
         SELECT threadId, 1 AS urgent FROM delete_finalize_state WHERE doneAt IS NULL
       )
       GROUP BY threadId`,
    )
    .all() as { threadId: string; urgent: number }[];
  for (const row of recoveredExports) {
    if (row.urgent) persistPendingExport(row.threadId);
    exportQueue.enqueue(row.threadId, row.urgent ? { urgent: true } : undefined);
  }
  bb.events.on("thread.idle", ({ thread }) => {
    rememberThreadSnapshot(thread);
    historyExport.clearCompletedFinalize(thread.id);
    enqueueExport(thread.id);
  });
  bb.events.on("thread.archived", ({ thread }) => {
    rememberThreadSnapshot(thread);
    if (archives.blocked(thread.id)) return;
    db.transaction(() => {
      historyExport.clearCompletedFinalize(thread.id);
      historyExport.markNeedsNativeExport(thread.id);
      persistPendingExport(thread.id);
    })();
    exportQueue.enqueue(thread.id, { urgent: true });
  });
  bb.events.on("thread.created", ({ thread }) => {
    rememberThreadSnapshot(thread);
    historyExport.resetFinalize(thread.id);
    enqueueExport(thread.id);
    const observed = thread.environmentId
      ? listCache
          .observeEnvironment(thread.environmentId)
          .then((added) => {
            if (added) invalidate(["tree"]);
          })
          .catch(() => {})
      : Promise.resolve();
    if (!thread.sectionId) {
      void naturalPlace(thread.id)
        .then((folderId) =>
          folderId
            ? bbSectionSync.mirrorThreadPlace({
                threadId: thread.id,
                projectId: thread.projectId,
                folderId,
              })
            : undefined,
        )
        .catch(() => {});
    } else {
      // Wait for the new thread's environment binding to enter the cache before
      // running native section sync so a folder-backed chat is never misfiled.
      void observed.finally(() => {
        listCache.scheduleSectionSync(true);
      });
    }
    void folderNotifications.syncThread(thread).catch(() => {});
  });
  bb.events.on("thread.active", ({ thread }) => {
    rememberThreadSnapshot(thread);
    historyExport.resetFinalize(thread.id);
    if (
      thread.environmentId &&
      !listCache.hasReadyEnvironment(thread.environmentId)
    ) {
      void listCache
        .observeEnvironment(thread.environmentId)
        .then((added) => {
          if (added) invalidate(["tree"]);
        })
        .catch(() => {});
    } else {
      listCache.maybeRefreshInBackground();
    }
  });
  bb.events.on("thread.deleted", ({ thread }) => {
    if (sidebarPlaces.clear(thread.id)) changed();
    rememberThreadSnapshot(thread);
    historyExport.clearCompletedFinalize(thread.id);
    folderNotifications.cleanupThread(thread.id);
    threadFlags.removeForThread(thread.id);
  });
  bb.events.on("experimental_environment.removed", () => {
    listCache.markRemoteDirty();
    invalidate(["tree"]);
  });
  bb.events.on("experimental_host.deleted", () => {
    listCache.markRemoteDirty();
    invalidate(["tree", "machines"]);
  });
  function enqueueExport(threadId: string, urgent = false) {
    persistPendingExport(threadId);
    exportQueue.enqueue(threadId, urgent ? { urgent: true } : undefined);
  }
  /**
   * A place to run, offered to BB's own New thread screen. Without it the
   * native composer knows projects only: it has a project picker and no idea
   * that a project is a tree of folders, so a chat started there lands in the
   * project root. With it, "Project section" appears in the environment picker
   * and the plugin renders the section tree beside it.
   *
   * The folder belongs to the project, never to the environment: `ownsPath`
   * stays false so retiring a chat's environment never touches a section.
   */
  registerSectionEnvironmentProvider({
    bb,
    folders,
    isGroup,
    bindFolder,
    canonicalPath,
    projectMoving: (projectId) =>
      moves.busy(projectId) || sectionMoves.busyProject(projectId),
    projectArchiving: (projectId) =>
      archives
        .list()
        .some(
          (entry) =>
            entry.folder.projectId === projectId && entry.state !== "archived",
        ),
    sectionArchiving: (hostId, folderPath) => archives.moving(hostId, folderPath),
  });
  const resolveCliPath = (file: string, cwd?: string) =>
    isAbsoluteRemote(file) ? file : resolveRemote(cwd ?? process.cwd(), file);
  const isBackupRestoreArg = (
    file: string | undefined,
    raw: string[],
    cwd?: string,
  ) => {
    if (raw.includes("--merge")) return true;
    if (!file) return false;
    if (file.endsWith(".json") || file.includes("/") || file.includes("\\"))
      return true;
    try {
      const dest = resolveCliPath(file, cwd);
      if (!existsSync(dest)) return false;
      const data = JSON.parse(readFileSync(dest, "utf8")) as {
        kind?: string;
      };
      return data.kind === BACKUP_KIND;
    } catch {
      return false;
    }
  };
  bb.cli.register({
    name: "project-folders",
    summary: "Project sections and chat history",
    commands: [
      {
        name: "place-chat",
        summary: "List a chat under a section, leaving its folder alone",
        usage:
          "bb project-folders place-chat <thread-id> <project-id> <folder-id-or-dash>",
      },
      {
        name: "unplace-chat",
        summary: "List a chat under the folder it works in again",
        usage: "bb project-folders unplace-chat <thread-id>",
      },
      {
        name: "move-chat",
        summary:
          "Move an idle chat and its dedicated storage (needs the core directory-update API)",
        usage:
          "bb project-folders move-chat <thread-id> <project-id> <folder-id-or-dash> <host-id>",
      },
      {
        name: "move-section",
        summary: "Move a section to a new path, or re-link a renamed folder",
        usage: "bb project-folders move-section <folder-id> <absolute-path>",
      },
      {
        name: "archives",
        summary: "List section archives",
        usage: "bb project-folders archives",
      },
      {
        name: "archive",
        summary: "Move a section into its project archive",
        usage: "bb project-folders archive <folder-id>",
      },
      {
        name: "restore",
        summary:
          "Restore a section from the archive, or plugin data from a backup file",
        usage:
          "bb project-folders restore <archive-id|file> [--merge]",
      },
      {
        name: "backup",
        summary: "Export all plugin data to a JSON backup",
        usage: "bb project-folders backup [--out file]",
      },
      {
        name: "list",
        summary: "List sections and project roots (optionally for one project)",
        usage: "bb project-folders list [--project <project-id>]",
      },
      {
        name: "create",
        usage:
          "bb project-folders create <project-id> <parent-id-or-dash> <name> <relative-path> [host-id]",
        summary: "Create a section in a project or parent section",
      },
      {
        name: "rename",
        summary: "Rename a section or group in the tree",
        usage: "bb project-folders rename <folder-id> <name>",
      },
      {
        name: "group-create",
        summary: "Create a folderless group in a project or parent section/group",
        usage:
          "bb project-folders group-create <project-id> <parent-id-or-dash> <name> [host-id]",
      },
      {
        name: "group-delete",
        summary: "Delete an empty group from the tree",
        usage: "bb project-folders group-delete <folder-id>",
      },
      {
        name: "reparent",
        summary: "Move a section or group under another parent in the tree",
        usage: "bb project-folders reparent <folder-id> <parent-id-or-dash>",
      },
      {
        name: "copy-add",
        summary: "Add a project working copy on another device",
        usage: "bb project-folders copy-add <project-id> <host-id> <path>",
      },
      {
        name: "copy-remove",
        summary: "Remove the project working copy on a device",
        usage: "bb project-folders copy-remove <project-id> <host-id>",
      },
      {
        name: "path-set",
        summary: "Set a section folder on a device",
        usage: "bb project-folders path-set <folder-id> <host-id> <path>",
      },
      {
        name: "path-remove",
        summary: "Remove a section folder from a device",
        usage: "bb project-folders path-remove <folder-id> <host-id>",
      },
      {
        name: "home-set",
        summary: "Make a section's device folder its home copy",
        usage: "bb project-folders home-set <folder-id> <host-id>",
      },
      {
        name: "forget",
        summary: "Compatibility alias for archiving a section",
        usage: "bb project-folders forget <folder-id>",
      },
      {
        name: "remove-section",
        summary:
          "Remove a section: archive, unbind from the tree, or delete files and chats",
        usage:
          "bb project-folders remove-section <folder-id> archive|unbind|purge",
      },
      {
        name: "delete-project",
        summary: "Remove a project from BB; keep files or move them to archive",
        usage: "bb project-folders delete-project <project-id> keep|archive",
      },
      {
        name: "rules",
        summary:
          "Read, set, or apply the AGENTS.md rules of projects and sections",
        usage:
          "bb project-folders rules show|set <project-id> <folder-id-or-dash> [--mode default|custom|own-file] [--template TEXT|--template-file PATH] [--sections-template TEXT|--sections-template-file PATH] [--custom TEXT|--custom-file PATH] [--startup TEXT] [--host HOST_ID] | bb project-folders rules apply",
      },
      {
        name: "sync",
        usage: "bb project-folders sync <thread-id>",
        summary: "Export chat history: sync <thread-id>",
      },
    ],
    async run(argv, ctx) {
      try {
        const flag = (name: string) => {
          const at = argv.indexOf(`--${name}`);
          return at === -1 ? undefined : argv[at + 1];
        };
        const args = argv.filter(
          (a, i) =>
            a !== "--json" &&
            a !== "--merge" &&
            a !== "--out" &&
            argv[i - 1] !== "--out" &&
            a !== "--project" &&
            argv[i - 1] !== "--project",
        );
        let value: unknown;
        if (args[0] === "place-chat") {
          value = await handlers.thread_place({
            threadId: args[1] ?? "",
            projectId: args[2] ?? "",
            folderId: args[3] === "-" ? null : (args[3] ?? ""),
          });
        } else if (args[0] === "unplace-chat") {
          value = await handlers.thread_place_clear({
            threadId: args[1] ?? "",
          });
        } else if (args[0] === "move-chat") {
          const input = targetSchema
            .extend({ threadId: z.string().min(1) })
            .parse({
              threadId: args[1],
              projectId: args[2],
              folderId: args[3] === "-" ? null : args[3],
              hostId: args[4],
            });
          value = await handlers.thread_move(input);
        } else if (args[0] === "move-section") {
          const leaveSymlink = !argv.includes("--no-symlink");
          value = await handlers.section_move(
            z
              .object({
                folderId: z.string().min(1),
                destination: z.string().min(1),
                leaveSymlink: z.boolean().optional(),
              })
              .parse({
                folderId: args[1],
                destination: args[2],
                ...(leaveSymlink ? {} : { leaveSymlink: false }),
              }),
          );
        } else if (args[0] === "list") {
          const hasProjectFlag = argv.includes("--project");
          const rawProject = flag("project");
          const projectId = hasProjectFlag
            ? z
                .string()
                .min(1)
                .refine((v) => !v.startsWith("--"), "Project ID is required")
                .parse(rawProject)
            : undefined;
          const allRoots = await roots();
          const allEnvs = await listAll((p) => bb.sdk.environments.list(p));
          const cliBindings: Record<string, string> = {};
          for (const e of allEnvs) {
            const ownRoots = allRoots.filter(
              (r) => r.projectId === e.projectId && r.hostId === e.hostId,
            );
            const bound = sectionForEnvironment(
              e.hostId,
              e.path ?? "",
              e.projectId,
              ownRoots.map((r) => r.path),
              e.additionalPaths,
            );
            if (bound) cliBindings[e.id] = bound.id;
          }
          const synced = await bbSectionSync.sync({
            projectRoots: allRoots,
            bindings: cliBindings,
          });
          if (synced) changed();
          const allFolders = folders();
          value = projectId
            ? {
                folders: allFolders.filter((f) => f.projectId === projectId),
                roots: allRoots.filter((r) => r.projectId === projectId),
              }
            : { folders: allFolders, roots: allRoots };
        } else if (args[0] === "create")
          value = await create(
            createSchema.parse({
              projectId: args[1],
              folderId: args[2] === "-" ? null : args[2],
              name: args[3],
              relativePath: args[4],
              hostId: args[5],
            }),
          );
        else if (args[0] === "rename") {
          const folderId = z.string().min(1).parse(args[1]);
          const name = z.string().trim().min(1).max(120).parse(args[2]);
          const f = folders().find((x) => x.id === folderId);
          if (!f) throw userError("srv_section_not_found");
          value = await handlers.rename({
            projectId: f.projectId,
            folderId: f.id,
            name,
          });
        } else if (args[0] === "group-create") {
          value = await handlers.group_create(
            targetSchema
              .extend({ name: z.string().trim().min(1).max(120) })
              .parse({
                projectId: args[1],
                folderId: args[2] === "-" ? null : args[2],
                name: args[3],
                hostId: args[4],
              }),
          );
        } else if (args[0] === "group-delete") {
          value = handlers.group_delete(
            z.object({ folderId: z.string().min(1) }).parse({
              folderId: args[1],
            }),
          );
        } else if (args[0] === "project-group-create") {
          value = handlers.project_group_create(
            z.object({ name: z.string().trim().min(1).max(120) }).parse({
              name: args[1],
            }),
          );
        } else if (args[0] === "project-group-rename") {
          value = await handlers.project_group_rename(
            z
              .object({
                groupId: z.string().min(1),
                name: z.string().trim().min(1).max(120),
              })
              .parse({ groupId: args[1], name: args[2] }),
          );
        } else if (args[0] === "project-group-delete") {
          value = await handlers.project_group_delete(
            z.object({ groupId: z.string().min(1) }).parse({
              groupId: args[1],
            }),
          );
        } else if (args[0] === "project-group-assign") {
          value = await handlers.project_group_assign(
            z
              .object({
                projectId: z.string().min(1),
                groupId: z.string().min(1).nullable(),
              })
              .parse({
                projectId: args[1],
                groupId: args[2] === "-" ? null : args[2],
              }),
          );
        } else if (args[0] === "reparent") {
          value = await handlers.section_reparent(
            z
              .object({
                folderId: z.string().min(1),
                parentId: z.string().min(1).nullable(),
              })
              .parse({
                folderId: args[1],
                parentId: args[2] === "-" ? null : args[2],
              }),
          );
        } else if (args[0] === "copy-add")
          value = await handlers.copy_add(
            z
              .object({
                projectId: z.string().min(1),
                hostId: z.string().min(1),
                path: z.string().min(1),
              })
              .parse({ projectId: args[1], hostId: args[2], path: args[3] }),
          );
        else if (args[0] === "copy-remove")
          value = await handlers.copy_remove(
            z
              .object({
                projectId: z.string().min(1),
                hostId: z.string().min(1),
              })
              .parse({ projectId: args[1], hostId: args[2] }),
          );
        else if (args[0] === "path-set")
          value = await handlers.section_path_set(
            z
              .object({
                folderId: z.string().min(1),
                hostId: z.string().min(1),
                path: z.string().min(1),
              })
              .parse({ folderId: args[1], hostId: args[2], path: args[3] }),
          );
        else if (args[0] === "path-remove")
          value = await handlers.section_path_remove(
            z
              .object({
                folderId: z.string().min(1),
                hostId: z.string().min(1),
              })
              .parse({ folderId: args[1], hostId: args[2] }),
          );
        else if (args[0] === "home-set")
          value = await handlers.section_home_set(
            z
              .object({
                folderId: z.string().min(1),
                hostId: z.string().min(1),
              })
              .parse({ folderId: args[1], hostId: args[2] }),
          );
        else if (args[0] === "forget" || args[0] === "archive") {
          if (threadMoves.any())
            throw userError("srv_finish_chat_moves");
          value = await archives.archive(z.string().min(1).parse(args[1]));
        } else if (args[0] === "remove-section") {
          value = await handlers.section_remove({
            folderId: z.string().min(1).parse(args[1]),
            mode: z.enum(sectionRemoveMode).parse(args[2]),
          });
        } else if (args[0] === "restore") {
          const target = z.string().min(1).parse(args[1]);
          if (isBackupRestoreArg(target, argv, ctx.cwd)) {
            const dest = resolveCliPath(target, ctx.cwd);
            value = handlers.backup_import({
              backup: JSON.parse(readFileSync(dest, "utf8")),
              mode: argv.includes("--merge") ? "merge" : "replace",
            });
          } else value = await archives.restore(target);
        } else if (args[0] === "backup") {
          const payload = handlers.backup_export(null);
          const outAt = argv.indexOf("--out");
          const out = outAt === -1 ? undefined : argv[outAt + 1];
          if (out) {
            const dest = resolveCliPath(out, ctx.cwd);
            writeFileSync(dest, JSON.stringify(payload, null, 2));
            value = { path: dest };
          } else value = payload;
        } else if (args[0] === "archives") {
          value = archives.list();
        } else if (args[0] === "delete-project") {
          value = await deleteProject(bb, projectDeleteDeps, {
            projectId: z.string().min(1).parse(args[1]),
            files: z.enum(["keep", "archive"]).parse(args[2]),
          });
        } else if (args[0] === "rules") {
          if (args[1] === "apply") {
            value = await handlers.agents_apply(null);
          } else {
            /**
             * The same two steps the card takes: read what this place has, then
             * save the whole set. Writing rules by editing AGENTS.md by hand
             * leaves the plugin's own record on "Default", so the card keeps
             * offering the shared template and the next Apply overwrites the
             * text — this command is how an agent sets rules for real.
             */
            const text = async (
              name: string,
              hostId: string,
              root: string,
            ): Promise<string | undefined> => {
              const inline = flag(name);
              if (inline !== undefined) return inline;
              const file = flag(`${name}-file`);
              if (file === undefined) return undefined;
              const raw: unknown = await bb.sdk.files.read({
                hostId,
                path: file,
                rootPath: root,
              });
              return typeof raw === "string"
                ? raw
                : ((raw as { content?: string } | undefined)?.content ??
                    undefined);
            };
            const sub = args[1] === "set" ? "set" : "show";
            const at = {
              projectId: z.string().min(1).parse(args[2]),
              folderId: args[3] === "-" || !args[3] ? null : args[3],
              ...(flag("host") ? { hostId: flag("host") } : {}),
            };
            const place = await target(at);
            if (sub === "show") value = await handlers.rules_read(at);
            else {
              const current = await handlers.rules_read(at);
              const modes = {
                default: "inherit",
                inherit: "inherit",
                custom: "custom",
                "own-file": "manual",
                manual: "manual",
              } as const;
              const asked = flag("mode");
              const mode = asked
                ? (modes[asked as keyof typeof modes] ??
                  (() => {
                    throw userError("srv_mode_invalid");
                  })())
                : current.mode;
              const template = await text("template", place.hostId, place.path);
              const sections = await text(
                "sections-template",
                place.hostId,
                place.path,
              );
              const custom = await text("custom", place.hostId, place.path);
              await handlers.rules_settings_save({
                projectId: at.projectId,
                folderId: at.folderId,
                mode,
                // A project keeps two templates: its own and the one its new
                // sections start from.
                sectionTemplate:
                  (at.folderId ? template : sections) ?? current.template,
                projectTemplate:
                  (at.folderId ? undefined : template) ??
                  current.projectTemplate,
                custom: custom ?? current.custom,
                customTarget: (flag("target") ??
                  current.customTarget) as typeof current.customTarget,
                startup: flag("startup") ?? current.startup,
              });
              value = await handlers.rules_read(at);
            }
          }
        } else if (args[0] === "sync")
          value = await sync(z.string().min(1).parse(args[1]));
        else
          return {
            exitCode: 0,
            stdout:
              "bb project-folders list [--project <project-id>] | create <project-id> <parent-id-or-dash> <name> <relative-path> [host-id] | rename <folder-id> <name> | group-create <project-id> <parent-id-or-dash> <name> [host-id] | group-delete <folder-id> | reparent <folder-id> <parent-id-or-dash> | rules show|set <project-id> <folder-id-or-dash> [flags] | rules apply | sync <thread-id> | archives | archive <folder-id> | restore <archive-id|file> [--merge] | backup [--out file] | place-chat <thread-id> <project-id> <folder-id-or-dash> | unplace-chat <thread-id> | move-section <folder-id> <absolute-path> | remove-section <folder-id> archive|unbind|purge | delete-project <project-id> keep|archive",
          };
        return { exitCode: 0, stdout: JSON.stringify(value, null, 2) };
      } catch (e) {
        return { exitCode: 1, stderr: String(e) };
      }
    },
  });
}
