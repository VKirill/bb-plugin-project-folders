import { messageTimeSchema } from "./src/contracts/message-time";
import { z } from "zod";
import { clientUserError } from "./user-error-parse";
import { TREE_DEFAULT_INDENT } from "./tree-layout";
import {
  defaultRepoHosts,
  repoHostsSchema,
  type RepoHost,
} from "./src/modules/repo-hosting/models/hosting";

/** Version of the tree geometry stored with the indent (`view.treeGeometry`). */
const TREE_GEOMETRY = 2;
/** The default indent before tree geometry 2. */
const LEGACY_DEFAULT_INDENT = 8;

/**
 * Plugin preferences shared by every device: the chat list, the tree view and
 * the appearance of projects and sections. Stored on the BB server, so the
 * sidebar, the management page and the BB settings page show the same values.
 */
export const CHAT_SORTS = ["activity", "title", "created"] as const;
export type ChatSort = (typeof CHAT_SORTS)[number];
export const COLOR_TOKENS = [
  "gray",
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "cyan",
  "blue",
  "indigo",
  "violet",
  "pink",
  "rose",
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];
/** Medium lightness reads on both light and dark themes. */
const COLOR_VALUES: Record<ColorToken, string> = {
  gray: "oklch(0.6 0.02 260)",
  red: "oklch(0.62 0.2 27)",
  orange: "oklch(0.68 0.17 50)",
  amber: "oklch(0.75 0.15 80)",
  green: "oklch(0.66 0.16 145)",
  teal: "oklch(0.66 0.11 185)",
  cyan: "oklch(0.7 0.12 215)",
  blue: "oklch(0.62 0.16 255)",
  indigo: "oklch(0.58 0.17 275)",
  violet: "oklch(0.6 0.18 300)",
  pink: "oklch(0.66 0.2 350)",
  rose: "oklch(0.64 0.2 10)",
};
export const FILLS = ["none", "badge", "stripe", "row"] as const;
export type Fill = (typeof FILLS)[number];
export const NOTIFICATION_LEVELS = ["all", "input-only", "muted"] as const;
export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];
export type FolderNotificationChoice = "inherit" | NotificationLevel;
export const LEVELS = ["project", "level1", "level2", "level3"] as const;
export const ALL_LEVELS = ["machine", "project", "level1", "level2", "level3"] as const;
export type LevelKey = (typeof LEVELS)[number];
export type AppearanceLevelKey = (typeof ALL_LEVELS)[number];

const iconValue = z
  .string()
  .max(64)
  .regex(/^(icon:[A-Za-z0-9]{1,48}|emoji:.{1,16})$/u);
/** A plain pattern: RPC schemas travel as JSON Schema, where refinements are lost. */
const colorValue = z
  .string()
  .regex(new RegExp(`^(#[0-9a-fA-F]{6}|${COLOR_TOKENS.join("|")})$`));
export const styleSchema = z.object({
  icon: iconValue.optional(),
  color: colorValue.optional(),
  fill: z.enum(FILLS).optional(),
});
export type Style = z.infer<typeof styleSchema>;
export const itemStyleSchema = styleSchema.extend({
  /** Nested sections inherit this look unless they set their own. */
  cascade: z.boolean().optional(),
  sort: z.enum(CHAT_SORTS).optional(),
  chatOrder: z.array(z.string().min(1).max(200)).optional(),
  manualSections: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  /** Left out of the sidebar tree unless «Show hidden» is on; its chats and work go on. */
  hidden: z.boolean().optional(),
  /** Push-notification level inherited by descendant sections, groups, and chats. */
  notifications: z.enum(NOTIFICATION_LEVELS).optional(),
});
export type ItemStyle = z.infer<typeof itemStyleSchema>;
/** Plain patterns also validate at the RPC's JSON Schema boundary. */
export const startingFolderSchema = z
  .string()
  .max(4096)
  .regex(/^(?:|\/[^\x00-\x1f\x7f]*)(?![\s\S])/);
