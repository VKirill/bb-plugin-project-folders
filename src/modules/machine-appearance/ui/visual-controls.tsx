import { useState, type CSSProperties } from "react";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import {
  COLOR_TOKENS,
  FILLS,
  colorCss,
  type ChatSort,
  type Fill,
  type Style,
} from "../../../../preferences";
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

const EMOJIS = [
  "📁",
  "📂",
  "🗂️",
  "💼",
  "🏢",
  "🏠",
  "🚀",
  "🎯",
  "⭐",
  "🔥",
  "⚡",
  "💡",
  "🧠",
  "🤖",
  "✨",
  "🛠️",
  "⚙️",
  "🧪",
  "🐛",
  "💻",
  "🖥️",
  "📱",
  "🌐",
  "🔒",
  "📝",
  "📚",
  "📰",
  "🎨",
  "🎬",
  "📷",
  "🎵",
  "🎙️",
  "📣",
  "✉️",
  "💬",
  "👥",
  "📈",
  "📊",
  "💰",
  "💳",
  "🛒",
  "🎓",
  "🌱",
  "❤️",
  "☕",
  "🎮",
  "✈️",
  "🏥",
  "⚖️",
  "🧩",
  "📦",
  "🏷️",
];

/** The first user-perceived character, when it is an emoji. */
export function firstEmoji(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  const first = Segmenter
    ? ([
        ...new Segmenter(undefined, { granularity: "grapheme" }).segment(
          trimmed,
        ),
      ][0]?.segment ?? "")
    : Array.from(trimmed)[0]!;
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first) &&
    first.length <= 16
    ? first
    : null;
}

