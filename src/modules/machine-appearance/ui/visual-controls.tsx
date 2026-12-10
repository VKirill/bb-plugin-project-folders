import { useState, type CSSProperties } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AiBrain01Icon,
  Airplane01Icon,
  Analytics01Icon,
  ApiIcon,
  Archive03Icon,
  Award01Icon,
  Baby01Icon,
  BeakerIcon,
  Book02Icon,
  BookOpen01Icon,
  Bookmark01Icon,
  BotIcon,
  Briefcase01Icon,
  BubbleChatIcon,
  Bug01Icon,
  Building03Icon,
  Calendar03Icon,
  Camera01Icon,
  Car01Icon,
  ChartColumnIcon,
  ChartLineData01Icon,
  CheckListIcon,
  ChipIcon,
  Clock01Icon,
  CloudIcon,
  Coffee01Icon,
  Coins01Icon,
  ComputerTerminal01Icon,
  CreditCardIcon,
  Crown02Icon,
  CubeIcon,
  DashboardSquare01Icon,
  DatabaseIcon,
  Diamond01Icon,
  Dollar01Icon,
  Dumbbell01Icon,
  Edit02Icon,
  FavouriteIcon,
  File01Icon,
  Fire02Icon,
  Flag02Icon,
  Folder01Icon,
  Folder02Icon,
  FolderCloudIcon,
  FolderCodeIcon,
  FolderFavouriteIcon,
  FolderIcon,
  FolderLibraryIcon,
  FolderLockedIcon,
  FolderOpenIcon,
  GameController01Icon,
  GitBranchIcon,
  Globe02Icon,
  HealthIcon,
  Home01Icon,
  Hospital01Icon,
  Idea01Icon,
  Image01Icon,
  InboxIcon,
  InstagramIcon,
  Invoice01Icon,
  JusticeScale01Icon,
  KanbanIcon,
  Key01Icon,
  LanguageSquareIcon,
  Layers01Icon,
  Leaf01Icon,
  Link01Icon,
  LockIcon,
  MagicWand01Icon,
  Mail01Icon,
  MapsLocation01Icon,
  Megaphone01Icon,
  Message01Icon,
  Mic01Icon,
  Money01Icon,
  Moon02Icon,
  Mortarboard01Icon,
  MusicNote01Icon,
  News01Icon,
  Note01Icon,
  Package01Icon,
  PaintBoardIcon,
  PenTool01Icon,
  PieChartIcon,
  PinIcon,
  Pizza01Icon,
  Plant01Icon,
  Presentation01Icon,
  PuzzleIcon,
  Robot01Icon,
  Rocket01Icon,
  School01Icon,
  Search01Icon,
  ServerStack01Icon,
  Settings01Icon,
  Shield01Icon,
  ShoppingCart01Icon,
  SmartPhone01Icon,
  SourceCodeIcon,
  SparklesIcon,
  StarIcon,
  StethoscopeIcon,
  Store01Icon,
  Sun03Icon,
  Tag01Icon,
  Target02Icon,
  Task01Icon,
  TelegramIcon,
  TestTube01Icon,
  Tree01Icon,
  UserGroupIcon,
  UserIcon,
  Video01Icon,
  Wallet01Icon,
  Wrench01Icon,
  YoutubeIcon,
  ZapIcon,
} from "@hugeicons/core-free-icons";
import { t } from "../../../../i18n";
import {
  COLOR_TOKENS,
  FILLS,
  colorCss,
  type ChatSort,
  type Fill,
  type Style,
} from "../../../../preferences";
import { gitProviderIcons } from "../../repo-hosting/ui/icons";