/**
 * A machine path can also start at a drive root or a named UNC share.
 * Keep the pattern portable to the browser and the RPC JSON Schema.
 */
export const machineStartingFolderSchema = z
  .string()
  .max(4096)
  .regex(/^(?:|\/[^\x00-\x1f\x7f]*|[A-Za-z]:[\\/][^<>:"|?*\x00-\x1f\x7f]*|\\\\(?!\.{1,2}[\\/])[^\\/<>:"|?*\x00-\x1f\x7f]+[\\/](?!\.{1,2}(?:[\\/]|$))[^\\/<>:"|?*\x00-\x1f\x7f]+(?:[\\/][^<>:"|?*\x00-\x1f\x7f]*)?)(?![\s\S])/);
const projectPrefsSchema = z.object({
  startingFolder: startingFolderSchema,
  /** Per-machine starting folder overrides; falls back to `startingFolder`. */
  startingFolders: z
    .record(z.string().max(200), machineStartingFolderSchema)
    .default({}),
  checkRepoVisibility: z.boolean().default(false),
  repoHosts: repoHostsSchema.default(defaultRepoHosts),
});
const defaultProjectPrefs = () => ({
  startingFolder: "",
  startingFolders: {} as Record<string, string>,
  checkRepoVisibility: false,
  repoHosts: defaultRepoHosts(),
});
export const prefsSchema = z.object({
  projects: projectPrefsSchema.default(defaultProjectPrefs),
  chatList: z.object({
    sort: z.enum(CHAT_SORTS),
    limit: z.number().int().min(1).max(100),
    sortSectionsByActivity: z.boolean(),
    autoCollapseInactive: z.boolean(),
    inactiveHours: z.number().min(0.25).max(720),
    inactiveUnit: z.enum(["hours", "days"]),
    hideIdleHours: z.number().min(0).max(720),
    /** Max visible sibling sections before folding behind «Show sections» (0 = all). */
    sectionLimit: z.number().int().min(0).max(100).default(0),
    /** Fold sections with no chat activity for more than N days (0 = off). */
    hideInactiveSectionDays: z.number().int().min(0).max(365).default(0),
    /** Minimum recent sections/groups kept visible per level when hiding by inactivity (0 = allow hiding all). */
    minVisibleSections: z.number().int().min(0).max(100).default(5),
    boldUnread: z.boolean(),
    threadDisplay: z.enum(["classic", "provider-status", "provider-status-icon"]),
    showRowMetadata: z.boolean().default(true),
  }),
  view: z.object({
    density: z.enum(["comfortable", "compact"]),
    indent: z.number().int().min(0).max(32),
    /**
     * Tree geometry the indent was saved for. Absent before 0.10.3, when the
     * default indent was 8; see `upgradeTreeGeometry`. Optional, so a tab still
     * running an older version can save; its saved 8 is upgraded again.
     */
    treeGeometry: z.number().int().min(1).optional(),
    nativeDraftSettings: z.boolean().optional(),
    /** Hidden projects and sections show up again, dimmed, with «Show» in their menu. */
    showHidden: z.boolean(),
    composePopup: z.boolean().optional(),
    /** Group sidebar projects under collapsible device (machine) headers. */
    groupByMachine: z.boolean().default(false),
    sharedFiles: z.boolean().optional(),
    /** Show a quick view switcher (Tree / Machines / Chats) below New project. */
    showViewSwitcher: z.boolean().default(false),
    messageTime: messageTimeSchema.optional(),
    /** Active sidebar view when the switcher is enabled ("tree" | "chats"). */
    sidebarMode: z.enum(["tree", "chats"]).default("tree"),
    /** Manual ordering of machine groups in the sidebar and management list. */
    machineOrder: z.array(z.string().max(200)).default([]),
  }),
  appearance: z.object({
    colorBy: z.enum(["level", "project", "machine"]),
    levels: z.object({
      machine: styleSchema.default({ icon: "icon:Zap", fill: "none" }),
      project: styleSchema,
      level1: styleSchema,
      level2: styleSchema,
      level3: styleSchema,
    }),
  }),
});
export const prefsSaveSchema = prefsSchema.extend({
  projects: projectPrefsSchema.extend({ repoHosts: repoHostsSchema.optional() }).optional(),
});
export type Prefs = z.infer<typeof prefsSchema>;
export type ItemStyles = Record<string, ItemStyle>;

