import { ThreadSectionLabel } from "./thread-section-label";
import { useChatSettings } from "./chat-settings";
import { Glyph, rowDecoration, useFolderLook } from "./appearance";
import { usePrefs } from "./prefs-store";
import { folderKey, projectKey } from "./preferences";
import {
  MachineSidebar,
  rootHostForThread,
  type MachineProjectScope,
} from "./src/modules/machine-groups";
import { ComposerProjectChip } from "./composer-chip";
import {
  ComposerSectionBanner,
  SECTION_ENVIRONMENT_ID,
  SectionComposerAction,
  SectionEnvironmentInputs,
} from "./section-environment";
import {
  sortChats,
  isSectionCollapsed,
  parseCollapseState,
  placeOf,
  type ChatSort,
  type CollapseRecord,
  hasFolderUnread,
  sortFoldersByActivity,
} from "./chat-list";
import {
  ancestorsInTree,
  branchSummary,
  buildChatTree,
  parseCollapsedChats,
  visibleChatRows,
  type ChatRow,
} from "./chat-tree";
import { t, useLanguage, direction } from "./i18n";
import {
  Fragment,
  Suspense,
  useEffect,
  useMemo,
  useState,
  useRef,
  type DragEventHandler,
} from "react";
import {
  definePluginApp,
  experimental_lazy,
  useBbNavigate,
  experimental_useSidebarThreads,
  experimental_useProviders,
  experimental_ProviderIcon as ProviderIcon,
  type ExperimentalProviderIconProps,
  type PluginThreadListProps,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import type { Folder } from "./server";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "./components/ui/dropdown-menu";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Icon } from "./components/ui/icon";
import { useIsCompactViewport } from "./components/ui/hooks/use-compact-viewport";
import { RepoLink } from "./src/modules/repo-hosting/ui";
import { statusLabels, threadStatus } from "./thread-status";
import {
  foreignHost,
  isGroupFolder,
  sectionLevel,
  useTree,
  type Modal,
} from "./src/modules/tree-data";
import {
  markFolderThreadsRead,
  useThreadCommands,
} from "./src/modules/sidebar-actions";
import { showPluginError } from "./src/shared/ui/notify";
import { ThreadStatusIcon } from "./src/modules/chat-list";
import {
  sidebarTreeLayout,
  TREE_ROW_PADDING,
  TREE_CONTENT_PADDING,
  TREE_CHEVRON_WIDTH,
  TREE_LABEL_GAP,
  TREE_MARKER_WIDTH,
  TREE_BRANCH_TOGGLE_WIDTH,
  TREE_THREAD_GAP,
} from "./tree-layout";
import "./style.css";
import { errorText } from "./error-text";

const COLLAPSED_CHATS_KEY = "project-folders:collapsed-chats";

function createLazyTreeDialogs() {
  return {
    MoveDialog: experimental_lazy(() =>
      import("./move-dialog").then((m) => ({ default: m.MoveDialog })),
    ),
    ProjectDialog: experimental_lazy(
      () => import("./src/modules/management/ui/dialogs/project-dialog"),
    ),
    FolderDialog: experimental_lazy(
      () => import("./src/modules/management/ui/dialogs/folder-dialog"),
    ),
  };
}
let cachedTreeDialogs: ReturnType<typeof createLazyTreeDialogs> | null = null;
const getLazyTreeDialogs = () =>
  (cachedTreeDialogs ??= createLazyTreeDialogs());