function PickerGlyphIcon({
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

export function IconPicker({
  value,
  onChange,
  showEmoji = true,
}: {
  value: string | undefined;
  onChange: (icon: string) => void;
  showEmoji?: boolean;
}) {
  const [emoji, setEmoji] = useState("");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  return (
    <div className="pf-picker">
      <input
        className="pf-picker-search"
        placeholder={t("Поиск иконки")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {ICON_GROUPS.map((group) => {
        const names = group.icons.filter(
          (n) => !q || n.toLowerCase().includes(q),
        );
        if (!names.length) return null;
        return (
          <div key={group.label}>
            <div className="pf-picker-group">{t(group.label)}</div>
            <div className="pf-picker-grid">
              {names.map((name) => (
                <button
                  type="button"
                  key={name}
                  title={name}
                  aria-label={name}
                  aria-pressed={value === `icon:${name}`}
                  className={
                    "pf-picker-cell" +
                    (value === `icon:${name}` ? " pf-selected" : "")
                  }
                  onClick={() => onChange(`icon:${name}`)}
                >
                  <PickerGlyphIcon name={name} />
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {!q && showEmoji && (
        <>
          <div className="pf-picker-group">{t("Эмодзи")}</div>
          <div className="pf-picker-grid">
            {EMOJIS.map((e) => (
              <button
                type="button"
                key={e}
                className={
                  "pf-picker-cell pf-emoji-cell" +
                  (value === `emoji:${e}` ? " pf-selected" : "")
                }
                aria-pressed={value === `emoji:${e}`}
                onClick={() => onChange(`emoji:${e}`)}
              >
                {e}
              </button>
            ))}
          </div>
          <div className="pf-emoji-input">
            <input
              placeholder={t("Любой эмодзи")}
              value={emoji}
              onChange={(e) => {
                setEmoji(e.target.value);
                const first = firstEmoji(e.target.value);
                if (first) onChange(`emoji:${first}`);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

function ColorPicker({
  value,
  onChange,
  noneLabel,
}: {
  value: string | undefined;
  onChange: (color: string | undefined) => void;
  noneLabel: string;
}) {
  const custom = value?.startsWith("#") ? value : "#3b82f6";
  return (
    <div className="pf-swatches" role="radiogroup">
      <button
        type="button"
        role="radio"
        aria-checked={!value}
        title={noneLabel}
        aria-label={noneLabel}
        className={"pf-swatch pf-swatch-none" + (!value ? " pf-selected" : "")}
        onClick={() => onChange(undefined)}
      />
      {COLOR_TOKENS.map((c) => (
        <button
          type="button"
          role="radio"
          key={c}
          aria-checked={value === c}
          title={c}
          aria-label={c}
          className={"pf-swatch" + (value === c ? " pf-selected" : "")}
          style={{ background: colorCss(c) }}
          onClick={() => onChange(c)}
        />
      ))}
      <label
        className={
          "pf-swatch pf-swatch-custom" +
          (value?.startsWith("#") ? " pf-selected" : "")
        }
        title={t("Свой цвет")}
        style={value?.startsWith("#") ? { background: value } : undefined}
      >
        <input
          type="color"
          aria-label={t("Свой цвет")}
          value={custom}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

const fillLabel = (fill: Fill) =>
  ({
    none: t("Без заливки"),
    badge: t("Подложка иконки"),
    stripe: t("Полоса слева"),
    row: t("Фон строки"),
  })[fill];

/** Icon, color and fill; `inherit` adds an "as inherited" choice per field. */
export function StyleFields({
  value,
  onChange,
  inherit,
  effective,
}: {
  value: Style;
  onChange: (next: Style) => void;
  inherit: boolean;
  effective: { icon: string; color?: string; fill: Fill };
}) {
  const [picking, setPicking] = useState(false);
  const icon = value.icon ?? effective.icon;
  return (
    <div className="pf-style-fields">
      <div className="pf-style-row">
        <span className="pf-style-label">{t("Иконка")}</span>
        <button
          type="button"
          className="pf-icon-button"
          aria-expanded={picking}
          onClick={() => setPicking(!picking)}
        >
          <Glyph icon={icon} color={value.color ?? effective.color} />
          <span>{picking ? t("Скрыть") : t("Выбрать")}</span>
        </button>
        {inherit && value.icon !== undefined && (
          <button
            type="button"
            className="pf-link-button"
            onClick={() => onChange({ ...value, icon: undefined })}
          >
            {t("Как у уровня")}
          </button>
        )}
      </div>
      {picking && (
        <IconPicker
          value={value.icon}
          onChange={(next) => onChange({ ...value, icon: next })}
        />
      )}
      <div className="pf-style-row">
        <span className="pf-style-label">{t("Цвет")}</span>
        <ColorPicker
          value={value.color}
          noneLabel={inherit ? t("Как у уровня") : t("Без цвета")}
          onChange={(color) => onChange({ ...value, color })}
        />
      </div>
      <div className="pf-style-row">
        <span className="pf-style-label">{t("Заливка")}</span>
        <select
          className="border rounded-md bg-background p-1.5 text-sm"
          value={value.fill ?? ""}
          onChange={(e) =>
            onChange({ ...value, fill: (e.target.value || undefined) as Fill })
          }
        >
          {inherit && (
            <option value="">
              {t("Как у уровня")} ({fillLabel(effective.fill)})
            </option>
          )}
          {FILLS.map((f) => (
            <option key={f} value={f}>
              {fillLabel(f)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function PreviewRow({
  name,
  look,
  depth,
}: {
  name: string;
  look: { icon: string; color?: string; fill: Fill };
  depth: number;
}) {
  const row = rowDecoration(look);
  return (
    <div
      className={"pf-preview-row" + row.className}
      style={{ ...row.style, marginInlineStart: depth * 14 }}
    >
      <Glyph {...look} />
      {name ? <span>{name}</span> : <span className="pf-preview-bar" />}
    </div>
  );
}

export const sortLabel = (sort: ChatSort) =>
  ({
    activity: t("По активности"),
    title: t("По алфавиту"),
    created: t("Сначала новые"),
  })[sort];