export const defaultPrefs: Prefs = {
  projects: defaultProjectPrefs(),
  chatList: {
    sort: "activity",
    limit: 10,
    sortSectionsByActivity: true,
    autoCollapseInactive: true,
    inactiveHours: 2,
    inactiveUnit: "hours",
    hideIdleHours: 48,
    sectionLimit: 0,
    hideInactiveSectionDays: 0,
    minVisibleSections: 5,
    boldUnread: true,
    threadDisplay: "classic",
    showRowMetadata: true,
  },
  view: {
    density: "comfortable",
    indent: TREE_DEFAULT_INDENT,
    treeGeometry: TREE_GEOMETRY,
    showHidden: false,
    groupByMachine: false,
    showViewSwitcher: false,
    sidebarMode: "tree",
    machineOrder: [],
  },
  appearance: {
    colorBy: "level",
    levels: {
      machine: { icon: "icon:Zap", fill: "none" },
      project: { icon: "icon:Folder", fill: "none" },
      level1: { icon: "icon:Folder", fill: "none" },
      level2: { icon: "icon:Folder", fill: "none" },
      level3: { icon: "icon:Folder", fill: "none" },
    },
  },
};

export const PRESETS = ["standard", "mono", "levels", "projects"] as const;
export const MACHINE_PRESETS = [
  "standard",
  "mono",
  "levels",
  "projects",
  "machines",
] as const;
export type Preset = (typeof MACHINE_PRESETS)[number];
export function presetAppearance(preset: Preset): Prefs["appearance"] {
  switch (preset) {
    case "standard":
      return structuredClone(defaultPrefs.appearance);
    case "mono":
      return {
        colorBy: "level",
        levels: {
          machine: { icon: "icon:Server", color: "gray", fill: "badge" },
          project: { icon: "icon:Briefcase", color: "gray", fill: "badge" },
          level1: { icon: "icon:Folder", color: "gray", fill: "none" },
          level2: { icon: "icon:FolderOpen", color: "gray", fill: "none" },
          level3: { icon: "icon:Layers", color: "gray", fill: "none" },
        },
      };
    case "levels":
      return {
        colorBy: "level",
        levels: {
          machine: { icon: "icon:Server", color: "indigo", fill: "row" },
          project: { icon: "icon:Briefcase", color: "blue", fill: "badge" },
          level1: { icon: "icon:Folder", color: "violet", fill: "none" },
          level2: { icon: "icon:FolderOpen", color: "teal", fill: "none" },
          level3: { icon: "icon:Layers", color: "amber", fill: "none" },
        },
      };
    case "projects":
      return {
        colorBy: "project",
        levels: {
          machine: { icon: "icon:Server", color: "gray", fill: "none" },
          project: { icon: "icon:Briefcase", fill: "badge" },
          level1: { icon: "icon:Folder", fill: "stripe" },
          level2: { icon: "icon:FolderOpen", fill: "none" },
          level3: { icon: "icon:Layers", fill: "none" },
        },
      };
    case "machines":
      return {
        colorBy: "machine",
        levels: {
          machine: { icon: "icon:Server", fill: "row" },
          project: { icon: "icon:Briefcase", fill: "badge" },
          level1: { icon: "icon:Folder", fill: "stripe" },
          level2: { icon: "icon:FolderOpen", fill: "none" },
          level3: { icon: "icon:Layers", fill: "none" },
        },
      };
  }
}

const merge = <T extends object>(base: T, patch: unknown): T => {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    // Unknown keys are kept here and stripped by the schema; optional fields
    // such as a level color have no default to merge into.
    const cur = out[k];
    out[k] =
      cur && typeof cur === "object" && !Array.isArray(cur)
        ? merge(cur as object, v)
        : v;
  }
  return out as T;
};
/**
 * Before 0.10.3 every saved setting carried the old default indent 8 (a 19 px
 * step per level), because the whole preference object is saved at once. An
 * old 8 almost always means the default left alone, so it moves to the new
 * default. An indent saved with the current geometry, or any other old indent,
 * stays as it is.
 */
