import type { CSSProperties } from "react";
import { Icon } from "../../../../components/ui/icon";
import type { t } from "../../../../i18n";
import {
  colorCss,
  resolveMachineStyle,
  resolveStyle,
  type Fill,
} from "../../../../preferences";
import { usePrefs } from "../../../../prefs-store";
import { pfDebug } from "../../../shared/ui/debug-log";
import {
  CustomGitProviderIcon,
  GIT_PROVIDER_ICON_NAMES,
  isCustomGitProviderIcon,
} from "../../repo-hosting/ui/icons";

/**
 * Icon groups verified against BB's host icon set (`experimental_Icon`) plus
 * the inline git hosting marks (`Gitlab`, `Bitbucket`, `Gitea`).
 */
export const ICON_GROUPS: {
  label: Parameters<typeof t>[0];
  icons: readonly string[];
}[] = [
  {
    label: "Папки",
    icons: [
      "Folder",
      "Folder02",
      "FolderOpen",
      "FolderGit",
      "FolderEdit",
      "FolderPlus",
      "FolderSync",
      "FolderExport",
      "FolderSearch",
      "Layers",
      "Archive",
    ],
  },
  {
    label: "Работа",
    icons: [
      "Home",
      "Target",
      "ListTodo",
      "Calendar",
      "Clock",
      "TimeSchedule",
      "GridView",
      "ListView",
      "LayoutList",
      "Workflow",
    ],
  },
  {
    label: "Разработка",
    icons: [
      "Code",
      "Terminal",
      "Cloud",
      "ComputerCloud",
      "Laptop",
      "Smartphone",
      "GitBranch",
      "GitMerge",
      "GitPullRequest",
      "Fork",
      ...GIT_PROVIDER_ICON_NAMES,
      "Bug",
      "Puzzle",
      "Settings",
      "SlidersHorizontal",
      "Toolbox",
      "ToolCase",
      "Globe",
      "Link",
      "SecurityCheck",
      "Lock",
      "Plug02",
      "ElectricPlugs",
      "Browser",
    ],
  },
  {
    label: "ИИ и контент",
    icons: [
      "AiBrain01",
      "AiBrowser",
      "AiContentGenerator01",
      "Brain",
      "Bot",
      "Edit",
      "EditFile",
      "File",
      "FileText",
      "FileDiff",
      "Explore",
      "News01",
      "Mic",
      "Palette",
      "Paperclip",
      "TextWrap",
    ],
  },
  {
    label: "Общение и маркетинг",
    icons: [
      "Megaphone02",
      "Mail",
      "MailOpen",
      "MessageSquare",
      "MessageQuestion",
      "SideChat",
      "Discord",
      "UserRound",
      "Search",
      "ChartColumn",
      "BellDot",
      "Sent",
    ],
  },
  {
    label: "Жизнь и хобби",
    icons: [
      "Beaker",
      "Star",
      "Zap",
      "Coffee",
      "Pin",
      "Clean",
      "Eye",
      "Repeat",
    ],
  },
];

const PICKER_ICON_SET: ReadonlySet<string> = new Set(
  ICON_GROUPS.flatMap((group) => group.icons),
);

/** Legacy stored icon names that map cleanly onto a current host icon name. */
const LEGACY_PICKER_ALIASES: Readonly<Record<string, string>> = {
  Folder01: "Folder",
  FolderLibrary: "Layers",
  CheckList: "ListTodo",
  Phone: "Smartphone",
  AiBrain: "AiBrain01",
  News: "News01",
  Megaphone: "Megaphone02",
  Chat: "MessageSquare",
  User: "UserRound",
  Book: "Explore",
  Shield: "SecurityCheck",
  TestTube: "Beaker",
};

/** Returns the resolved icon name when `name` is in the picker catalog (or a known alias). */
export const folderIcon = (name: string): string | undefined => {
  if (PICKER_ICON_SET.has(name)) return name;
  if (Object.hasOwn(LEGACY_PICKER_ALIASES, name)) {
    return LEGACY_PICKER_ALIASES[name];
  }
  return undefined;
};

export function PickerGlyphIcon({
  name,
  fallback = "Folder",
}: {
  name: string;
  fallback?: string;
}) {
  if (isCustomGitProviderIcon(name)) {
    return <CustomGitProviderIcon name={name} />;
  }
  return <Icon name={name} fallback={fallback} />;
}

export function Glyph({
  icon,
  color,
  fill = "none",
  className,
  fallback = "Folder",
}: {
  icon: string;
  color?: string;
  fill?: Fill;
  className?: string;
  fallback?: string;
}) {
  const css = colorCss(color);
  const style = (css ? { "--pf-c": css } : undefined) as
    | CSSProperties
    | undefined;
  const cls =
    "pf-glyph" +
    (fill === "badge" ? " pf-glyph-badge" : "") +
    (css ? " pf-glyph-colored" : "") +
    (className ? ` ${className}` : "");
  if (icon.startsWith("emoji:"))
    return (
      <span className={cls} style={style} aria-hidden="true">
        <span className="pf-emoji">{icon.slice(6)}</span>
      </span>
    );
  const rawName = icon.startsWith("icon:") ? icon.slice(5) : icon;
  const isMachineIcon = rawName.startsWith("machine:");
  const resolved = isMachineIcon ? rawName : folderIcon(rawName);
  if (!resolved) {
    pfDebug("icons", "fallback", { name: rawName });
  }
  return (
    <span className={cls} style={style} aria-hidden="true">
      <PickerGlyphIcon name={resolved ?? rawName} fallback={fallback} />
    </span>
  );
}

/** Stripe and row fills decorate the whole heading row. */
export function rowDecoration(style: { color?: string; fill: Fill }) {
  const css = colorCss(style.color);
  return {
    className:
      style.fill === "stripe" || style.fill === "row"
        ? ` pf-row-${style.fill}`
        : "",
    style: (css ? { "--pf-c": css } : undefined) as CSSProperties | undefined,
  };
}

type TreeFolder = {
  id: string;
  parentId: string | null;
  projectId: string;
  kind?: string;
};

/** Effective look of a project root or a section for rendering. */
export function useFolderLook(folders: readonly TreeFolder[]) {
  const { prefs, items } = usePrefs();
  return {
    prefs,
    look: (projectId: string, folder: TreeFolder | null, hostId?: string) =>
      resolveStyle({ prefs, items, folders, projectId, folder, hostId }),
    machineLook: (hostId: string) =>
      resolveMachineStyle({ prefs, items, hostId }),
  };
}