function ThreadRow({
  thread,
  active,
  onNavigate,
  onMove,
  onUnplace,
  worksIn,
  onDrag,
  threadDisplay,
  provider,
  branch,
  nested,
  reserveBranchToggle,
}: {
  /** Set on a chat that has chats below it. `summary` is present while collapsed. */
  branch?: {
    expanded: boolean;
    onToggle: () => void;
    summary: ReturnType<typeof branchSummary> | null;
  };
  /** The list contains chat branches, so rows use the tighter status layout. */
  nested: boolean;
  /** Keep leaves aligned with their expandable siblings at every depth. */
  reserveBranchToggle: boolean;
  threadDisplay: "classic" | "provider-status" | "provider-status-icon";
  provider?: ExperimentalProviderIconProps["provider"] & { displayName: string };
  onMove: (thread: PluginSidebarThread) => void;
  /** Present while the chat is filed somewhere it does not work. */
  onUnplace?: () => void;
  /** The section the chat actually works in, shown when it sits elsewhere. */
  worksIn?: { label: string; path: string };
  onDrag: (thread: PluginSidebarThread | null) => void;
  thread: PluginSidebarThread;
  active: string | null;
  onNavigate: () => void;
}) {
  const a = useThreadCommands();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [renameError, setRenameError] = useState("");
  const [saving, setSaving] = useState(false);
  const renamePending = useRef(false);
  const cancelled = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // On phones the ⋯ button lives only on the active row; every other row
  // opens the same menu through a 450 ms hold inside the link. The hold
  // eats the tap that follows it so the menu does not close into a chat.
  const compact = useIsCompactViewport();
  const holdTimer = useRef<number | null>(null);
  const holdOrigin = useRef({ x: 0, y: 0 });
  const holdSwallowed = useRef(false);
  const swallowTimer = useRef<number | null>(null);
  const clearHold = () => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };
  const clearSwallowTimer = () => {
    if (swallowTimer.current !== null) {
      clearTimeout(swallowTimer.current);
      swallowTimer.current = null;
    }
  };
  /** The flag clears by itself: 700 ms after firing, or 400 ms after touchend. */
  const armSwallowClear = (timeout: number) => {
    clearSwallowTimer();
    swallowTimer.current = window.setTimeout(() => {
      swallowTimer.current = null;
      holdSwallowed.current = false;
    }, timeout);
  };
  useEffect(() => {
    if (!compact) clearHold();
  }, [compact]);
  useEffect(
    () => () => {
      clearHold();
      clearSwallowTimer();
    },
    [],
  );
  const beginRename = () => {
    cancelled.current = false;
    clearHold();
    setDraft(thread.title || thread.titleFallback || "");
    setRenameError("");
    setMenuOpen(false);
    setEditing(true);
  };
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);
  const saveRename = async () => {
    if (cancelled.current || renamePending.current) return;
    const title = draft.trim();
    if (!title || title === thread.title) {
      setEditing(false);
      return;
    }
    renamePending.current = true;
    setSaving(true);
    try {
      await a.rename(thread.id, title);
      setEditing(false);
    } catch (error) {
      setRenameError(errorText(error));
      inputRef.current?.focus();
    } finally {
      renamePending.current = false;
      setSaving(false);
    }
  };
  const status = threadStatus(thread);
  const statusIconMode = threadDisplay === "provider-status-icon";
  const touchHandlers = compact
    ? {
        onTouchStart: (event: React.TouchEvent<HTMLAnchorElement>) => {
          // The tap after a fired hold opens the chat again only once a new
          // touch (or the swallow timer) has cleared the flag.
          holdSwallowed.current = false;
          clearSwallowTimer();
          const touch = event.touches[0];
          if (!touch || event.touches.length > 1) {
            clearHold();
            return;
          }
          holdOrigin.current = { x: touch.clientX, y: touch.clientY };
          clearHold();
          holdTimer.current = window.setTimeout(() => {
            holdTimer.current = null;
            holdSwallowed.current = true;
            armSwallowClear(700);
            setMenuOpen(true);
          }, 450);
        },
        onTouchMove: (event: React.TouchEvent<HTMLAnchorElement>) => {
          if (holdTimer.current === null) return;
          const touch = event.touches[0];
          if (
            touch &&
            Math.hypot(
              touch.clientX - holdOrigin.current.x,
              touch.clientY - holdOrigin.current.y,
            ) > 10
          )
            clearHold();
        },
        onTouchEnd: () => {
          if (holdTimer.current !== null) clearHold();
          else if (holdSwallowed.current) armSwallowClear(400);
        },
        onTouchCancel: () => clearHold(),
      }
    : {};
  return (
    <div
      className={"pf-thread " + (active === thread.id ? "pf-active" : "")}
      draggable={!editing}
      onDragStart={(event) => {
        if (menuOpen || editing) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.setData(
          "application/x-bb-project-folders-thread",
          thread.id,
        );
        event.dataTransfer.effectAllowed = "move";
        onDrag(thread);
      }}
      onDragEnd={() => onDrag(null)}
      onContextMenu={(event) => {
        if (editing) return;
        event.preventDefault();
        // The fired hold already opened this menu; the browser's own
        // long-press contextmenu must not reopen what the user closed.
        if (holdSwallowed.current) return;
        setMenuOpen(true);
      }}
    >
      {branch ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="pf-branch-toggle"
          aria-expanded={branch.expanded}
          aria-label={`${
            branch.expanded ? t("Свернуть ветку") : t("Развернуть ветку")
          }: ${thread.title || thread.titleFallback || ""}`}
          onClick={branch.onToggle}
        >
          <Icon name={branch.expanded ? "ChevronDown" : "ChevronRight"} />
        </Button>
      ) : (
        reserveBranchToggle && (
          <span className="pf-branch-toggle" aria-hidden="true" />
        )
      )}
      {editing ? (
        <Input
          ref={inputRef}
          className="pf-thread-rename"
          aria-label={t("Переименовать")}
          value={draft}
          disabled={saving}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void saveRename()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void saveRename();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              cancelled.current = true;
              setEditing(false);
            }
          }}
        />
      ) : (
        <a
          href={"#" + thread.id}
          data-sidebar-thread-shortcut-target=""
          data-sidebar-thread-id={thread.id}
          onClick={(e) => {
            e.preventDefault();
            if (holdSwallowed.current) return;
            a.open(thread.id, { split: e.metaKey || e.ctrlKey });
            onNavigate();
          }}
          className={[nested && "pf-nested-link", branch?.summary && "pf-branch-link"].filter(Boolean).join(" ") || undefined}
          data-extras={
            branch?.summary
              ? Number(
                  threadDisplay === "provider-status" &&
                    !compact &&
                    status !== "inactive",
                ) + Number(!!worksIn)
              : undefined
          }
          title={statusIconMode ? undefined : thread.indicatorLabel ?? undefined}
          {...touchHandlers}
        >
          {threadDisplay === "classic" &&
            (thread.hasPendingInteraction || thread.indicator === "runtime") && (
              <span
                className="pf-status"
                aria-label={thread.indicatorLabel ?? t(statusLabels[thread.hasPendingInteraction ? "waiting" : "working"])}
              >
                {thread.hasPendingInteraction ? "◉" : "●"}
              </span>
            )}
          {threadDisplay !== "classic" && (
            <span
              className="pf-provider"
              data-provider-id={thread.providerId}
              title={provider?.displayName ?? thread.providerId}
              aria-label={provider?.displayName ?? thread.providerId}
            >
              <ProviderIcon
                providerKind="agent"
                provider={provider ?? { id: thread.providerId }}
                className="pf-provider-icon"
              />
              {threadDisplay === "provider-status" &&
                (compact || nested) &&
                status !== "inactive" && (
                  <span
                    className={`pf-thread-state-dot pf-state-${status}${compact ? "" : " pf-desktop-state-dot"}`}
                    role="img"
                    aria-label={t(statusLabels[status])}
                  />
                )}
            </span>
          )}
          {thread.isPinned && <Icon name="Pin" />}
          <span
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              beginRename();
            }}
            className={"pf-thread-title" + (thread.isUnread ? " pf-unread" : "")}
          >
            {thread.title || thread.titleFallback}
          </span>
          {branch?.summary && !statusIconMode && (
            <>
              {/* Both forms are in the row; the row's own width picks one (see
                  .pf-branch-link in style.css), so a narrow sidebar on a wide
                  window gets markers and a wide one gets words. */}
              {branch.summary.unread && (
                <>
                  <span
                    className="pf-thread-state pf-branch-sign pf-state-unread"
                    title={t("Есть непрочитанное")}
                  >
                    {t("Есть непрочитанное")}
                  </span>
                  <span
                    className="pf-branch-flag pf-state-unread"
                    role="img"
                    aria-label={t("Есть непрочитанное")}
                    title={t("Есть непрочитанное")}
                  />
                </>
              )}
              {(branch.summary.busy || branch.summary.attention) && (
                <>
                  <span
                    className={`pf-thread-state pf-branch-sign pf-state-${branch.summary.attention ?? "working"}`}
                    title={t(statusLabels[branch.summary.attention ?? "working"])}
                  >
                    {t(statusLabels[branch.summary.attention ?? "working"])}
                  </span>
                  <span
                    className={`pf-branch-flag pf-branch-busy pf-state-${branch.summary.attention ?? "working"}`}
                    role="img"
                    aria-label={t(statusLabels[branch.summary.attention ?? "working"])}
                    title={t(statusLabels[branch.summary.attention ?? "working"])}
                  />
                </>
              )}
            </>
          )}
          {branch?.summary && (
            <span
              className="pf-branch-count"
              role="img"
              aria-label={`${t("Скрытых вложенных чатов")}: ${branch.summary.count}`}
              title={`${t("Скрытых вложенных чатов")}: ${branch.summary.count}`}
            >
              {branch.summary.count}
            </span>
          )}
          {threadDisplay === "provider-status" &&
            !compact &&
            status !== "inactive" && (
              <span
                className={`pf-thread-state pf-thread-own-state pf-state-${status}`}
                title={thread.indicatorLabel ?? t(statusLabels[status])}
              >
                {t(statusLabels[status])}
              </span>
            )}
          {worksIn && (
            <span className="pf-host-badge" title={worksIn.path}>
              {worksIn.label}
            </span>
          )}
        </a>
      )}
      {renameError && (
        <span role="alert" className="text-destructive text-xs">
          {renameError}
        </span>
      )}
      <div
        className="pf-thread-trailing"
        data-indicator-mode={statusIconMode || undefined}
        data-compact={compact || undefined}
        data-menu-open={menuOpen || undefined}
      >
        {statusIconMode && !editing && (
          <ThreadStatusIcon thread={thread} ownStatus={status} branch={branch} />
        )}
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          {(!compact || active === thread.id) && (
            <DropdownMenuTrigger asChild>
              <button
                className="pf-icon pf-thread-menu-trigger"
                aria-label={t("Действия чата")}
              >
                <Icon name="MoreHorizontal" />
              </button>
            </DropdownMenuTrigger>
          )}
          {/* Other rows on a phone open this menu through the row hold. */}
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (editing) {
                event.preventDefault();
                inputRef.current?.focus();
              }
            }}
          >
            <DropdownMenuItem onSelect={beginRename}>
              <Icon name="Pencil" />
              {t("Переименовать")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => void a.setPinned(thread.id, !thread.isPinned)}
            >
              <Icon name="Pin" />
              {thread.isPinned ? t("Открепить") : t("Закрепить")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => void a.setRead(thread.id, thread.isUnread)}
            >
              <Icon name="Check" />
              {thread.isUnread
                ? t("Отметить прочитанным")
                : t("Отметить непрочитанным")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onMove(thread)}>
              <Icon name="Folder" />
              {t("Переместить в подраздел…")}
            </DropdownMenuItem>
            {onUnplace && (
              <DropdownMenuItem onSelect={onUnplace}>
                <Icon name="FolderSync" />
                {t("Вернуть в рабочую папку")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => a.archive(thread.id)}>
              <Icon name="Archive" />
              {t("В архив")}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => a.requestDelete(thread.id)}
            >
              <Icon name="Trash2" />
              {t("Удалить…")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
function RowSortMenu() {
  const [settings, update] = useChatSettings();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon name="Sort" />
        {t("Сортировка")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuLabel>{t("Сортировка чатов")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={settings.sort}
          onValueChange={(sort) => update({ sort: sort as ChatSort })}
        >
          <DropdownMenuRadioItem value="activity">
            {t("По активности")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="title">
            {t("По алфавиту")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="created">
            {t("Сначала новые")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("Сортировка разделов")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={settings.sortSectionsByActivity ? "activity" : "manual"}
          onValueChange={(value) =>
            update({ sortSectionsByActivity: value === "activity" })
          }
        >
          <DropdownMenuRadioItem value="activity">
            {t("Активные сверху")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="manual">
            {t("Ручной порядок")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function FolderHeading({
  folder,
  root,
  closed,
  unread = false,
  highlighted,
  refused = false,
  look,
  group = false,
  device,
  onNewGroup,
  onDeleteGroup,
  onToggle,
  onNewChat,
  onDragOver,
  onDragLeave,
  onDrop,
  onNewProject,
  onCreate,
  onConfigure,
  onMove,
  onRename,
  onRemove,
  onArchive,
  hidden = false,
  onToggleHidden,
  onMarkAllRead,
}: {
  folder: Folder;
  root: boolean;
  /** Hidden from the tree; drawn only while «Show hidden» is on. */
  hidden?: boolean;
  onToggleHidden?: () => void;
  closed: boolean;
  unread?: boolean;
  highlighted: boolean;
  /** The highlighted row refuses this chat: shown, but not as a promise. */
  refused?: boolean;
  look: {
    icon: string;
    color?: string;
    fill: "none" | "badge" | "stripe" | "row";
  };
  group?: boolean;
  /** Shown next to the name when the section lives on another device. */
  device?: string;
  onNewGroup: () => void;
  onDeleteGroup: () => void;
  onToggle: () => void;
  onNewChat: () => void;
  onDragOver: DragEventHandler<HTMLDivElement>;
  onDragLeave: DragEventHandler<HTMLDivElement>;
  onDrop: DragEventHandler<HTMLDivElement>;
  onNewProject: () => void;
  onCreate?: () => void;
  onConfigure?: () => void;
  onMove: () => void;
  onRename: () => void;
  onRemove: () => void;
  onArchive: () => void;
  onMarkAllRead?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // On a phone the row is too narrow: the name needs the room, so the
  // GitHub link goes and «New chat» moves into the «…» menu.
  const compact = useIsCompactViewport();
  const row = rowDecoration(look);
  return (
    <div
      className={
        "pf-heading" +
        row.className +
        (highlighted ? " pf-drop-target" : "") +
        (highlighted && refused ? " pf-drop-refused" : "")
      }
      style={row.style}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <button
        className={"pf-label" + (unread ? " pf-unread" : "")}
        onClick={onToggle}
        title={folder.path}
      >
        <Icon
          name={closed ? "ChevronRight" : "ChevronDown"}
          className="pf-chevron"
        />
        <Glyph {...look} />
        <span>{folder.name}</span>
        {device && <span className="pf-host-badge">{device}</span>}
      </button>
      {!group && !compact && <RepoLink folder={folder} />}
      {!compact && (
        <button
          className="pf-icon"
          title={t("Новый чат")}
          aria-label={`${t("Новый чат")}: ${folder.name}`}
          onClick={onNewChat}
        >
          <Icon name="MessageCirclePlus" />
        </button>
      )}
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            className="pf-icon"
            aria-label={`${t("Действия чата")}: ${folder.name}`}
          >
            <Icon name="MoreHorizontal" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {compact && (
            <DropdownMenuItem onSelect={onNewChat}>
              <Icon name="MessageCirclePlus" />
              {t("Новый чат")}
            </DropdownMenuItem>
          )}
          {onMarkAllRead && (
            <DropdownMenuItem onSelect={onMarkAllRead}>
              <Icon name="Check" />
              {t("Прочитать всё")}
            </DropdownMenuItem>
          )}
          {root && (
            <DropdownMenuItem onSelect={onNewProject}>
              <Icon name="FolderPlus" />
              {t("Новый проект")}
            </DropdownMenuItem>
          )}
          {onCreate && (
            <DropdownMenuItem onSelect={onCreate}>
              <Icon name="SectionAdd" />
              {t("Новый раздел")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onNewGroup}>
            <Icon name="Layers" />
            {t("Новая группа")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onRename}>
            <Icon name="Edit" />
            {t("Переименовать")}
          </DropdownMenuItem>
          {onToggleHidden && (
            <DropdownMenuItem onSelect={onToggleHidden}>
              <Icon name={hidden ? "Eye" : "EyeOff"} />
              {hidden ? t("Показать в дереве") : t("Скрыть из дерева")}
            </DropdownMenuItem>
          )}
          <RowSortMenu />
          {onConfigure && (
            <DropdownMenuItem onSelect={onConfigure}>
              <Icon name="SlidersHorizontal" />
              {t("Настройка")}
            </DropdownMenuItem>
          )}
          {root && (
            <DropdownMenuItem onSelect={onMove}>
              <Icon name="Folder" />
              {t("Перенести")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {root && (
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Icon name="Trash2" />
              {t("Удалить")}
            </DropdownMenuItem>
          )}
          {!root &&
            (group ? (
              <DropdownMenuItem
                variant="destructive"
                onSelect={onDeleteGroup}
              >
                <Icon name="Trash2" />
                {t("Удалить группу")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem variant="destructive" onSelect={onArchive}>
                <Icon name="Trash2" />
                {t("Удалить")}
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
function Tree(props: PluginThreadListProps) {
  const LazyDialogs = useMemo(() => getLazyTreeDialogs(), []);
  const language = useLanguage();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const { rpc, data, error, refresh } = useTree();
  const { prefs, look } = useFolderLook(data.folders);
  const listSettings = prefs.chatList;
  // Hidden projects and sections stay out of the tree unless «Show hidden» is on; their chats keep working.
  const { items, saveItem } = usePrefs();
  const showHidden = prefs.view.showHidden;
  const hiddenKey = (f: Folder, root: boolean) =>
    root ? projectKey(f.projectId) : folderKey(f.id);
  const isHidden = (f: Folder, root: boolean) =>
    items[hiddenKey(f, root)]?.hidden === true;
  const toggleHidden = (f: Folder, root: boolean) => {
    const key = hiddenKey(f, root);
    void saveItem(key, {
      ...(items[key] ?? {}),
      hidden: isHidden(f, root) ? undefined : true,
    }).catch((e) => showPluginError(e));
  };
  const { threads, projects, status } = experimental_useSidebarThreads();
  const providersState = experimental_useProviders();
  const providersById = new Map(
    providersState.status === "ready"
      ? providersState.providers.map((provider) => [provider.id, provider])
      : [],
  );
  const actions = useThreadCommands();
  const nav = useBbNavigate();
  const [modal, setModal] = useState<Modal | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [movingProject, setMovingProject] = useState<Folder | null>(null);
  const [movingChat, setMovingChat] = useState<PluginSidebarThread | null>(
    null,
  );
  const [draggedChat, setDraggedChat] = useState<PluginSidebarThread | null>(
    null,
  );
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  /** Why the row under the pointer refuses the drag; null while it accepts. */
  const [dropReason, setDropReason] = useState<string | null>(null);
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveError, setMoveError] = useState("");
  /** The chat was asked to switch its own working folder; it answers in a turn. */
  const [moveNotice, setMoveNotice] = useState("");
  const [selectedMove, setSelectedMove] = useState<{
    folder: Folder;
    root: boolean;
  } | null>(null);
  const [moveCollapsed, setMoveCollapsed] = useState<Record<string, boolean>>(
    {},
  );
  useEffect(() => {
    setSelectedMove(null);
    setMoveCollapsed({});
  }, [movingChat?.id]);
  /** Where a chat sits in the tree: its filed place, else its working folder. */
  const place = (chat: PluginSidebarThread) =>
    placeOf(chat, data.bindings, data.places);
  /**
   * Where a chat goes when filed into a tree node, or null when the node
   * cannot hold chats. Only the place in the tree changes: BB keeps a chat on
   * the environment it was created with, so its working folder stays put.
   */
  const rootForChat = (chat: PluginSidebarThread) => {
    const roots = data.roots.filter((root) => root.projectId === chat.projectId);
    return prefs.view.groupByMachine
      ? roots.find((root) => root.hostId === rootHostForThread(chat, roots))
      : roots[0];
  };
  const wrongRoot = (chat: PluginSidebarThread, folder: Folder, root: boolean) => {
    if (!root || !prefs.view.groupByMachine) return false;
    const chatRoot = rootForChat(chat);
    return !!chatRoot && chatRoot.hostId !== folder.hostId;
  };
  const moveTarget = (
    chat: PluginSidebarThread | null,
    folder: Folder,
    root: boolean,
  ) => {
    if (!chat || chat.projectId !== folder.projectId || wrongRoot(chat, folder, root))
      return null;
    return {
      threadId: chat.id,
      projectId: folder.projectId,
      folderId: root ? null : folder.id,
    };
  };
  const canMove = (
    chat: PluginSidebarThread | null,
    folder: Folder,
    root = false,
  ) => !!moveTarget(chat, folder, root);
  const deviceName = (hostId: string) =>
    data.machines.find((m) => m.id === hostId)?.name ?? hostId;
  /**
   * Why a node refuses the chat, or null when it takes it. A refusal is said
   * out loud: a row that only greys out reads as a broken drag.
   */
  const moveBlock = (
    chat: PluginSidebarThread | null,
    folder: Folder,
    root: boolean,
  ): string | null => {
    if (!chat || moveTarget(chat, folder, root)) return null;
    return chat.projectId === folder.projectId
      ? t("Чат остаётся на своём устройстве.")
      : t("Чат остаётся в своём проекте.");
  };
  /**
   * The machine a chat runs on, when it sits in a section of another one.
   *
   * Filing a chat inside its own device is just an arrangement of the tree and
   * needs no mark. A section bound to another machine is a real mismatch —
   * the folder is on the server, the chat is on the laptop — so the badge
   * names the machine the chat runs on and its tooltip the folder it works in.
   */
  const worksIn = (chat: PluginSidebarThread) => {
    const placedId = data.filed[chat.id];
    if (placedId === undefined) return undefined;
    const natural = data.bindings[chat.environment?.id ?? ""] ?? null;
    if (natural === (placedId || null)) return undefined;
    const placed = placedId
      ? data.folders.find((f) => f.id === placedId)
      : null;
    if (!placed || isGroupFolder(placed) || placed.hostId === chat.host?.id)
      return undefined;
    const folder = natural
      ? data.folders.find((f) => f.id === natural)
      : data.roots.find(
          (r) => r.projectId === chat.projectId && r.hostId === chat.host?.id,
        );
    if (!folder) return undefined;
    return {
      label: deviceName(chat.host?.id ?? folder.hostId),
      path: `${t("Работает в")} ${folder.path}`,
    };
  };
  const moveChat = async (
    chat: PluginSidebarThread,
    folder: Folder,
    root: boolean,
    fromDrop = false,
  ) => {
    const target = moveTarget(chat, folder, root);
    if (moveBusy || !target) return;
    setMoveBusy(true);
    setMoveError("");
    setMoveNotice("");
    setDraggedChat(null);
    setDropTarget(null);
    setDropReason(null);
    try {
      // Same machine: the chat's working folder follows it. BB has no plugin
      // API for that (get-bb/bb#3904), so the server asks the chat itself —
      // it owns `update_environment_directory`. Another device can only take
      // the place in the tree, because a chat cannot change machine.
      // A group has no folder: filing there changes only the tree.
      const sameDevice =
        chat.host?.id === folder.hostId && !isGroupFolder(folder);
      if (sameDevice) {
        const moved = await rpc.call("thread_move", {
          ...target,
          hostId: folder.hostId,
        });
        setMoveNotice(
          moved.asked
            ? `${t("Чат сам переключает рабочую папку:")} ${moved.path}`
            : "",
        );
      } else await rpc.call("thread_place", target);
      setMovingChat(null);
      const expandKey =
        root && prefs.view.groupByMachine
          ? `${folder.id}@${folder.hostId}`
          : folder.id;
      setCollapseRecords((old) => {
        const next = {
          ...old,
          [expandKey]: { collapsed: false, at: Date.now() },
        };
        localStorage.setItem("project-folders:collapsed", JSON.stringify(next));
        return next;
      });
      refresh();
    } catch (error) {
      setMoveError(errorText(error));
      if (!fromDrop) setMovingChat(chat);
    } finally {
      setMoveBusy(false);
    }
  };
  const unplaceChat = async (chat: PluginSidebarThread) => {
    setMoveError("");
    try {
      await rpc.call("thread_place_clear", { threadId: chat.id });
      refresh();
    } catch (error) {
      setMoveError(errorText(error));
    }
  };

  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  const [collapseRecords, setCollapseRecords] = useState<
    Record<string, CollapseRecord>
  >(() => {
    try {
      return parseCollapseState(
        localStorage.getItem("project-folders:collapsed"),
      );
    } catch {
      return {};
    }
  });

  // Chats whose branch the user folded. Everything else is open, so a new
  // branch shows its children until someone closes it.
  const [collapsedChats, setCollapsedChats] = useState<Set<string>>(() => {
    try {
      return parseCollapsedChats(localStorage.getItem(COLLAPSED_CHATS_KEY));
    } catch {
      return new Set();
    }
  });
  const saveCollapsedChats = (next: Set<string>) => {
    try {
      localStorage.setItem(COLLAPSED_CHATS_KEY, JSON.stringify([...next]));
    } catch {
      // The fold only lasts for this page when storage is blocked.
    }
  };
  const [expandedBranches, setExpandedBranches] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleChatBranch = (id: string, open: boolean) => {
    setExpandedBranches((old) => {
      const next = new Set(old);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
    setCollapsedChats((old) => {
      const next = new Set(old);
      if (open) next.add(id);
      else next.delete(id);
      saveCollapsedChats(next);
      return next;
    });
  };
  // A chat opened from outside the sidebar unfolds the branches that hide it.
  // `rows` leaves here the parents of the open chat as the tree draws them in
  // its own group (null when no rendered tree holds it), so a branch in another
  // section or behind an archived parent is never touched. The unfolding runs
  // once per newly opened chat: while the open chat stays the same, folding by
  // hand, a list update, or a parent (or the chat) missing for a moment does
  // not bring the unfolding back.
  const openChain = useRef<string[] | null>(null);
  openChain.current = null;
  const revealed = useRef("");
  const lastOpen = useRef(props.activeThreadId);
  useEffect(() => {
    // Another open chat, even none or one no tree draws, allows unfolding again.
    if (lastOpen.current !== props.activeThreadId) {
      lastOpen.current = props.activeThreadId;
      revealed.current = "";
    }
    const above = openChain.current;
    if (!props.activeThreadId || !above) return;
    if (revealed.current === props.activeThreadId) return;
    revealed.current = props.activeThreadId;
    setCollapsedChats((old) => {
      if (!above.some((a) => old.has(a))) return old;
      const next = new Set(old);
      for (const a of above) next.delete(a);
      saveCollapsedChats(next);
      return next;
    });
  });

  const isClosed = (
    f: Folder,
    root: boolean,
    recordKey = f.id,
    scopedFolders = data.folders,
    scopedThreads = threads,
  ) =>
    isSectionCollapsed({
      folderId: f.id,
      projectId: f.projectId,
      root,
      folders: scopedFolders,
      bindings: data.bindings,
      places: data.places,
      threads: scopedThreads,
      record: collapseRecords[recordKey],
      activeThreadId: props.activeThreadId,
      autoCollapseInactive: listSettings.autoCollapseInactive,
      thresholdMs: listSettings.inactiveHours * 60 * 60 * 1000,
    });

  const isProjectClosed = (pId: string) => {
    const record = collapseRecords[pId];
    return !!record?.collapsed;
  };

  const toggle = (id: string, currentlyClosed: boolean) =>
    setCollapseRecords((old) => {
      const next = {
        ...old,
        [id]: { collapsed: !currentlyClosed, at: Date.now() },
      };
      localStorage.setItem("project-folders:collapsed", JSON.stringify(next));
      return next;
    });
  const open = (f: Folder, root: boolean, hostScope?: string) => {
    if (!root && !data.roots.some((r) => r.projectId === f.projectId)) {
      actions.openNewThread({
        projectId: f.projectId,
        focusPrompt: true,
      });
      props.onNavigate();
      return;
    }
    nav.toPluginPanel("folders", {
      subPath: `chat/${f.projectId}/${root ? `root:${f.hostId}` : f.id}` +
        (!root && isGroupFolder(f) && hostScope ? "/" + encodeURIComponent(hostScope) : ""),
    });
    props.onNavigate();
  };
  const allVisibleRoots = data.roots.filter(
    (r) => showHidden || !isHidden(r, true),
  );
  /** One entry per project; per-device copies are opened from the card or composer machine control. */
  const visibleRoots = allVisibleRoots.filter(
    (r, i) => allVisibleRoots.findIndex((x) => x.projectId === r.projectId) === i,
  );
  const treeLayout = sidebarTreeLayout(prefs.view.indent);
  // On a phone the chat title gets the width: level step collapses to the
  // 7px padding + 1px guide, regardless of the desktop indent preference.
  const compact = useIsCompactViewport();
  // Inline geometry also wins over themes that restyle the legacy child margins.
  const childrenStyle: React.CSSProperties = compact
    ? {
        marginInlineStart: 0,
        marginInlineEnd: 0,
        paddingInlineStart: 7,
        paddingInlineEnd: 0,
        borderInlineStartWidth: 1,
        borderInlineEndWidth: 0,
      }
    : {
        marginInlineStart: treeLayout.guideOffset,
        marginInlineEnd: 0,
        paddingInlineStart: treeLayout.childPadding,
        paddingInlineEnd: 0,
        borderInlineStartWidth: 1,
        borderInlineEndWidth: 0,
      };
  const rows = (
    ts: readonly PluginSidebarThread[],
    group: string,
    sort = listSettings.sort,
    limit = listSettings.limit,
  ) => {
    const sorted = sortChats(ts, sort, language);
    const roots = buildChatTree(sorted, sort);
    if (props.activeThreadId)
      openChain.current =
        ancestorsInTree(roots, props.activeThreadId) ?? openChain.current;
    const listOpts = {
      limit,
      hideIdleMs: listSettings.hideIdleHours * 60 * 60 * 1000,
      activeThreadId: props.activeThreadId,
      collapsed: collapsedChats,
      expandedBranches,
    };
    const shown = visibleChatRows(roots, {
      ...listOpts,
      expanded: !!expanded[group],
    });
    const hasHidden = !!expanded[group] || shown.hasHidden;
    const nested = roots.some((root) => root.children.length > 0);
    const renderNode = ({
      node,
      depth,
      expanded: open,
      summary,
    }: ChatRow<PluginSidebarThread>): React.ReactNode => {
      const thread = node.thread;
      const branch = node.children.length > 0;
      const row = (
        <ThreadRow
          thread={thread}
          threadDisplay={listSettings.threadDisplay}
          provider={providersById.get(thread.providerId)}
          active={props.activeThreadId}
          onNavigate={props.onNavigate}
          nested={nested}
          // Every row of a nested list keeps the toggle column, at any depth:
          // without it a child's icon slides left of its parent's and the
          // tree reads as a flat list.
          reserveBranchToggle={nested}
          branch={
            branch
              ? {
                  expanded: open,
                  onToggle: () => toggleChatBranch(thread.id, open),
                  summary,
                }
              : undefined
          }
          onMove={(chat) => {
            setMoveError("");
            setMovingChat(chat);
          }}
          worksIn={worksIn(thread)}
          onUnplace={
            data.filed[thread.id] === undefined
              ? undefined
              : () => void unplaceChat(thread)
          }
          onDrag={(chat) => {
            setDraggedChat(chat);
            if (!chat) {
              setDropTarget(null);
              setDropReason(null);
            }
          }}
        />
      );
      return depth ? (
        <div
          key={thread.id}
          className="pf-branch"
          style={{
            ...childrenStyle,
            marginInlineStart:
              (compact ? 8 : treeLayout.childStep) * (depth - 1) +
              (compact ? 0 : treeLayout.guideOffset),
          }}
        >
          {row}
        </div>
      ) : (
        <Fragment key={thread.id}>{row}</Fragment>
      );
    };
    return (
      <div
        className="pf-chats"
        style={{ marginInlineStart: compact || nested ? 0 : treeLayout.chatOffset }}
      >
        {shown.rows.map(renderNode)}
        {hasHidden && (
          <button
            className="pf-show-more"
            aria-expanded={!!expanded[group]}
            onClick={() =>
              setExpanded((old) => ({ ...old, [group]: !old[group] }))
            }
          >
            <Icon name={expanded[group] ? "ChevronUp" : "ChevronDown"} />
            {expanded[group]
              ? t("Свернуть список")
              : `${t("Показать все")} (${sorted.length})`}
          </button>
        )}
      </div>
    );
  };
  const deleteGroup = async (g: Folder) => {
    if (data.folders.some((c) => c.parentId === g.id)) {
      showPluginError(
        t("Группа не пустая: сначала перенесите или заархивируйте её разделы."),
      );
      return;
    }
    if (!confirm(`${t("Удалить группу")} «${g.name}»?`)) return;
    try {
      await rpc.call("group_delete", { folderId: g.id });
      refresh();
    } catch (e) {
      showPluginError(e);
    }
  };
  const node = (
    f: Folder,
    root = false,
    hostScope?: string,
    scope?: MachineProjectScope<Folder, PluginSidebarThread>,
  ): React.ReactNode => {
    const scopedFolders = scope?.folders ?? data.folders;
    const scopedThreads = scope?.threads ?? threads;
    const nodeKey = root && hostScope ? `${f.id}@${hostScope}` : f.id;
    const level = root ? 0 : sectionLevel(data.folders, f);
    const group = !root && isGroupFolder(f);
    const children = sortFoldersByActivity(
      scopedFolders.filter(
        (c) =>
          c.projectId === f.projectId &&
          c.parentId === (root ? null : f.id) &&
          (showHidden || !isHidden(c, false)),
      ),
      {
        enabled: listSettings.sortSectionsByActivity,
        root: false,
        folders: scopedFolders,
        bindings: data.bindings,
        places: data.places,
        threads: scopedThreads,
      },
    );
    const target = { projectId: f.projectId, folderId: root ? null : f.id };
    const ts = scopedThreads.filter(
      (t) =>
        t.projectId === f.projectId && (root ? !place(t) : place(t) === f.id),
    );
    const folderClosed = isClosed(
      f,
      root,
      nodeKey,
      scopedFolders,
      scopedThreads,
    );
    const folderUnread = hasFolderUnread({
      folderId: f.id,
      projectId: f.projectId,
      root,
      folders: scopedFolders,
      bindings: data.bindings,
      places: data.places,
      threads: scopedThreads,
    });
    const folderLook = look(f.projectId, root ? null : f, hostScope);
    return (
      <div
        key={nodeKey}
        className={
          (root ? "pf-project" : "pf-folder") +
          (isHidden(f, root) ? " pf-hidden" : "")
        }
      >
        <FolderHeading
          folder={f}
          root={root}
          hidden={isHidden(f, root)}
          onToggleHidden={() => toggleHidden(f, root)}
          closed={folderClosed}
          unread={folderUnread && listSettings.boldUnread}
          highlighted={dropTarget === nodeKey}
          refused={dropTarget === nodeKey && !!dropReason}
          look={folderLook}
          group={group}
          device={(() => {
            if (root) return undefined;
            if (hostScope) {
              return !group && f.hostId !== hostScope
                ? deviceName(f.hostId)
                : undefined;
            }
            const host = foreignHost(data.folders, data.roots, f);
            return host
              ? (data.machines.find((m) => m.id === host)?.name ?? host)
              : undefined;
          })()}
          onNewGroup={() =>
            setModal({ action: "group", target, folder: f, level })
          }
          onDeleteGroup={() => void deleteGroup(f)}
          onMarkAllRead={
            folderUnread
              ? () =>
                  markFolderThreadsRead(actions.setRead, {
                    folderId: f.id,
                    projectId: f.projectId,
                    root,
                    folders: scopedFolders,
                    bindings: data.bindings,
                    places: data.places,
                    threads: scopedThreads,
                  })
              : undefined
          }
          onToggle={() => toggle(nodeKey, folderClosed)}
          onNewChat={() => open(f, root, hostScope)}
          onDragOver={(event) => {
            // A refusing row still takes the drop: the reason is worth more
            // than a dead cursor over the row the user aimed at.
            if (
              moveBusy ||
              !draggedChat ||
              draggedChat.projectId !== f.projectId
            )
              return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDropTarget(nodeKey);
            setDropReason(moveBlock(draggedChat, f, root));
          }}
          onDragLeave={(event) => {
            if (
              !(event.relatedTarget instanceof Node) ||
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              setDropTarget(null);
              setDropReason(null);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (
              !draggedChat ||
              event.dataTransfer.getData(
                "application/x-bb-project-folders-thread",
              ) !== draggedChat.id
            )
              return;
            const blocked = moveBlock(draggedChat, f, root);
            if (blocked) {
              setDraggedChat(null);
              setDropTarget(null);
              setDropReason(null);
              setMoveError(blocked);
              return;
            }
            void moveChat(draggedChat, f, root, true);
          }}
          onNewProject={() => setNewProject(true)}
          onCreate={
            root || data.roots.some((r) => r.projectId === f.projectId)
              ? () => setModal({ action: "create", target, folder: f, level })
              : undefined
          }
          onConfigure={
            root || data.roots.some((r) => r.projectId === f.projectId)
              ? () => {
                  nav.toPluginPanel("folders", {
                    subPath: `select/${f.projectId}/${
                      root ? `root:${f.hostId}` : f.id
                    }`,
                  });
                  props.onNavigate();
                }
              : undefined
          }
          onMove={() => setMovingProject(f)}
          onRename={() =>
            setModal({ action: "rename", target, folder: f, level })
          }
          onRemove={() =>
            setModal({ action: "remove", target, folder: f, level })
          }
          onArchive={() =>
            setModal({ action: "forget", target, folder: f, level })
          }
        />
        {!folderClosed && (
          <div className="pf-children" style={childrenStyle}>
            {children.map((c) => node(c, false, hostScope, scope))}
            {rows(ts, nodeKey, folderLook.sort, folderLook.limit)}
          </div>
        )}
      </div>
    );
  };
  return (
    <div
      className={
        "pf pf-tree" + (prefs.view.density === "compact" ? " pf-compact" : "")
      }
      style={
        {
          ...(compact ? {} : { "--pf-indent": `${prefs.view.indent}px` }),
          "--pf-tree-row-padding": `${TREE_ROW_PADDING}px`,
          "--pf-tree-content-padding": `${TREE_CONTENT_PADDING}px`,
          "--pf-tree-chevron-width": `${TREE_CHEVRON_WIDTH}px`,
          "--pf-tree-label-gap": `${TREE_LABEL_GAP}px`,
          "--pf-tree-marker-width": `${TREE_MARKER_WIDTH}px`,
          "--pf-tree-branch-width": `${TREE_BRANCH_TOGGLE_WIDTH}px`,
          "--pf-tree-thread-gap": `${TREE_THREAD_GAP}px`,
        } as React.CSSProperties
      }
      data-bb-ru-skip=""
      data-bb-russian-skip=""
      dir={direction()}
    >
      {/* First child button of .pf-tree: themes anchor on it (Pokecut). */}
      <Button
        variant="ghost"
        className="mb-2 w-full justify-start"
        aria-label={compact ? t("Новый проект") : undefined}
        onClick={() => setNewProject(true)}
      >
        <Icon name="FolderPlus" />
        {!compact && t("Новый проект")}
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {status === "loading" && <p>{t("Загрузка…")}</p>}
      {prefs.view.groupByMachine ? (
        <MachineSidebar
          roots={allVisibleRoots}
          machines={data.machines}
          folders={data.folders}
          threads={threads}
          bindings={data.bindings}
          places={data.places}
          childrenStyle={childrenStyle}
          isClosed={isProjectClosed}
          onToggle={toggle}
          onConfigure={(hostId) => {
            nav.toPluginPanel("folders", { subPath: "machine/" + encodeURIComponent(hostId) });
            props.onNavigate();
          }}
          renderProject={(root, scope) => node(root, true, root.hostId, scope)}
        />
      ) : visibleRoots.map((f) => node(f, true))}
      {projects
        .filter((p) => !data.roots.some((r) => r.projectId === p.id))
        .map((p) => {
          const projectClosed = isProjectClosed(p.id);
          const projectUnread = threads.some(
            (t) => t.projectId === p.id && !t.isArchived && !!t.isUnread,
          );
          const syntheticRoot: Folder = {
            id: p.id,
            projectId: p.id,
            hostId: "",
            parentId: null,
            name: p.isPersonal ? t("Без проекта") : p.name,
            path: `@group/${p.id}`,
            kind: "group",
          };
          const projectChildren = sortFoldersByActivity(
            data.folders.filter(
              (c) =>
                c.projectId === p.id &&
                c.parentId === null &&
                (showHidden || !isHidden(c, false)),
            ),
            {
              enabled: listSettings.sortSectionsByActivity,
              root: false,
              folders: data.folders,
              bindings: data.bindings,
              places: data.places,
              threads,
            },
          );
          const rootThreads = threads.filter(
            (t) => t.projectId === p.id && !place(t),
          );
          return (
            <div className="pf-project" key={p.id}>
              <div
                className={
                  "pf-heading" +
                  (dropTarget === p.id ? " pf-drop-target" : "") +
                  (dropTarget === p.id && dropReason ? " pf-drop-refused" : "")
                }
                onDragOver={(event) => {
                  if (
                    moveBusy ||
                    !draggedChat ||
                    draggedChat.projectId !== p.id
                  )
                    return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropTarget(p.id);
                  setDropReason(moveBlock(draggedChat, syntheticRoot, true));
                }}
                onDragLeave={(event) => {
                  if (
                    !(event.relatedTarget instanceof Node) ||
                    !event.currentTarget.contains(event.relatedTarget)
                  ) {
                    setDropTarget(null);
                    setDropReason(null);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (
                    !draggedChat ||
                    event.dataTransfer.getData(
                      "application/x-bb-project-folders-thread",
                    ) !== draggedChat.id
                  )
                    return;
                  const blocked = moveBlock(draggedChat, syntheticRoot, true);
                  if (blocked) {
                    setDraggedChat(null);
                    setDropTarget(null);
                    setDropReason(null);
                    setMoveError(blocked);
                    return;
                  }
                  void moveChat(draggedChat, syntheticRoot, true, true);
                }}
              >
                <button
                  className={"pf-label" + (projectUnread ? " pf-unread" : "")}
                  onClick={() => toggle(p.id, projectClosed)}
                >
                  <Icon
                    className="pf-chevron"
                    name={projectClosed ? "ChevronRight" : "ChevronDown"}
                  />
                  <span>{syntheticRoot.name}</span>
                </button>
                <button
                  className="pf-icon"
                  aria-label={t("Новый чат без проекта")}
                  onClick={() => {
                    actions.openNewThread({
                      projectId: p.id,
                      focusPrompt: true,
                    });
                    props.onNavigate();
                  }}
                >
                  <Icon name="MessageCirclePlus" />
                </button>
              </div>
              {!projectClosed && (
                <div className="pf-children" style={childrenStyle}>
                  {projectChildren.map((c) => node(c, false))}
                  {rows(rootThreads, p.id)}
                </div>
              )}
            </div>
          );
        })}
      <button
        className="pf-manage"
        onClick={() => nav.toPluginPanel("folders")}
      >
        {t("Управление разделами")}
      </button>
      {moveError && !movingChat && (
        <div role="alert" className="pf-error pf-move-notice">
          {moveError}
          <button aria-label={t("Отмена")} onClick={() => setMoveError("")}>
            <Icon name="X" />
          </button>
        </div>
      )}
      {moveNotice && !moveError && (
        <div role="status" className="pf-move-notice">
          <Icon name="FolderSync" />
          {moveNotice}
          <button aria-label={t("Отмена")} onClick={() => setMoveNotice("")}>
            <Icon name="X" />
          </button>
        </div>
      )}
      <Dialog
        open={!!movingChat}
        onOpenChange={(open) => {
          if (!open && !moveBusy) setMovingChat(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Переместить в подраздел…")}</DialogTitle>
            <DialogDescription>
              {movingChat?.title || movingChat?.titleFallback}
            </DialogDescription>
          </DialogHeader>
          <p>
            {t(
              "Выберите подраздел этого проекта. Меняется только место в дереве: чат продолжит работать в своей папке.",
            )}
          </p>
          {moveError && (
            <p role="alert" className="pf-error">
              {moveError}
            </p>
          )}
          <div className="pf-move-targets" aria-busy={moveBusy}>
            {(() => {
              // One tree per project, exactly as the sidebar draws it: a
              // section on another device still hangs under its tree parent.
              const current = movingChat ? place(movingChat) : null;
              const render = (
                folder: Folder,
                root: boolean,
                depth: number,
              ): React.ReactNode => {
                const target = moveTarget(movingChat, folder, root);
                const device = root
                  ? null
                  : foreignHost(data.folders, data.roots, folder)
                    ? deviceName(folder.hostId)
                    : null;
                const blocked = moveBlock(movingChat, folder, root);
                const selected = selectedMove?.folder.id === folder.id;
                return (
                  <div key={folder.id}>
                    <div
                      className="pf-move-tree-row"
                      // A disabled button swallows its own tooltip: the row
                      // carries the reason this destination is refused.
                      title={blocked ?? folder.path}
                      style={{ paddingInlineStart: depth * 18 }}
                    >
                      <button
                        className="pf-icon"
                        aria-label={folder.name}
                        aria-expanded={!moveCollapsed[folder.id]}
                        onClick={() =>
                          setMoveCollapsed((old) => ({
                            ...old,
                            [folder.id]: !old[folder.id],
                          }))
                        }
                      >
                        <Icon
                          name={
                            moveCollapsed[folder.id]
                              ? "ChevronRight"
                              : "ChevronDown"
                          }
                        />
                      </button>
                      <button
                        className={
                          "pf-move-target" + (selected ? " pf-selected" : "")
                        }
                        disabled={moveBusy || !target}
                        onClick={() => {
                          setSelectedMove({ folder, root });
                        }}
                        title={folder.path}
                      >
                        <Icon name="Folder" />
                        <span>{folder.name}</span>
                        {device && (
                          <span className="pf-host-badge">{device}</span>
                        )}
                        {(root ? !current : current === folder.id) && (
                          <span className="pf-host-badge">
                            {t("Сейчас здесь")}
                          </span>
                        )}
                        {selected && <Icon name="Check" />}
                      </button>
                    </div>
                    {!moveCollapsed[folder.id] &&
                      data.folders
                        .filter(
                          (child) =>
                            child.projectId === folder.projectId &&
                            child.parentId === (root ? null : folder.id),
                        )
                        .map((child) => render(child, false, depth + 1))}
                  </div>
                );
              };
              const root =
                (movingChat ? rootForChat(movingChat) : undefined) ??
                (() => {
                  const p = projects.find(
                    (x) => x.id === movingChat?.projectId,
                  );
                  return p
                    ? {
                        id: p.id,
                        projectId: p.id,
                        hostId: "",
                        parentId: null,
                        name: p.isPersonal ? t("Без проекта") : p.name,
                        path: `@group/${p.id}`,
                        kind: "group" as const,
                      }
                    : undefined;
                })();
              return root ? render(root, true, 0) : null;
            })()}
          </div>
          {selectedMove && !selectedMove.root && (
            <p className="pf-folder-path">{selectedMove.folder.path}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={moveBusy}
              onClick={() => setMovingChat(null)}
            >
              {t("Отмена")}
            </Button>
            <Button
              disabled={moveBusy || !selectedMove}
              onClick={() => {
                if (movingChat && selectedMove)
                  void moveChat(
                    movingChat,
                    selectedMove.folder,
                    selectedMove.root,
                  );
              }}
            >
              {moveBusy ? t("Перенос чата…") : t("Перенести")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Suspense fallback={null}>
        {movingProject && (
          <LazyDialogs.MoveDialog
            folder={movingProject}
            onClose={() => setMovingProject(null)}
            onMoved={refresh}
          />
        )}
        {newProject && (
          <LazyDialogs.ProjectDialog
            defaultHostId={data.roots[0]?.hostId}
            open={newProject}
            onClose={() => setNewProject(false)}
            onCreated={refresh}
          />
        )}
        {modal && (
          <LazyDialogs.FolderDialog
            modal={modal}
            onClose={() => setModal(null)}
            onCreated={refresh}
          />
        )}
      </Suspense>
    </div>
  );
}

export default definePluginApp((app) => {
  const LazyPanel = experimental_lazy(
    () => import("./src/modules/management/ui/panel-page"),
  );
  const LazySettingsSection = experimental_lazy(
    () => import("./src/modules/management/ui/settings-page"),
  );
  app.slots.experimental_threadHeaderRow({
    id: "section-label",
    component: ThreadSectionLabel,
  });
  app.slots.experimental_threadList({
    id: "tree",
    title: t("Проекты и разделы"),
    description: t("Дерево папок и чатов"),
    component: Tree,
  });
  app.slots.navPanel({
    id: "folders",
    path: "folders",
    title: t("Проекты и разделы"),
    icon: "Folder",
    component: LazyPanel,
  });
  app.slots.settingsSection({
    id: "settings",
    component: LazySettingsSection,
  });
  // The tree inside BB's own New thread screen: its environment picker renders
  // this beside "Project section".
  app.slots.experimental_environmentProviderInputs({
    environmentProviderId: SECTION_ENVIRONMENT_ID,
    component: SectionEnvironmentInputs,
  });
  // BB's own New thread screen names the project and stops there; this says
  // which section folder the chat will actually start in.
  app.composer.customize({
    id: "section-line",
    scopes: ["new-thread"],
    // The section choice lives in BB's project chip. The one-click Section
    // control is only a fallback for when that chip cannot be found, and it
    // renders nothing otherwise — so it is a banner, not an action: an empty
    // action still takes a plugin slot and can leave BB's action overflow
    // menu open on nothing.
    banners: [
      // Renders nothing of its own: it puts the tree into BB's project chip,
      // where the choice of place belongs.
      { id: "project-chip", chrome: "bare", component: ComposerProjectChip },
      {
        id: "section-picker",
        chrome: "bare",
        component: SectionComposerAction,
      },
      { id: "section", chrome: "bare", component: ComposerSectionBanner },
    ],
  });
});