function upgradeTreeGeometry(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const view = (value as { view?: unknown }).view;
  if (!view || typeof view !== "object" || Array.isArray(view)) return value;
  const old = view as Record<string, unknown>;
  if (old.treeGeometry !== undefined) return value;
  if (old.indent !== LEGACY_DEFAULT_INDENT) return value;
  return { ...value, view: { ...old, indent: TREE_DEFAULT_INDENT } };
}
/** Accepts partial or stale data; anything invalid falls back field by field. */
export function parsePrefs(value: unknown): Prefs {
  const merged = merge(
    structuredClone(defaultPrefs),
    upgradeTreeGeometry(value),
  );
  const full = prefsSchema.safeParse(merged);
  if (full.success) return full.data;
  const out = structuredClone(defaultPrefs) as Record<string, any>;
  for (const [group, fields] of Object.entries(merged)) {
    if (!(group in out) || !fields || typeof fields !== "object") continue;
    for (const [field, v] of Object.entries(fields as object)) {
      const candidate = structuredClone(out);
      candidate[group][field] = v;
      const parsed = prefsSchema.safeParse(candidate);
      if (parsed.success) {
        out[group][field] = group === "projects" && field === "repoHosts" ? parsed.data.projects.repoHosts : v;
      }
    }
  }
  const levels = out.appearance.levels;
  for (const level of ALL_LEVELS) {
    const own = (merged.appearance.levels as Record<string, Style>)[level];
    const style: Style = { ...defaultPrefs.appearance.levels[level] };
    for (const key of ["icon", "color", "fill"] as const) {
      if (
        own?.[key] !== undefined &&
        styleSchema.shape[key].safeParse(own[key]).success
      )
        (style as Record<string, unknown>)[key] = own[key];
    }
    levels[level] = style;
  }
  return out as Prefs;
}
export function parseItemStyles(value: unknown): ItemStyles {
  const out: ItemStyles = {};
  if (!value || typeof value !== "object") return out;
  for (const [key, style] of Object.entries(value)) {
    const parsed = itemStyleSchema.safeParse(style);
    if (
      /^[pfmg]:.{1,200}$/.test(key) &&
      parsed.success &&
      !isEmptyItem(parsed.data)
    )
      out[key] = parsed.data;
  }
  return out;
}
export const isEmptyItem = (s: ItemStyle) =>
  Object.values(s).every((v) => v === undefined);

export const machineKey = (hostId: string) => `m:${hostId}`;
export const projectGroupKey = (groupId: string) => `g:${groupId}`;
export const projectKey = (projectId: string) => `p:${projectId}`;
export const folderKey = (folderId: string) => `f:${folderId}`;
export const levelKey = (level: number): LevelKey =>
  level <= 0
    ? "project"
    : level === 1
      ? "level1"
      : level === 2
        ? "level2"
        : "level3";

export function colorCss(color: string | undefined): string | undefined {
  if (!color) return undefined;
  if (color.startsWith("#"))
    return /^#[0-9a-fA-F]{6}$/.test(color) ? color : undefined;
  return COLOR_VALUES[color as ColorToken];
}
/** A stable palette color per project when the look is colored by project. */
export function projectColor(projectId: string): ColorToken {
  let hash = 0;
  for (const ch of projectId) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const palette = COLOR_TOKENS.filter((c) => c !== "gray");
  return palette[Math.abs(hash) % palette.length]!;
}

export type ResolvedStyle = {
  icon: string;
  color?: string;
  fill: Fill;
  sort: ChatSort;
  limit: number;
};
type TreeFolder = {
  id: string;
  parentId: string | null;
  projectId: string;
  kind?: string;
};
/** Groups arrange the tree without a folder; they get their own default icon. */
export const GROUP_ICON = "icon:FolderLibrary";
/**
 * Effective look of a project root (folder null) or a section. The nearest
 * value wins: the item itself, then ancestors marked "apply to nested", then
 * the project color in project mode, then the level defaults.
 */