export const ICON_GROUPS: {
  label: Parameters<typeof t>[0];
  icons: Record<string, IconSvgElement>;
}[] = [
  {
    label: "Папки",
    icons: {
      Folder: FolderIcon,
      Folder01: Folder01Icon,
      Folder02: Folder02Icon,
      FolderOpen: FolderOpenIcon,
      FolderLibrary: FolderLibraryIcon,
      FolderFavourite: FolderFavouriteIcon,
      FolderCode: FolderCodeIcon,
      FolderCloud: FolderCloudIcon,
      FolderLocked: FolderLockedIcon,
      Layers: Layers01Icon,
      Archive: Archive03Icon,
      Inbox: InboxIcon,
    },
  },
  {
    label: "Работа",
    icons: {
      Briefcase: Briefcase01Icon,
      Building: Building03Icon,
      Home: Home01Icon,
      Store: Store01Icon,
      Target: Target02Icon,
      Rocket: Rocket01Icon,
      Flag: Flag02Icon,
      Award: Award01Icon,
      Idea: Idea01Icon,
      Task: Task01Icon,
      CheckList: CheckListIcon,
      Kanban: KanbanIcon,
      Dashboard: DashboardSquare01Icon,
      Calendar: Calendar03Icon,
      Clock: Clock01Icon,
      Presentation: Presentation01Icon,
    },
  },
  {
    label: "Разработка",
    icons: {
      Code: SourceCodeIcon,
      Terminal: ComputerTerminal01Icon,
      Database: DatabaseIcon,
      Server: ServerStack01Icon,
      Cloud: CloudIcon,
      GitBranch: GitBranchIcon,
      ...gitProviderIcons,
      Bug: Bug01Icon,
      Api: ApiIcon,
      Puzzle: PuzzleIcon,
      Cube: CubeIcon,
      Package: Package01Icon,
      Settings: Settings01Icon,
      Wrench: Wrench01Icon,
      Chip: ChipIcon,
      Phone: SmartPhone01Icon,
      Globe: Globe02Icon,
      Link: Link01Icon,
      Shield: Shield01Icon,
      Lock: LockIcon,
      Key: Key01Icon,
    },
  },
  {
    label: "ИИ и контент",
    icons: {
      AiBrain: AiBrain01Icon,
      Bot: BotIcon,
      Robot: Robot01Icon,
      Sparkles: SparklesIcon,
      MagicWand: MagicWand01Icon,
      Pen: PenTool01Icon,
      Edit: Edit02Icon,
      Note: Note01Icon,
      File: File01Icon,
      Book: Book02Icon,
      BookOpen: BookOpen01Icon,
      News: News01Icon,
      Image: Image01Icon,
      Camera: Camera01Icon,
      Video: Video01Icon,
      Music: MusicNote01Icon,
      Mic: Mic01Icon,
      Palette: PaintBoardIcon,
      Language: LanguageSquareIcon,
    },
  },
  {
    label: "Общение и маркетинг",
    icons: {
      Megaphone: Megaphone01Icon,
      Mail: Mail01Icon,
      Chat: BubbleChatIcon,
      Message: Message01Icon,
      Telegram: TelegramIcon,
      Youtube: YoutubeIcon,
      Instagram: InstagramIcon,
      Users: UserGroupIcon,
      User: UserIcon,
      Search: Search01Icon,
      ChartLine: ChartLineData01Icon,
      ChartColumn: ChartColumnIcon,
      PieChart: PieChartIcon,
      Analytics: Analytics01Icon,
    },
  },
  {
    label: "Финансы",
    icons: {
      Money: Money01Icon,
      Wallet: Wallet01Icon,
      CreditCard: CreditCardIcon,
      Cart: ShoppingCart01Icon,
      Invoice: Invoice01Icon,
      Coins: Coins01Icon,
      Dollar: Dollar01Icon,
      Diamond: Diamond01Icon,
      Crown: Crown02Icon,
    },
  },
  {
    label: "Жизнь и хобби",
    icons: {
      School: School01Icon,
      Mortarboard: Mortarboard01Icon,
      Beaker: BeakerIcon,
      TestTube: TestTube01Icon,
      Leaf: Leaf01Icon,
      Tree: Tree01Icon,
      Plant: Plant01Icon,
      Heart: FavouriteIcon,
      Star: StarIcon,
      Fire: Fire02Icon,
      Zap: ZapIcon,
      Sun: Sun03Icon,
      Moon: Moon02Icon,
      Coffee: Coffee01Icon,
      Pizza: Pizza01Icon,
      Game: GameController01Icon,
      Plane: Airplane01Icon,
      Car: Car01Icon,
      Map: MapsLocation01Icon,
      Health: HealthIcon,
      Dumbbell: Dumbbell01Icon,
      Hospital: Hospital01Icon,
      Stethoscope: StethoscopeIcon,
      Legal: JusticeScale01Icon,
      Baby: Baby01Icon,
      Tag: Tag01Icon,
      Bookmark: Bookmark01Icon,
      Pin: PinIcon,
    },
  },
];
const ICONS: Record<string, IconSvgElement> = Object.assign(
  {},
  ...ICON_GROUPS.map((g) => g.icons),
);
export const folderIcon = (name: string) => Object.hasOwn(ICONS, name) ? ICONS[name] : undefined;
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

export function Glyph({
  icon,
  color,
  fill = "none",
  className,
}: {
  icon: string;
  color?: string;
  fill?: Fill;
  className?: string;
}) {
  const css = colorCss(color);
  const style = (css ? { "--pf-c": css } : undefined) as
    CSSProperties | undefined;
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
  const svg = folderIcon(icon.slice(5)) ?? FolderIcon;
  return (
    <span className={cls} style={style} aria-hidden="true">
      <HugeiconsIcon icon={svg} strokeWidth={1.8} />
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
        const names = Object.keys(group.icons).filter(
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
                  <HugeiconsIcon icon={group.icons[name]!} strokeWidth={1.8} />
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