export function resolveMachineStyle(input: {
  prefs: Prefs;
  items: ItemStyles;
  hostId: string;
}): { icon: string; color?: string; fill: Fill } {
  const { prefs, items, hostId } = input;
  const base =
    prefs.appearance.levels.machine ?? defaultPrefs.appearance.levels.machine;
  const own = items[machineKey(hostId)];
  const color =
    own?.color !== undefined
      ? own.color
      : prefs.appearance.colorBy === "machine"
        ? projectColor(hostId)
        : base.color;
  return {
    icon: own?.icon ?? base.icon ?? "icon:Zap",
    color,
    fill: own?.fill ?? base.fill ?? "none",
  };
}

export function resolveStyle(input: {
  prefs: Prefs;
  items: ItemStyles;
  folders: readonly TreeFolder[];
  projectId: string;
  folder: TreeFolder | null;
  hostId?: string;
}): ResolvedStyle & { level: number } {
  const { prefs, items, folders, projectId, folder, hostId } = input;
  const chain: string[] = [];
  const visited = new Set<string>();
  let sections = 0;
  let cur: TreeFolder | undefined = folder ?? undefined;
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    chain.push(folderKey(cur.id));
    if (cur.kind !== "group") sections++;
    const parentId: string | null = cur.parentId;
    cur = parentId ? folders.find((f) => f.id === parentId) : undefined;
  }
  // Groups do not count as levels; a group looks like a section in its place.
  const group = folder?.kind === "group";
  const level = group ? sections + 1 : sections;
  chain.push(projectKey(projectId));
  const machine = hostId ? machineKey(hostId) : undefined;
  if (machine) chain.push(machine);
  const base = prefs.appearance.levels[levelKey(level)];
  const out: ResolvedStyle = {
    icon: base.icon ?? "icon:Folder",
    color: base.color,
    fill: base.fill ?? "none",
    sort: prefs.chatList.sort,
    limit: prefs.chatList.limit,
  };
  if (group) out.icon = GROUP_ICON;
  if (prefs.appearance.colorBy === "project")
    out.color = items[projectKey(projectId)]?.color ?? projectColor(projectId);
  else if (prefs.appearance.colorBy === "machine" && hostId)
    out.color = items[machineKey(hostId)]?.color ?? projectColor(hostId);
  // From the machine down to the item: later (nearer) values win.
  for (let i = chain.length - 1; i >= 0; i--) {
    const key = chain[i]!;
    const item = items[key];
    if (!item) continue;
    const applies = i === 0 || item.cascade;
    if (applies) {
      if (item.icon !== undefined) out.icon = item.icon;
      if (item.color !== undefined) out.color = item.color;
      if (item.fill !== undefined) out.fill = item.fill;
    }
    // A machine's chat list defaults don't depend on its visual cascade.
    if (applies || key === machine) {
      if (item.sort !== undefined) out.sort = item.sort;
      if (item.limit !== undefined) out.limit = item.limit;
    }
  }
  return { ...out, level };
}

export const EXPORT_KIND = "bb-project-folders-preferences";
export function exportPayload(prefs: Prefs, items: ItemStyles) {
  return { kind: EXPORT_KIND, version: 1, prefs, items };
}
export function parseImport(text: string, currentRepoHosts?: RepoHost[]): { prefs: Prefs; items: ItemStyles } {
  const data = JSON.parse(text);
  if (data?.kind !== EXPORT_KIND)
    throw clientUserError(
      "file_settings_invalid",
      "This file does not contain Projects & Sections settings.",
    );
  const prefs = parsePrefs(data.prefs);
  if (currentRepoHosts && data.prefs?.projects?.repoHosts === undefined) {
    prefs.projects.repoHosts = currentRepoHosts;
  }
  return { prefs, items: parseItemStyles(data.items) };
}
