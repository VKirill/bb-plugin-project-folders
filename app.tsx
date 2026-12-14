import { ThreadSectionLabel } from "./thread-section-label";
import { useChatSettings } from "./chat-settings";
import { Glyph, rowDecoration, useFolderLook } from "./appearance";
import { usePrefs } from "./prefs-store";
import {
  folderKey,
  machineKey,
  projectGroupKey,
  projectKey,
  type FolderNotificationChoice,
} from "./preferences";
import {
  groupRootsByMachine,
  MachineSidebar,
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
  boundWorkEnvironmentId,
  collectFolderThreads,
  collectSubtreeFolderIds,
  displayProjectOf,
  naturalPlaceOf,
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
  branchParentIds,
  buildChatTree,
  includeMatchedBranches,
  parseCollapsedChats,
  visibleChatRows,
  type ChatRow,
  type ChatTreePriority,
} from "./chat-tree";
import { threadStatus } from "./thread-status";
import { t, useLanguage, direction } from "./i18n";
import {
  Fragment,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useRef,
} from "react";
import {
  definePluginApp,
  experimental_lazy,
  useBbNavigate,
  experimental_useProviders,
  useSidebarSplitLayout,
  type PluginSidebarSplitPane,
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
import { Icon } from "./components/ui/icon";
import { useIsCompactViewport } from "./components/ui/hooks/use-compact-viewport";
import { RepoLink } from "./src/modules/repo-hosting/ui";
import {
  foreignHost,
  isGroupFolder,
  sectionLevel,
  useTreeWithThreads,
  type Modal,
} from "./src/modules/tree-data";
import {
  markFolderThreadsRead,
  registerSidebarThreadActions,
  showSidebarNotice,
  SidebarNotice,
  useThreadCommands,
} from "./src/modules/sidebar-actions";
import {
  createSelectionStore,
  useSelectionDismiss,
  useSelectionState,
} from "./src/modules/sidebar-selection";
import {
  DragGhost,
  dropReasonText,
  evaluateDrop,
  moveChats,
  rootForChat,
  usePointerDrag,
  type DropTargetEntry,
} from "./src/modules/sidebar-dnd";
import { showPluginError } from "./src/shared/ui/notify";
import { pfDebug } from "./src/shared/ui/debug-log";
import { hasRuntimeMember } from "./src/shared/ui/runtime";
import { SplitMiniMap, ThreadRow } from "./src/modules/chat-list";
import {
  resolveFolderNotification,
  resolveProjectGroupNotification,
  type ResolvedFolderNotification,
} from "./src/modules/notifications/models/cascade";
import {
  AssignProjectGroupDialog,
  isProjectGroupHidden,
  partitionProjectsByGroup,
  ProjectGroupAppearanceDialog,
  ProjectGroupFormDialog,
  ProjectGroupHeading,
  resolveProjectGroupStyle,
  type ProjectGroup,
  type ProjectGroupFormTarget,
} from "./src/modules/project-groups";
import {
  FolderMutedBadge,
  FolderNotificationsMenu,
  usePushNotificationsAvailable,
} from "./src/modules/notifications/ui/folder-notifications-menu";
import {
  PaginationSentinel,
  useThreadPages,
  WindowedRows,
} from "./src/modules/sidebar-window";
import {
  filterVisibleRecentThreads,
  partitionVisibleSections,
  RECENT_CHATS_GROUP_KEY,
  RECENT_CHATS_LIMIT,
  RecentChatsView,
  resolveSidebarViewMode,
  SidebarViewSwitcher,
  viewPatchForMode,
  type SidebarViewMode,
} from "./src/modules/sidebar-view";
import {
  AttentionBellIcon,
  AttentionCounter,
} from "./src/modules/attention";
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
const BULK_SNAPSHOT_KEY = "project-folders:bulk-collapse-snapshot";
type BulkCollapseSnapshot = {
  collapseRecords?: Record<string, CollapseRecord>;
  openFolderIds?: string[];
  collapsedChats: string[];
  expandedBranches: string[];
  expanded?: Record<string, boolean>;
};
type BulkSnapshots = Partial<Record<SidebarViewMode, BulkCollapseSnapshot>>;
function parseBulkSnapshots(raw: string | null): BulkSnapshots {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    const out: BulkSnapshots = {};
    for (const key of ["tree", "machines", "chats"] as const) {
      const item = parsed[key];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      out[key] = {
        collapseRecords:
          obj.collapseRecords &&
          typeof obj.collapseRecords === "object" &&
          !Array.isArray(obj.collapseRecords)
            ? parseCollapseState(JSON.stringify(obj.collapseRecords))
            : undefined,
        openFolderIds: Array.isArray(obj.openFolderIds)
          ? obj.openFolderIds.filter((v): v is string => typeof v === "string")
          : undefined,
        collapsedChats: Array.isArray(obj.collapsedChats)
          ? obj.collapsedChats.filter((v): v is string => typeof v === "string")
          : [],
        expandedBranches: Array.isArray(obj.expandedBranches)
          ? obj.expandedBranches.filter(
              (v): v is string => typeof v === "string",
            )
          : [],
        expanded:
          obj.expanded &&
          typeof obj.expanded === "object" &&
          !Array.isArray(obj.expanded)
            ? Object.fromEntries(
                Object.entries(obj.expanded as Record<string, unknown>).filter(
                  ([, v]) => typeof v === "boolean",
                ) as [string, boolean][],
              )
            : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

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
  dropKey,
  onNewProject,
  onAssignProjectGroup,
  onCreate,
  onConfigure,
  onMove,
  onRename,
  onRemove,
  onArchive,
  hidden = false,
  onToggleHidden,
  onMarkAllRead,
  onCollapseBranch,
  onExpandBranch,
  splitRollupPanes,
  notifications,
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
  dropKey: string;
  onNewProject: () => void;
  onAssignProjectGroup?: () => void;
  onCreate?: () => void;
  onConfigure?: () => void;
  onMove: () => void;
  onRename: () => void;
  onRemove: () => void;
  onArchive: () => void;
  onMarkAllRead?: () => void;
  onCollapseBranch?: () => void;
  onExpandBranch?: () => void;
  splitRollupPanes?: readonly PluginSidebarSplitPane[];
  notifications?: {
    resolved: ResolvedFolderNotification;
    busy?: boolean;
    onSelect: (level: FolderNotificationChoice) => void;
  };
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
      data-pf-drop-key={dropKey}
      style={row.style}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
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
        {notifications && (
          <FolderMutedBadge resolved={notifications.resolved} />
        )}
        {device && <span className="pf-host-badge">{device}</span>}
        {closed && splitRollupPanes && (
          <SplitMiniMap
            panes={splitRollupPanes}
            className="pf-folder-split-rollup"
          />
        )}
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
          {onExpandBranch && (
            <DropdownMenuItem onSelect={onExpandBranch}>
              <Icon name="ChevronsDown" />
              {t("Развернуть ветку")}
            </DropdownMenuItem>
          )}
          {onCollapseBranch && (
            <DropdownMenuItem onSelect={onCollapseBranch}>
              <Icon name="ChevronsUp" />
              {t("Свернуть ветку")}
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
          {notifications && (
            <FolderNotificationsMenu
              resolved={notifications.resolved}
              busy={notifications.busy}
              onSelect={notifications.onSelect}
            />
          )}
          {onConfigure && (
            <DropdownMenuItem onSelect={onConfigure}>
              <Icon name="SlidersHorizontal" />
              {t("Настройка")}
            </DropdownMenuItem>
          )}
          {root && onAssignProjectGroup && (
            <DropdownMenuItem onSelect={onAssignProjectGroup}>
              <Icon name="MoveTo" />
              {t("Переместить в группу проектов…")}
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
  const [expandedSections, setExpandedSections] = useState<
    Record<string, boolean>
  >({});
  const {
    threads,
    projects,
    status,
    hasMorePages,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    fetchAllPages,
  } = useThreadPages();
  const { rpc, data, error, refresh } = useTreeWithThreads(threads);
  const { prefs, look } = useFolderLook(data.folders);
  const listSettings = prefs.chatList;
  // Hidden projects and sections stay out of the tree unless «Show hidden» is on; their chats keep working.
  const {
    items,
    savePrefs,
    saveItem,
    saveFolderNotifications,
    saveProjectGroupNotifications,
  } = usePrefs();
  const activeViewMode = resolveSidebarViewMode(prefs.view);
  const [unreadFilter, setUnreadFilter] = useState(false);
  const [busyFilter, setBusyFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const handleViewModeChange = (mode: SidebarViewMode) => {
    void savePrefs({
      ...prefs,
      view: { ...prefs.view, ...viewPatchForMode(mode) },
    }).catch((e) => showPluginError(e));
  };
  const pushNotificationsAvailable = usePushNotificationsAvailable();
  const [busyNotificationKey, setBusyNotificationKey] = useState<string | null>(
    null,
  );
  const updateFolderNotifications = (
    f: Folder,
    root: boolean,
    level: FolderNotificationChoice,
  ) => {
    const key = root ? projectKey(f.projectId) : folderKey(f.id);
    setBusyNotificationKey(key);
    void saveFolderNotifications(f.projectId, root ? null : f.id, level)
      .catch((e) => showPluginError(e))
      .finally(() => {
        setBusyNotificationKey((current) => (current === key ? null : current));
      });
  };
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
  const splitLayout = hasRuntimeMember("useSidebarSplitLayout")
    ? useSidebarSplitLayout()
    : null;
  const providersState = experimental_useProviders();
  const providersById = new Map(
    providersState.status === "ready"
      ? providersState.providers.map((provider) => [provider.id, provider])
      : [],
  );
  const actions = useThreadCommands();
  const nav = useBbNavigate();
  const selectionStore = useMemo(() => createSelectionStore(), []);
  const selection = useSelectionState(selectionStore);
  useSelectionDismiss(selectionStore, props.experimental_scrollElement);
  const selectedIdSet = useMemo(() => new Set(selection.ids), [selection.ids]);
  const threadsById = useMemo(
    () => new Map(threads.map((item) => [item.id, item])),
    [threads],
  );
  const bulkTargets = useMemo(() => {
    if (selection.ids.length < 2) return undefined;
    const resolved = selection.ids
      .map((id) => threadsById.get(id))
      .filter((item): item is PluginSidebarThread => Boolean(item));
    return resolved.length >= 2 ? resolved : undefined;
  }, [selection.ids, threadsById]);
  const treeRef = useRef<HTMLDivElement>(null);
  const groupRowsRef = useRef<Map<string, string[]>>(new Map());
  groupRowsRef.current = new Map();
  const visibleOrderRef = useRef<string[]>([]);
  const getVisibleOrder = (): string[] => {
    const container = treeRef.current;
    if (!container) return visibleOrderRef.current;
    const ordered: string[] = [];
    const groups = Array.from(
      container.querySelectorAll<HTMLElement>("[data-pf-chat-group]"),
    );
    for (const el of groups) {
      const key = el.dataset.pfChatGroup;
      if (!key) continue;
      const ids = groupRowsRef.current.get(key);
      if (ids) ordered.push(...ids);
    }
    return ordered;
  };
  const dropTargetsRef = useRef<Map<string, DropTargetEntry>>(new Map());
  dropTargetsRef.current = new Map();
  useLayoutEffect(() => {
    visibleOrderRef.current = getVisibleOrder();
  });
  useEffect(() => {
    if (selectionStore.getState().ids.length === 0) return;
    selectionStore.prune(new Set(getVisibleOrder()));
  });
  const [modal, setModal] = useState<Modal | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [projectGroupForm, setProjectGroupForm] =
    useState<ProjectGroupFormTarget | null>(null);
  const [assigningProject, setAssigningProject] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [stylingProjectGroup, setStylingProjectGroup] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [movingProject, setMovingProject] = useState<Folder | null>(null);
  const [movingChats, setMovingChats] = useState<readonly PluginSidebarThread[]>(
    [],
  );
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
  const movingChatsKey = movingChats.map((chat) => chat.id).join(",");
  useEffect(() => {
    setSelectedMove(null);
    setMoveCollapsed({});
  }, [movingChatsKey]);
  const loggedWorkEnvRef = useRef<Set<string>>(new Set());
  /** Where a chat sits in the tree: its filed place, else its working folder. */
  const place = (chat: PluginSidebarThread) => {
    const resolved = placeOf(chat, data.bindings, data.places);
    const workEnvId = boundWorkEnvironmentId(chat, data.bindings);
    if (workEnvId) {
      const logKey = `${chat.id}:${workEnvId}`;
      if (!loggedWorkEnvRef.current.has(logKey)) {
        loggedWorkEnvRef.current.add(logKey);
        pfDebug("placement", "work-environment", {
          threadId: chat.id,
          environmentId: workEnvId,
        });
      }
    }
    return resolved;
  };
  const displayProject = (chat: PluginSidebarThread) =>
    displayProjectOf(chat, data.folders, data.bindings, data.places);
  const dropContext = useMemo(
    () => ({
      roots: data.roots,
      groupByMachine: prefs.view.groupByMachine,
    }),
    [data.roots, prefs.view.groupByMachine],
  );
  const deviceName = (hostId: string) =>
    data.machines.find((m) => m.id === hostId)?.name ?? hostId;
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
    const natural = naturalPlaceOf(chat, data.bindings);
    if (natural === (placedId || null)) return undefined;
    const placed = placedId
      ? data.folders.find((f) => f.id === placedId)
      : null;
    if (!placed || isGroupFolder(placed) || placed.hostId === chat.host?.id)
      return undefined;
    const folder = natural
      ? data.folders.find((f) => f.id === natural)
      : data.roots.find(
          (r) =>
            r.projectId === displayProject(chat) && r.hostId === chat.host?.id,
        );
    if (!folder) return undefined;
    return {
      label: deviceName(chat.host?.id ?? folder.hostId),
      path: `${t("Работает в")} ${folder.path}`,
    };
  };
  const performMoveChats = async (
    chatsToMove: readonly PluginSidebarThread[],
    folder: Folder,
    root: boolean,
    fromDrop = false,
  ) => {
    if (moveBusy || chatsToMove.length === 0) return;
    setMoveBusy(true);
    setMoveError("");
    setMoveNotice("");
    try {
      const result = await moveChats({
        rpc: rpc as Parameters<typeof moveChats>[0]["rpc"],
        chats: chatsToMove,
        folder,
        root,
        context: dropContext,
      });
      if (result.moved === 0 && result.failures.length === 0) {
        if (result.refusalReason) setMoveError(result.refusalReason);
        return;
      }
      if (result.moved > 0) {
        const expandKey =
          root && prefs.view.groupByMachine
            ? `${folder.id}@${folder.hostId}`
            : folder.id;
        clearModeSnapshot();
        setCollapseRecords((old) => {
          const next = {
            ...old,
            [expandKey]: { collapsed: false, at: Date.now() },
          };
          try {
            localStorage.setItem(
              "project-folders:collapsed",
              JSON.stringify(next),
            );
          } catch {
            // Keep the state for this page when storage is blocked.
          }
          return next;
        });
        setMovingChats([]);
        if (chatsToMove.length >= 2) {
          selectionStore.clear();
          showSidebarNotice(
            t("Перемещено {moved} из {total}")
              .replace("{moved}", String(result.moved))
              .replace("{total}", String(result.total)),
          );
        } else if (result.askedPaths[0]) {
          setMoveNotice(
            `${t("Чат сам переключает рабочую папку:")} ${result.askedPaths[0]}`,
          );
        }
        refresh();
      }
      if (result.failures.length > 0) {
        const first = result.failures[0]!;
        setMoveError(first.error);
        if (!fromDrop && result.moved === 0) setMovingChats(chatsToMove);
      }
    } finally {
      setMoveBusy(false);
    }
  };
  const unplaceChats = async (chatsToUnplace: readonly PluginSidebarThread[]) => {
    setMoveError("");
    const filed = chatsToUnplace.filter(
      (chat) => data.filed[chat.id] !== undefined,
    );
    if (filed.length === 0) return;
    let firstError: unknown = null;
    let cleared = 0;
    for (const chat of filed) {
      try {
        await rpc.call("thread_place_clear", { threadId: chat.id });
        cleared += 1;
      } catch (error) {
        firstError ??= error;
      }
    }
    if (cleared > 0) {
      if (chatsToUnplace.length >= 2) selectionStore.clear();
      refresh();
    }
    if (firstError) setMoveError(errorText(firstError));
  };
  const pointerDrag = usePointerDrag({
    scrollElement: props.experimental_scrollElement,
    disabled: moveBusy,
    context: dropContext,
    getDropTarget: (key) => dropTargetsRef.current.get(key),
    onDrop: (draggedThreads, target, evaluation) => {
      if (evaluation.status === "none") {
        const reason = dropReasonText(evaluation.reasonCode);
        if (reason) setMoveError(reason);
        return;
      }
      void performMoveChats(draggedThreads, target.folder, target.root, true);
    },
  });
  const activeDropKey = pointerDrag.activeDrag?.outsideSidebar
    ? null
    : (pointerDrag.activeDrag?.dropKey ?? null);
  const activeDropRefused =
    pointerDrag.activeDrag?.evaluation?.status === "none";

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
  const [bulkSnapshots, setBulkSnapshots] = useState<BulkSnapshots>(() => {
    try {
      return parseBulkSnapshots(localStorage.getItem(BULK_SNAPSHOT_KEY));
    } catch {
      return {};
    }
  });
  const saveBulkSnapshots = (next: BulkSnapshots) => {
    try {
      if (Object.keys(next).length)
        localStorage.setItem(BULK_SNAPSHOT_KEY, JSON.stringify(next));
      else localStorage.removeItem(BULK_SNAPSHOT_KEY);
    } catch {
      // Keep the snapshot for this page when storage is blocked.
    }
  };
  const clearModeSnapshot = () => {
    setBulkSnapshots((old) => {
      if (!old[activeViewMode]) return old;
      const next = { ...old };
      delete next[activeViewMode];
      saveBulkSnapshots(next);
      return next;
    });
  };
  const toggleChatBranch = (id: string, open: boolean) => {
    clearModeSnapshot();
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

  const toggle = (id: string, currentlyClosed: boolean) => {
    clearModeSnapshot();
    setCollapseRecords((old) => {
      const next = {
        ...old,
        [id]: { collapsed: !currentlyClosed, at: Date.now() },
      };
      try {
        localStorage.setItem("project-folders:collapsed", JSON.stringify(next));
      } catch {
        // Keep the fold for this page when storage is blocked.
      }
      return next;
    });
  };
  const setFoldersCollapsed = (ids: readonly string[], collapsed: boolean) => {
    if (!ids.length) return;
    const now = Date.now();
    setCollapseRecords((old) => {
      const next = { ...old };
      for (const id of ids) next[id] = { collapsed, at: now };
      try {
        localStorage.setItem("project-folders:collapsed", JSON.stringify(next));
      } catch {
        // Keep the fold for this page when storage is blocked.
      }
      return next;
    });
    if (collapsed) {
      const drop = new Set(ids);
      setExpanded((old) => {
        let changed = false;
        const next: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(old)) {
          if (drop.has(k)) changed = true;
          else next[k] = v;
        }
        return changed ? next : old;
      });
    }
  };
  const setChatBranchesCollapsed = (
    ids: readonly string[],
    collapsed: boolean,
  ) => {
    if (!ids.length) return;
    if (collapsed) {
      setExpandedBranches((old) => {
        let changed = false;
        const next = new Set(old);
        for (const id of ids) {
          if (next.delete(id)) changed = true;
        }
        return changed ? next : old;
      });
    }
    setCollapsedChats((old) => {
      const next = new Set(old);
      for (const id of ids) {
        if (collapsed) next.add(id);
        else next.delete(id);
      }
      saveCollapsedChats(next);
      return next;
    });
  };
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
  const listed = filterVisibleRecentThreads(threads, {
    folders: data.folders,
    bindings: data.bindings,
    places: data.places,
    items,
    showHidden,
    projectGroupMembers: data.projectGroupMembers,
  });
  const isWorkingChat = (c: PluginSidebarThread) =>
    !c.isArchived && threadStatus(c) === "working";
  // Keep every unread chat (including unread-error and waiting-for-input with
  // isUnread) reachable in Unread, while keeping active working chats strictly
  // in Working so the two chips never overlap.
  const isUnreadChat = (c: PluginSidebarThread) =>
    !c.isArchived && !!c.isUnread && threadStatus(c) !== "working";
  const unreadTotal = listed.filter(isUnreadChat).length;
  const busyTotal = listed.filter(isWorkingChat).length;
  // Turns itself off once everything is read/idle, so a new event never re-enables it.
  useEffect(() => {
    if (unreadFilter && !unreadTotal) setUnreadFilter(false);
    if (busyFilter && !busyTotal) setBusyFilter(false);
  }, [unreadFilter, unreadTotal, busyFilter, busyTotal]);
  const unreadOnly = unreadFilter && unreadTotal > 0;
  const busyOnly = busyFilter && busyTotal > 0;
  const needle = searchQuery.trim().toLowerCase();
  const searching = needle.length > 0;
  const statusFilter = unreadOnly || busyOnly;
  const filtering = statusFilter || searching;
  const chatsView = activeViewMode === "chats";
  const machinesView = activeViewMode === "machines";
  const matchesThreadSearch = (c: PluginSidebarThread) =>
    (c.title || c.titleFallback || "").toLowerCase().includes(needle);
  const folderById = new Map(data.folders.map((f) => [f.id, f]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const otherProjects = projects.filter(
    (p) => !data.roots.some((r) => r.projectId === p.id),
  );
  const otherProjectIds = new Set(otherProjects.map((p) => p.id));
  const visibleProjectIds = new Set([
    ...visibleRoots.map((r) => r.projectId),
    ...otherProjects.map((p) => p.id),
  ]);
  const isFolderVisible = (f: Folder): boolean => {
    if (!visibleProjectIds.has(f.projectId)) return false;
    if (showHidden) return true;
    const seen = new Set<string>();
    let cur: Folder | undefined = f;
    while (cur && !seen.has(cur.id)) {
      if (isHidden(cur, false)) return false;
      seen.add(cur.id);
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return true;
  };
  const visibleFolders = data.folders.filter(isFolderVisible);
  const rootByProject = new Map(visibleRoots.map((r) => [r.projectId, r]));
  const sameTreeGroup = chatsView
    ? undefined
    : (a: PluginSidebarThread, b: PluginSidebarThread) => {
        const pa = displayProject(a) || "";
        const pb = displayProject(b) || "";
        if (pa !== pb) return false;
        return otherProjectIds.has(pa) || place(a) === place(b);
      };
  // Keep whole thread branches (root + all descendants) when any chat in the
  // branch matches Unread or Working, so sub-threads stay visible in context.
  // The currently open chat stays visible under Unread without pulling in an
  // entire unrelated read branch.
  const shownThreads = (() => {
    if (unreadOnly) {
      const matched = includeMatchedBranches(
        listed,
        isUnreadChat,
        sameTreeGroup,
      );
      if (
        !searching &&
        props.activeThreadId &&
        !matched.some((c) => c.id === props.activeThreadId)
      ) {
        const active = listed.find(
          (c) => !c.isArchived && c.id === props.activeThreadId,
        );
        if (active) return [...matched, active];
      }
      return matched;
    }
    if (busyOnly) {
      return includeMatchedBranches(listed, isWorkingChat, sameTreeGroup);
    }
    return threads;
  })();
  const partitionedGroups =
    !chatsView && !machinesView
      ? partitionProjectsByGroup(
          visibleRoots,
          data.projectGroups,
          data.projectGroupMembers,
        )
      : null;
  const visibleMachineGroups = machinesView
    ? groupRootsByMachine(
        allVisibleRoots,
        data.machines,
        prefs.view.machineOrder,
      ).filter((m) => showHidden || items[machineKey(m.id)]?.hidden !== true)
    : [];
  const closedById = new Map<string, boolean>();
  if (!chatsView && !filtering) {
    if (machinesView) {
      for (const m of visibleMachineGroups) {
        const mKey = `machine:${m.id}`;
        closedById.set(mKey, isProjectClosed(mKey));
      }
      for (const r of allVisibleRoots) {
        const rKey = `${r.id}@${r.hostId}`;
        closedById.set(rKey, isClosed(r, true, rKey));
      }
    } else {
      for (const { group } of partitionedGroups?.grouped ?? []) {
        if (!showHidden && isProjectGroupHidden(group.id, items)) continue;
        const gKey = `pg:${group.id}`;
        closedById.set(gKey, isProjectClosed(gKey));
      }
      for (const r of visibleRoots) closedById.set(r.id, isClosed(r, true));
    }
    for (const f of visibleFolders) closedById.set(f.id, isClosed(f, false));
    for (const p of otherProjects) closedById.set(p.id, isProjectClosed(p.id));
  }
  const groupKeyForProject = (projectId: string): string | null => {
    if (machinesView) return null;
    const gId = data.projectGroupMembers[projectId];
    return gId ? `pg:${gId}` : null;
  };
  const isAncestorsOpen = (f: Folder): boolean => {
    if (machinesView) {
      const mKey = `machine:${f.hostId}`;
      if (closedById.get(mKey)) return false;
      const root = allVisibleRoots.find(
        (r) => r.projectId === f.projectId && r.hostId === f.hostId,
      );
      if (root && closedById.get(`${root.id}@${root.hostId}`)) return false;
    } else {
      const gKey = groupKeyForProject(f.projectId);
      if (gKey && closedById.get(gKey)) return false;
      const root = rootByProject.get(f.projectId);
      if (root && closedById.get(root.id)) return false;
      if (!root && otherProjectIds.has(f.projectId) && closedById.get(f.projectId))
        return false;
    }
    const seen = new Set<string>();
    let cur = f.parentId ? folderById.get(f.parentId) : undefined;
    while (cur && !seen.has(cur.id)) {
      if (closedById.get(cur.id)) return false;
      seen.add(cur.id);
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return true;
  };
  const threadsByGroup = new Map<string, PluginSidebarThread[]>();
  if (!chatsView) {
    for (const c of threads) {
      const proj = displayProject(c) || "";
      const p = place(c);
      const validFolder = Boolean(p) && folderById.has(p!);
      const key = validFolder
        ? `folder:${p}`
        : otherProjectIds.has(proj)
          ? `other:${proj}`
          : `root:${proj}`;
      const list = threadsByGroup.get(key);
      if (list) list.push(c);
      else threadsByGroup.set(key, [c]);
    }
  }
  const branchParentsByGroup = new Map<string, string[]>();
  for (const [key, list] of threadsByGroup) {
    const ids = branchParentIds(list);
    if (ids.length) branchParentsByGroup.set(key, ids);
  }
  const recentChatsShown = chatsView
    ? visibleChatRows(
        buildChatTree(
          sortChats(listed, "activity", language),
          "activity",
          "recent-first",
        ),
        {
          limit: RECENT_CHATS_LIMIT,
          hideIdleMs: 0,
          activeThreadId: props.activeThreadId,
          collapsed: collapsedChats,
          expandedBranches,
          expanded: !!expanded[RECENT_CHATS_GROUP_KEY],
        },
      )
    : null;
  const hasPersonalOther = otherProjects.some((p) => p.isPersonal);
  const unplacedBucketThreads =
    !chatsView && !hasPersonalOther
      ? threads.filter((t) => {
          if (t.isArchived || (displayProject(t) || "")) return false;
          const p = place(t);
          return !p || !folderById.has(p);
        })
      : [];
  const allFolderTargets =
    chatsView || filtering
      ? []
      : [
          ...(machinesView
            ? [
                ...visibleMachineGroups.map((m) => {
                  const id = `machine:${m.id}`;
                  return { id, closed: !!closedById.get(id), rendered: true };
                }),
                ...allVisibleRoots.map((r) => {
                  const id = `${r.id}@${r.hostId}`;
                  return {
                    id,
                    closed: !!closedById.get(id),
                    rendered: !closedById.get(`machine:${r.hostId}`),
                  };
                }),
              ]
            : [
                ...(partitionedGroups?.grouped ?? [])
                  .filter(
                    ({ group }) =>
                      showHidden || !isProjectGroupHidden(group.id, items),
                  )
                  .map(({ group }) => {
                    const id = `pg:${group.id}`;
                    return { id, closed: !!closedById.get(id), rendered: true };
                  }),
                ...visibleRoots.map((f) => {
                  const gKey = groupKeyForProject(f.projectId);
                  return {
                    id: f.id,
                    closed: !!closedById.get(f.id),
                    rendered: !gKey || !closedById.get(gKey),
                  };
                }),
              ]),
          ...visibleFolders.map((f) => ({
            id: f.id,
            closed: !!closedById.get(f.id),
            rendered: isAncestorsOpen(f),
          })),
          ...otherProjects.map((p) => ({
            id: p.id,
            closed: !!closedById.get(p.id),
            rendered: true,
          })),
          ...(unplacedBucketThreads.length > 0
            ? [
                {
                  id: "__pf_unplaced__",
                  closed: isProjectClosed("__pf_unplaced__"),
                  rendered: true,
                },
              ]
            : []),
        ];
  const allThreadBranchIds = (() => {
    if (chatsView) {
      return (recentChatsShown?.rows ?? [])
        .filter((r) => r.node.children.length > 0)
        .map((r) => r.node.thread.id);
    }
    const ids = new Set<string>();
    for (const r of visibleRoots) {
      for (const id of branchParentsByGroup.get(`root:${r.projectId}`) ?? [])
        ids.add(id);
    }
    for (const f of visibleFolders) {
      for (const id of branchParentsByGroup.get(`folder:${f.id}`) ?? [])
        ids.add(id);
    }
    for (const p of otherProjects) {
      for (const id of branchParentsByGroup.get(`other:${p.id}`) ?? [])
        ids.add(id);
    }
    for (const id of branchParentIds(unplacedBucketThreads)) ids.add(id);
    return [...ids];
  })();
  const filterVisibleBranches = (
    parents: readonly string[],
    groupIds: ReadonlySet<string>,
  ): string[] => {
    if (!parents.length || !collapsedChats.size) return [...parents];
    const memo = new Map<string, boolean>();
    const isVisible = (id: string): boolean => {
      const path: string[] = [];
      const seen = new Set<string>();
      let cur: string | null = id;
      let visible = true;
      while (cur && groupIds.has(cur) && !seen.has(cur)) {
        if (memo.has(cur)) {
          visible = memo.get(cur)!;
          break;
        }
        seen.add(cur);
        path.push(cur);
        const parent: string | null =
          threadsById.get(cur)?.parentThreadId ?? null;
        if (parent && groupIds.has(parent) && collapsedChats.has(parent)) {
          visible = false;
          break;
        }
        cur = parent;
      }
      for (const nodeId of path) memo.set(nodeId, visible);
      return visible;
    };
    return parents.filter(isVisible);
  };
  const visibleThreadBranchIds = (() => {
    if (chatsView || filtering) return [];
    const ids = new Set<string>();
    const addVisibleFromGroup = (key: string) => {
      const parents = branchParentsByGroup.get(key);
      if (!parents?.length) return;
      const groupIds = new Set(
        (threadsByGroup.get(key) ?? [])
          .filter((c) => !c.isArchived)
          .map((c) => c.id),
      );
      for (const id of filterVisibleBranches(parents, groupIds)) ids.add(id);
    };
    for (const r of visibleRoots) {
      const gKey = groupKeyForProject(r.projectId);
      const rClosed = machinesView
        ? allVisibleRoots
            .filter((x) => x.projectId === r.projectId)
            .every(
              (x) =>
                closedById.get(`machine:${x.hostId}`) ||
                closedById.get(`${x.id}@${x.hostId}`),
            )
        : (Boolean(gKey) && Boolean(closedById.get(gKey!))) ||
          Boolean(closedById.get(r.id));
      if (!rClosed) addVisibleFromGroup(`root:${r.projectId}`);
    }
    for (const f of visibleFolders) {
      if (!closedById.get(f.id) && isAncestorsOpen(f))
        addVisibleFromGroup(`folder:${f.id}`);
    }
    for (const p of otherProjects) {
      if (!closedById.get(p.id)) addVisibleFromGroup(`other:${p.id}`);
    }
    if (
      unplacedBucketThreads.length > 0 &&
      !isProjectClosed("__pf_unplaced__")
    ) {
      const uIds = new Set(unplacedBucketThreads.map((c) => c.id));
      for (const id of filterVisibleBranches(
        branchParentIds(unplacedBucketThreads),
        uIds,
      ))
        ids.add(id);
    }
    return [...ids];
  })();
  const activeSnapshot = bulkSnapshots[activeViewMode];
  const hasBulkTargets = chatsView
    ? allThreadBranchIds.length > 0
    : visibleRoots.length > 0 ||
      visibleFolders.length > 0 ||
      otherProjects.length > 0 ||
      unplacedBucketThreads.length > 0 ||
      allThreadBranchIds.length > 0;
  const canCollapseAll = filtering
    ? true
    : chatsView
      ? (recentChatsShown?.rows.some(
          (r) => r.node.children.length > 0 && r.expanded,
        ) ?? false)
      : allFolderTargets.some((x) => x.rendered && !x.closed) ||
        visibleThreadBranchIds.some((id) => !collapsedChats.has(id));
  const collapseAll = () => {
    const snapshot: BulkCollapseSnapshot = chatsView
      ? {
          collapsedChats: [...collapsedChats],
          expandedBranches: [...expandedBranches],
        }
      : {
          collapseRecords,
          openFolderIds: allFolderTargets
            .filter((x) => !x.closed)
            .map((x) => x.id),
          collapsedChats: [...collapsedChats],
          expandedBranches: [...expandedBranches],
          expanded,
        };
    setBulkSnapshots((old) => {
      const next = { ...old, [activeViewMode]: snapshot };
      saveBulkSnapshots(next);
      return next;
    });
    setFoldersCollapsed(
      allFolderTargets.map((x) => x.id),
      true,
    );
    setChatBranchesCollapsed(allThreadBranchIds, true);
  };
  const expandAll = () => {
    if (activeSnapshot) {
      const now = Date.now();
      if (!chatsView && activeSnapshot.collapseRecords) {
        const openAtSnap = activeSnapshot.openFolderIds
          ? new Set(activeSnapshot.openFolderIds)
          : null;
        const restored: Record<string, CollapseRecord> = {};
        for (const [id, rec] of Object.entries(
          activeSnapshot.collapseRecords,
        )) {
          const keepFresh =
            !rec.collapsed && (!openAtSnap || openAtSnap.has(id));
          restored[id] = keepFresh ? { collapsed: false, at: now } : rec;
        }
        setCollapseRecords(restored);
        try {
          localStorage.setItem(
            "project-folders:collapsed",
            JSON.stringify(restored),
          );
        } catch {
          // Keep the state for this page when storage is blocked.
        }
      }
      if (!chatsView && activeSnapshot.expanded) {
        setExpanded(activeSnapshot.expanded);
      }
      const restoredChats = new Set(activeSnapshot.collapsedChats);
      setCollapsedChats(restoredChats);
      saveCollapsedChats(restoredChats);
      setExpandedBranches(new Set(activeSnapshot.expandedBranches));
      clearModeSnapshot();
      return;
    }
    setFoldersCollapsed(
      allFolderTargets.map((x) => x.id),
      false,
    );
    setChatBranchesCollapsed(allThreadBranchIds, false);
  };
  const bulkLabel = canCollapseAll
    ? t("Свернуть всё")
    : activeSnapshot
      ? t("Развернуть как было")
      : t("Развернуть всё");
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
    domGroupKey = group,
    opts?: {
      priorityMode?: ChatTreePriority;
      hideIdleMs?: number;
      preserveNested?: boolean;
    },
  ) => {
    const sorted = sortChats(ts, sort, language);
    const roots = buildChatTree(
      sorted,
      sort,
      opts?.priorityMode ?? "pinned-first",
    );
    if (props.activeThreadId)
      openChain.current =
        ancestorsInTree(roots, props.activeThreadId) ?? openChain.current;
    const listOpts = {
      limit,
      hideIdleMs: opts?.hideIdleMs ?? listSettings.hideIdleHours * 60 * 60 * 1000,
      activeThreadId: props.activeThreadId,
      collapsed: filtering ? undefined : collapsedChats,
      expandedBranches,
    };
    const shown = visibleChatRows(roots, {
      ...listOpts,
      expanded: !!expanded[group] || filtering,
    });
    groupRowsRef.current.set(
      domGroupKey,
      shown.rows.map((item) => item.node.thread.id),
    );
    const hasHidden = !filtering && (!!expanded[group] || shown.hasHidden);
    const nested = roots.some((root) => root.children.length > 0);
    const useBranchSlot = nested || Boolean(opts?.preserveNested);
    const bulkHasFiled = Boolean(
      bulkTargets?.some((item) => data.filed[item.id] !== undefined),
    );
    const renderNode = ({
      node,
      depth,
      expanded: open,
      summary,
    }: ChatRow<PluginSidebarThread>): React.ReactNode => {
      const thread = node.thread;
      const branch = node.children.length > 0;
      const rowSelected = selectedIdSet.has(thread.id);
      const row = (
        <ThreadRow
          thread={thread}
          threadDisplay={listSettings.threadDisplay}
          showRowMetadata={listSettings.showRowMetadata}
          provider={providersById.get(thread.providerId)}
          active={props.activeThreadId}
          selected={rowSelected}
          bulkTargets={rowSelected ? bulkTargets : undefined}
          dragging={pointerDrag.isDragging}
          onRowPointerDown={(event, rowThread) => {
            const order = getVisibleOrder();
            const dragged =
              selectionStore.isSelected(rowThread.id) &&
              selectionStore.getState().ids.length >= 2
                ? selectionStore
                    .ordered(order)
                    .map((id) => threadsById.get(id))
                    .filter((item): item is PluginSidebarThread =>
                      Boolean(item),
                    )
                : [rowThread];
            pointerDrag.onPointerDown(
              event,
              dragged.length > 0 ? dragged : [rowThread],
            );
          }}
          shouldSuppressClick={pointerDrag.shouldSuppressClick}
          onSelectClick={(rowThread, event) => {
            selectionStore.click(
              rowThread.id,
              {
                shift: event.shiftKey,
                mod: event.metaKey || event.ctrlKey,
                activeThreadId: props.activeThreadId,
              },
              getVisibleOrder(),
            );
          }}
          onNavigate={props.onNavigate}
          nested={useBranchSlot}
          // Every row of a nested list keeps the toggle column, at any depth:
          // without it a child's icon slides left of its parent's and the
          // tree reads as a flat list.
          reserveBranchToggle={useBranchSlot}
          branch={
            branch
              ? {
                  expanded: open,
                  onToggle: () => !filtering && toggleChatBranch(thread.id, open),
                  summary,
                }
              : undefined
          }
          onMove={(chatsToMove) => {
            setMoveError("");
            setMovingChats(chatsToMove);
          }}
          worksIn={worksIn(thread)}
          onUnplace={
            data.filed[thread.id] === undefined
              ? undefined
              : () => void unplaceChats([thread])
          }
          onBulkUnplace={
            bulkHasFiled && bulkTargets
              ? () => void unplaceChats(bulkTargets)
              : undefined
          }
          onClearSelection={() => selectionStore.clear()}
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
    const pinnedKeys: string[] = [];
    for (let i = 0; i < shown.rows.length; i++) {
      const rowId = shown.rows[i]!.node.thread.id;
      if (rowId === props.activeThreadId || selectedIdSet.has(rowId)) {
        pinnedKeys.push(rowId);
      }
    }
    return (
      <div
        className="pf-chats"
        data-pf-chat-group={domGroupKey}
        style={{
          marginInlineStart:
            compact || useBranchSlot || chatsView ? 0 : treeLayout.chatOffset,
        }}
      >
        <WindowedRows
          group={group}
          items={shown.rows}
          scrollElement={props.experimental_scrollElement}
          getItemKey={(row) => row.node.thread.id}
          pinnedKeys={pinnedKeys}
          renderItem={(row) => renderNode(row)}
        />
        {hasHidden && (
          <button
            className="pf-show-more"
            aria-expanded={!!expanded[group]}
            onClick={() => {
              const willExpand = !expanded[group];
              if (willExpand && hasMorePages) {
                void fetchAllPages("show-all");
              }
              setExpanded((old) => ({ ...old, [group]: willExpand }));
            }}
          >
            <Icon name={expanded[group] ? "ChevronUp" : "ChevronDown"} />
            {expanded[group]
              ? t("Свернуть список")
              : `${t("Показать все")} (${sorted.length}${hasMorePages ? "+" : ""})`}
          </button>
        )}
      </div>
    );
  };
  const deleteProjectGroup = async (group: ProjectGroup) => {
    if (
      !confirm(
        t(
          "Удалить группу проектов «{name}»? Проекты останутся на месте и вернутся на верхний уровень.",
        ).replace("{name}", group.name),
      )
    )
      return;
    try {
      await rpc.call("project_group_delete", { groupId: group.id });
      refresh();
    } catch (e) {
      showPluginError(e);
    }
  };
  const toggleProjectGroupHidden = (groupId: string) => {
    const key = projectGroupKey(groupId);
    void saveItem(key, {
      ...(items[key] ?? {}),
      hidden: isProjectGroupHidden(groupId, items) ? undefined : true,
    }).catch((e) => showPluginError(e));
  };
  const updateProjectGroupNotifications = (
    groupId: string,
    level: FolderNotificationChoice,
  ) => {
    const key = projectGroupKey(groupId);
    setBusyNotificationKey(key);
    void saveProjectGroupNotifications(groupId, level)
      .catch((e) => showPluginError(e))
      .finally(() => {
        setBusyNotificationKey((current) => (current === key ? null : current));
      });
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
    ancestorMatched = false,
  ): React.ReactNode => {
    const scopedFolders = scope?.folders ?? data.folders;
    const scopedThreads = scope?.threads ?? shownThreads;
    const nodeKey = root && hostScope ? `${f.id}@${hostScope}` : f.id;
    const chatGroupKey = hostScope && !root ? `${f.id}@${hostScope}` : nodeKey;
    const level = root ? 0 : sectionLevel(data.folders, f);
    const group = !root && isGroupFolder(f);
    const selfMatched = searching && f.name.toLowerCase().includes(needle);
    const branchMatched = ancestorMatched || selfMatched;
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
    const folderThreads = scopedThreads.filter(
      (t) =>
        displayProject(t) === f.projectId &&
        (root ? !place(t) : place(t) === f.id),
    );
    const ts =
      searching && !branchMatched
        ? includeMatchedBranches(folderThreads, matchesThreadSearch)
        : folderThreads;
    const folderClosed =
      !filtering &&
      (closedById.get(nodeKey) ??
        isClosed(f, root, nodeKey, scopedFolders, scopedThreads));
    const sectionPartition = folderClosed
      ? null
      : partitionVisibleSections(children, {
          allFolders: scopedFolders,
          bindings: data.bindings,
          places: data.places,
          threads: scopedThreads,
          activeThreadId: props.activeThreadId,
          expanded: !!expandedSections[nodeKey] || filtering,
          sectionLimit: listSettings.sectionLimit,
          hideInactiveDays: listSettings.hideInactiveSectionDays,
        });
    const renderedChildren = sectionPartition
      ? sectionPartition.visible
          .map((c) => node(c, false, hostScope, scope, branchMatched))
          .filter((el): el is Exclude<React.ReactNode, null | undefined | false> =>
            Boolean(el),
          )
      : [];
    if (filtering) {
      const hasShownChat = ts.some((c) => !c.isArchived);
      const keepMatchedFolder = searching && branchMatched && !statusFilter;
      if (!hasShownChat && renderedChildren.length === 0 && !keepMatchedFolder)
        return null;
    }
    const folderUnread = hasFolderUnread({
      folderId: f.id,
      projectId: f.projectId,
      root,
      folders: scopedFolders,
      bindings: data.bindings,
      places: data.places,
      threads: scopedThreads,
    });
    const subtreeFolders = filtering
      ? []
      : root
        ? [f, ...visibleFolders.filter((c) => c.projectId === f.projectId)]
        : (() => {
            const subIds = collectSubtreeFolderIds(
              f.id,
              f.projectId,
              visibleFolders,
            );
            return visibleFolders.filter(
              (c) => c.projectId === f.projectId && subIds.has(c.id),
            );
          })();
    const subtreeFolderStates = subtreeFolders.map((c) => {
      const id = root && hostScope && c.id === f.id ? nodeKey : c.id;
      return { id, closed: !!closedById.get(id) };
    });
    const subtreeThreadBranchIds = (() => {
      if (filtering) return [];
      const ids = new Set<string>();
      for (const c of subtreeFolders) {
        const key =
          root && c.id === f.id ? `root:${f.projectId}` : `folder:${c.id}`;
        for (const id of branchParentsByGroup.get(key) ?? []) ids.add(id);
      }
      return [...ids];
    })();
    const hasSubtreeBulk =
      !filtering &&
      (subtreeFolders.length > 1 || subtreeThreadBranchIds.length > 0);
    // Do not offer "Collapse branch" on an already-collapsed folder.
    const canCollapseBranch = hasSubtreeBulk && !folderClosed;
    const canExpandBranch =
      hasSubtreeBulk &&
      (subtreeFolderStates.some((x) => x.closed) ||
        subtreeThreadBranchIds.some((id) => collapsedChats.has(id)));
    const splitRollupPanes: readonly PluginSidebarSplitPane[] | undefined =
      (() => {
        if (!folderClosed || !splitLayout || splitLayout.panes.length <= 1) {
          return undefined;
        }
        const subtreeThreads = root
          ? scopedThreads.filter(
              (item) => displayProject(item) === f.projectId && !item.isArchived,
            )
          : collectFolderThreads(
              f.id,
              f.projectId,
              scopedFolders,
              data.bindings,
              scopedThreads,
              data.places,
            );
        const subtreeIds = new Set(subtreeThreads.map((item) => item.id));
        const hasOpenPane = splitLayout.panes.some(
          (pane) => pane.threadId !== null && subtreeIds.has(pane.threadId),
        );
        if (!hasOpenPane) return undefined;
        return splitLayout.panes.map((pane) => ({
          paneId: pane.paneId,
          rect: pane.rect,
          isFocused: pane.isFocused,
          isMe: pane.threadId !== null && subtreeIds.has(pane.threadId),
        }));
      })();
    const folderLook = look(f.projectId, root ? null : f, hostScope);
    const folderNotifKey = root ? projectKey(f.projectId) : folderKey(f.id);
    const folderNotifications = pushNotificationsAvailable
      ? {
          resolved: resolveFolderNotification(
            { projectId: f.projectId, folderId: root ? null : f.id },
            data.folders,
            items,
            data.projectGroupMembers,
          ),
          busy: busyNotificationKey === folderNotifKey,
          onSelect: (level: FolderNotificationChoice) =>
            updateFolderNotifications(f, root, level),
        }
      : undefined;
    dropTargetsRef.current.set(nodeKey, { key: nodeKey, folder: f, root });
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
          splitRollupPanes={splitRollupPanes}
          notifications={folderNotifications}
          highlighted={activeDropKey === nodeKey}
          refused={activeDropKey === nodeKey && activeDropRefused}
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
          onCollapseBranch={
            canCollapseBranch
              ? () => {
                  clearModeSnapshot();
                  setFoldersCollapsed(
                    subtreeFolderStates.map((x) => x.id),
                    true,
                  );
                  setChatBranchesCollapsed(subtreeThreadBranchIds, true);
                }
              : undefined
          }
          onExpandBranch={
            canExpandBranch
              ? () => {
                  clearModeSnapshot();
                  setFoldersCollapsed(
                    subtreeFolderStates.map((x) => x.id),
                    false,
                  );
                  setChatBranchesCollapsed(subtreeThreadBranchIds, false);
                }
              : undefined
          }
          onToggle={() => !filtering && toggle(nodeKey, folderClosed)}
          onNewChat={() => open(f, root, hostScope)}
          dropKey={nodeKey}
          onNewProject={() => setNewProject(true)}
          onAssignProjectGroup={() =>
            setAssigningProject({ id: f.projectId, name: f.name })
          }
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
        {!folderClosed && sectionPartition && (
          <div className="pf-children" style={childrenStyle}>
            {renderedChildren}
            {!filtering && sectionPartition.hiddenCount > 0 && (
              <button
                type="button"
                className="pf-show-more pf-show-more-sections"
                aria-expanded={!!expandedSections[nodeKey]}
                onClick={() =>
                  setExpandedSections((old) => ({
                    ...old,
                    [nodeKey]: !old[nodeKey],
                  }))
                }
              >
                <Icon
                  name={
                    expandedSections[nodeKey] ? "ChevronUp" : "ChevronDown"
                  }
                />
                {expandedSections[nodeKey]
                  ? t("Свернуть разделы")
                  : `${t("Показать разделы")} (${sectionPartition.hiddenCount})`}
              </button>
            )}
            {rows(ts, nodeKey, folderLook.sort, folderLook.limit, chatGroupKey, {
              preserveNested:
                filtering &&
                branchParentsByGroup.has(
                  root ? `root:${f.projectId}` : `folder:${f.id}`,
                ),
            })}
          </div>
        )}
      </div>
    );
  };
  const renderEmptySearch = () => (
    <div className="pf-empty-search">
      <span>{t("Ничего не нашлось")}</span>
      <button
        type="button"
        onClick={() => {
          setSearchQuery("");
          setUnreadFilter(false);
          setBusyFilter(false);
        }}
      >
        {t("Сбросить")}
      </button>
    </div>
  );
  const folderChainMatches = (folderId: string | null): boolean => {
    const seen = new Set<string>();
    let cur = folderId ? folderById.get(folderId) : undefined;
    while (cur && !seen.has(cur.id)) {
      if (cur.name.toLowerCase().includes(needle)) return true;
      seen.add(cur.id);
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return false;
  };
  const searchBox = (
    <div className="pf-search-wrap">
      <Icon name="Search" className="pf-search-icon" />
      <input
        ref={searchInputRef}
        type="text"
        className="pf-search-input"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && searchQuery) {
            e.stopPropagation();
            setSearchQuery("");
          }
        }}
        placeholder={t("Поиск разделов и чатов…")}
        aria-label={t("Поиск разделов и чатов…")}
      />
      {searchQuery && (
        <button
          type="button"
          className="pf-search-clear"
          title={t("Очистить поиск")}
          aria-label={t("Очистить поиск")}
          onClick={() => {
            setSearchQuery("");
            searchInputRef.current?.focus();
          }}
        >
          <Icon name="X" />
        </button>
      )}
    </div>
  );
  const bulkToggleButton = hasBulkTargets ? (
    <button
      type="button"
      className="pf-icon pf-bulk-toggle"
      title={bulkLabel}
      aria-label={bulkLabel}
      disabled={filtering}
      onClick={canCollapseAll ? collapseAll : expandAll}
    >
      <Icon name={canCollapseAll ? "ChevronsUp" : "ChevronsDown"} />
    </button>
  ) : null;
  return (
    <div
      ref={treeRef}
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
        className={
          "mb-2 w-full justify-start" + (compact ? "" : " pf-new-project")
        }
        aria-label={compact ? t("Новый проект") : undefined}
        onClick={() => setNewProject(true)}
      >
        <Icon name="FolderPlus" />
        {!compact && t("Новый проект")}
      </Button>
      {prefs.view.showViewSwitcher ? (
        <>
          {searchBox}
          <div className="pf-view-row">
            <SidebarViewSwitcher
              mode={activeViewMode}
              compact={compact}
              onChange={handleViewModeChange}
            />
            {bulkToggleButton}
          </div>
        </>
      ) : (
        <div className="pf-search-row">
          {searchBox}
          {bulkToggleButton}
        </div>
      )}
      {(unreadTotal > 0 || busyTotal > 0) && (
        <div
          className="pf-filter-chips"
          role="group"
          aria-label={t("Фильтры чатов")}
        >
          {unreadTotal > 0 && (
            <button
              type="button"
              className="pf-chip pf-chip-unread"
              aria-pressed={unreadOnly}
              onClick={() => {
                setUnreadFilter(!unreadOnly);
                if (!unreadOnly) setBusyFilter(false);
              }}
            >
              <span
                className="pf-chip-dot pf-state-unread"
                aria-hidden="true"
              />
              <span>{t("Непрочитанные")}</span>
              <span className="pf-chip-count">{unreadTotal}</span>
            </button>
          )}
          {busyTotal > 0 && (
            <button
              type="button"
              className="pf-chip pf-chip-working"
              aria-pressed={busyOnly}
              onClick={() => {
                setBusyFilter(!busyOnly);
                if (!busyOnly) setUnreadFilter(false);
              }}
            >
              <span
                className="pf-chip-dot pf-state-working"
                aria-hidden="true"
              />
              <span>{t("В работе")}</span>
              <span className="pf-chip-count">{busyTotal}</span>
            </button>
          )}
        </div>
      )}
      <SidebarNotice />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {status === "loading" && <p>{t("Загрузка…")}</p>}
      {activeViewMode === "chats" ? (
        (() => {
          const base = statusFilter ? shownThreads : listed;
          const matchesChatOrFolder = (c: PluginSidebarThread) => {
            if (matchesThreadSearch(c)) return true;
            if (folderChainMatches(place(c))) return true;
            const projId = displayProject(c) || c.projectId;
            const proj = projectById.get(projId);
            const rootName =
              rootByProject.get(projId)?.name ??
              (proj?.isPersonal ? t("Без проекта") : proj?.name);
            return !!(rootName && rootName.toLowerCase().includes(needle));
          };
          const filteredChats = searching
            ? includeMatchedBranches(base, matchesChatOrFolder)
            : base;
          if (filtering && !filteredChats.some((c) => !c.isArchived)) {
            return renderEmptySearch();
          }
          return (
            <RecentChatsView
              threads={filteredChats}
              folders={data.folders}
              bindings={data.bindings}
              places={data.places}
              items={items}
              showHidden={showHidden}
              projectGroupMembers={data.projectGroupMembers}
              renderRows={(visible, group, limit) =>
                rows(visible, group, "activity", limit, group, {
                  priorityMode: "recent-first",
                  hideIdleMs: 0,
                  preserveNested: filtering && allThreadBranchIds.length > 0,
                })
              }
            />
          );
        })()
      ) : (
        (() => {
          const renderedOther = otherProjects
            .map((p) => {
              const label = p.isPersonal ? t("Без проекта") : p.name;
              const nameMatched =
                searching && label.toLowerCase().includes(needle);
              const projectClosed = !filtering && isProjectClosed(p.id);
              const projectUnread = threads.some(
                (t) =>
                  displayProject(t) === p.id && !t.isArchived && !!t.isUnread,
              );
              const syntheticRoot: Folder = {
                id: p.id,
                projectId: p.id,
                hostId: "",
                parentId: null,
                name: label,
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
                  threads: shownThreads,
                },
              );
              const pThreads = shownThreads.filter((t) => {
                const proj = displayProject(t) || "";
                const placed = place(t);
                const hasValidPlace =
                  Boolean(placed) && folderById.has(placed!);
                return (
                  (proj === p.id || (p.isPersonal && !proj)) && !hasValidPlace
                );
              });
              const rootThreads =
                searching && !nameMatched
                  ? includeMatchedBranches(pThreads, matchesThreadSearch)
                  : pThreads;
              const sectionPartition = projectClosed
                ? null
                : partitionVisibleSections(projectChildren, {
                    allFolders: data.folders,
                    bindings: data.bindings,
                    places: data.places,
                    threads: shownThreads,
                    activeThreadId: props.activeThreadId,
                    expanded: !!expandedSections[p.id] || filtering,
                    sectionLimit: listSettings.sectionLimit,
                    hideInactiveDays: listSettings.hideInactiveSectionDays,
                  });
              const renderedProjectChildren = sectionPartition
                ? sectionPartition.visible
                    .map((c) => node(c, false, undefined, undefined, nameMatched))
                    .filter(Boolean)
                : [];
              if (
                filtering &&
                !rootThreads.some((c) => !c.isArchived) &&
                renderedProjectChildren.length === 0 &&
                !(nameMatched && !statusFilter)
              ) {
                return null;
              }
              dropTargetsRef.current.set(p.id, {
                key: p.id,
                folder: syntheticRoot,
                root: true,
              });
              return (
                <div className="pf-project" key={p.id}>
                  <div
                    className={
                      "pf-heading" +
                      (activeDropKey === p.id ? " pf-drop-target" : "") +
                      (activeDropKey === p.id && activeDropRefused
                        ? " pf-drop-refused"
                        : "")
                    }
                    data-pf-drop-key={p.id}
                  >
                    <button
                      className={
                        "pf-label" + (projectUnread ? " pf-unread" : "")
                      }
                      onClick={() => !filtering && toggle(p.id, projectClosed)}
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
                  {!projectClosed && sectionPartition && (
                    <div className="pf-children" style={childrenStyle}>
                      {renderedProjectChildren}
                      {!filtering && sectionPartition.hiddenCount > 0 && (
                        <button
                          type="button"
                          className="pf-show-more pf-show-more-sections"
                          aria-expanded={!!expandedSections[p.id]}
                          onClick={() =>
                            setExpandedSections((old) => ({
                              ...old,
                              [p.id]: !old[p.id],
                            }))
                          }
                        >
                          <Icon
                            name={
                              expandedSections[p.id]
                                ? "ChevronUp"
                                : "ChevronDown"
                            }
                          />
                          {expandedSections[p.id]
                            ? t("Свернуть разделы")
                            : `${t("Показать разделы")} (${sectionPartition.hiddenCount})`}
                        </button>
                      )}
                      {rows(
                        rootThreads,
                        p.id,
                        listSettings.sort,
                        listSettings.limit,
                        p.id,
                        {
                          preserveNested:
                            filtering &&
                            branchParentsByGroup.has(`other:${p.id}`),
                        },
                      )}
                    </div>
                  )}
                </div>
              );
            })
            .filter(Boolean);

          const renderedUnplaced = (() => {
            if (hasPersonalOther) return null;
            const label = t("Без проекта");
            const nameMatched =
              searching && label.toLowerCase().includes(needle);
            const baseUnplaced = shownThreads.filter((t) => {
              if (t.isArchived || (displayProject(t) || "")) return false;
              const p = place(t);
              return !p || !folderById.has(p);
            });
            const unplacedThreads =
              searching && !nameMatched
                ? includeMatchedBranches(baseUnplaced, matchesThreadSearch)
                : baseUnplaced;
            if (unplacedThreads.length === 0) return null;
            const bucketKey = "__pf_unplaced__";
            const bucketClosed = !filtering && isProjectClosed(bucketKey);
            const bucketUnread = unplacedThreads.some((t) => !!t.isUnread);
            return (
              <div className="pf-project" key={bucketKey}>
                <div className="pf-heading">
                  <button
                    className={"pf-label" + (bucketUnread ? " pf-unread" : "")}
                    onClick={() => !filtering && toggle(bucketKey, bucketClosed)}
                  >
                    <Icon
                      className="pf-chevron"
                      name={bucketClosed ? "ChevronRight" : "ChevronDown"}
                    />
                    <span>{label}</span>
                  </button>
                </div>
                {!bucketClosed && (
                  <div className="pf-children" style={childrenStyle}>
                    {rows(unplacedThreads, bucketKey)}
                  </div>
                )}
              </div>
            );
          })();

          if (prefs.view.groupByMachine) {
            return (
              <>
                <MachineSidebar
                  roots={allVisibleRoots}
                  machines={data.machines}
                  folders={data.folders}
                  threads={shownThreads}
                  bindings={data.bindings}
                  places={data.places}
                  childrenStyle={childrenStyle}
                  isClosed={isProjectClosed}
                  onToggle={toggle}
                  onConfigure={(hostId) => {
                    nav.toPluginPanel("folders", {
                      subPath: "machine/" + encodeURIComponent(hostId),
                    });
                    props.onNavigate();
                  }}
                  renderProject={(root, scope) =>
                    node(root, true, root.hostId, scope)
                  }
                  filtering={filtering}
                  empty={
                    renderedOther.length === 0 && !renderedUnplaced
                      ? renderEmptySearch()
                      : undefined
                  }
                />
                {renderedOther}
                {renderedUnplaced}
              </>
            );
          }

          const renderedGroups = (partitionedGroups?.grouped ?? [])
            .map(({ group, roots: groupRoots }) => {
              const groupHidden = isProjectGroupHidden(group.id, items);
              if (groupHidden && !showHidden) return null;
              const groupKey = `pg:${group.id}`;
              const groupClosed = !filtering && isProjectClosed(groupKey);
              const groupMatched =
                searching && group.name.toLowerCase().includes(needle);
              const renderedGroupRoots = groupClosed
                ? []
                : groupRoots
                    .map((f) =>
                      node(f, true, undefined, undefined, groupMatched),
                    )
                    .filter(Boolean);
              if (
                filtering &&
                renderedGroupRoots.length === 0 &&
                !(groupMatched && !statusFilter)
              ) {
                return null;
              }
              const groupUnread =
                listSettings.boldUnread &&
                groupRoots.some((r) =>
                  hasFolderUnread({
                    folderId: r.id,
                    projectId: r.projectId,
                    root: true,
                    folders: data.folders,
                    bindings: data.bindings,
                    places: data.places,
                    threads,
                  }),
                );
              const groupNotifications = pushNotificationsAvailable
                ? {
                    resolved: resolveProjectGroupNotification(group.id, items),
                    busy: busyNotificationKey === projectGroupKey(group.id),
                    onSelect: (level: FolderNotificationChoice) =>
                      updateProjectGroupNotifications(group.id, level),
                  }
                : undefined;
              return (
                <div
                  className={
                    "pf-project-group" + (groupHidden ? " pf-hidden" : "")
                  }
                  key={groupKey}
                  data-project-group-id={group.id}
                >
                  <ProjectGroupHeading
                    name={group.name}
                    closed={groupClosed}
                    unread={groupUnread}
                    hidden={groupHidden}
                    look={resolveProjectGroupStyle(group.id, items)}
                    notifications={groupNotifications}
                    onToggle={() => !filtering && toggle(groupKey, groupClosed)}
                    onCreateGroup={() =>
                      setProjectGroupForm({ mode: "create" })
                    }
                    onRename={() =>
                      setProjectGroupForm({ mode: "rename", group })
                    }
                    onStyle={() =>
                      setStylingProjectGroup({
                        id: group.id,
                        name: group.name,
                      })
                    }
                    onToggleHidden={() => toggleProjectGroupHidden(group.id)}
                    onDelete={() => void deleteProjectGroup(group)}
                  />
                  {!groupClosed && renderedGroupRoots.length > 0 && (
                    <div className="pf-children" style={childrenStyle}>
                      {renderedGroupRoots}
                    </div>
                  )}
                </div>
              );
            })
            .filter(Boolean);

          const renderedUngrouped = (partitionedGroups?.ungrouped ?? [])
            .map((f) => node(f, true))
            .filter(Boolean);

          if (
            filtering &&
            renderedGroups.length === 0 &&
            renderedUngrouped.length === 0 &&
            renderedOther.length === 0 &&
            !renderedUnplaced
          ) {
            return renderEmptySearch();
          }
          return (
            <>
              {renderedGroups}
              {renderedUngrouped}
              {renderedOther}
              {renderedUnplaced}
            </>
          );
        })()
      )}
      <PaginationSentinel
        scrollElement={props.experimental_scrollElement}
        hasMorePages={hasMorePages}
        isFetchingNextPage={isFetchingNextPage}
        isFetchNextPageError={isFetchNextPageError}
        onFetchNextPage={(reason) => void fetchNextPage(reason)}
      />
      <button
        className="pf-manage"
        onClick={() => nav.toPluginPanel("folders")}
      >
        {t("Управление разделами")}
      </button>
      <DragGhost drag={pointerDrag.activeDrag} />
      {moveError && movingChats.length === 0 && (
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
        open={movingChats.length > 0}
        onOpenChange={(open) => {
          if (!open && !moveBusy) setMovingChats([]);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {movingChats.length > 1
                ? t("Переместить выбранные в раздел…")
                : t("Переместить в подраздел…")}
            </DialogTitle>
            <DialogDescription>
              {movingChats.length > 1
                ? t("Выбрано чатов: {n}").replace(
                    "{n}",
                    String(movingChats.length),
                  )
                : movingChats[0]?.title || movingChats[0]?.titleFallback}
            </DialogDescription>
          </DialogHeader>
          <p>
            {movingChats.length > 1
              ? t(
                  "Выберите подраздел этого проекта для выбранных чатов. Для чатов с других устройств или в группах изменится только место в дереве.",
                )
              : t(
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
              const singleChat =
                movingChats.length === 1 ? movingChats[0]! : null;
              const current = singleChat ? place(singleChat) : null;
              const render = (
                folder: Folder,
                root: boolean,
                depth: number,
              ): React.ReactNode => {
                const evaluation = evaluateDrop(
                  movingChats,
                  folder,
                  root,
                  dropContext,
                );
                const canAccept = evaluation.accepted.length > 0;
                const blocked =
                  evaluation.status === "none"
                    ? dropReasonText(evaluation.reasonCode)
                    : null;
                const device = root
                  ? null
                  : foreignHost(data.folders, data.roots, folder)
                    ? deviceName(folder.hostId)
                    : null;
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
                        disabled={moveBusy || !canAccept}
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
                        {singleChat &&
                          (root ? !current : current === folder.id) && (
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
              const seenProjects = new Set<string>();
              const rootNodes: Folder[] = [];
              for (const chat of movingChats) {
                if (seenProjects.has(chat.projectId)) continue;
                seenProjects.add(chat.projectId);
                const resolvedRoot =
                  rootForChat(chat, data.roots, prefs.view.groupByMachine) ??
                  (() => {
                    const p = projects.find((x) => x.id === chat.projectId);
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
                if (resolvedRoot) rootNodes.push(resolvedRoot);
              }
              return rootNodes.map((rootNode) => render(rootNode, true, 0));
            })()}
          </div>
          {selectedMove && !selectedMove.root && (
            <p className="pf-folder-path">{selectedMove.folder.path}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={moveBusy}
              onClick={() => setMovingChats([])}
            >
              {t("Отмена")}
            </Button>
            <Button
              disabled={moveBusy || !selectedMove}
              onClick={() => {
                if (movingChats.length > 0 && selectedMove)
                  void performMoveChats(
                    movingChats,
                    selectedMove.folder,
                    selectedMove.root,
                  );
              }}
            >
              {moveBusy
                ? movingChats.length > 1
                  ? t("Перенос чатов…")
                  : t("Перенос чата…")
                : t("Перенести")}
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
            onCreated={() => {
              if (modal.action === "create" || modal.action === "group") {
                const parentId = modal.target.folderId ?? modal.folder.id;
                const hostKey =
                  modal.target.folderId === null && modal.folder.hostId
                    ? `${modal.folder.id}@${modal.folder.hostId}`
                    : null;
                setExpandedSections((old) => ({
                  ...old,
                  [parentId]: true,
                  ...(hostKey ? { [hostKey]: true } : {}),
                }));
              }
              refresh();
            }}
          />
        )}
      </Suspense>
      <ProjectGroupFormDialog
        target={projectGroupForm}
        onClose={() => setProjectGroupForm(null)}
        onSaved={refresh}
      />
      <AssignProjectGroupDialog
        project={assigningProject}
        groups={data.projectGroups}
        currentGroupId={
          assigningProject
            ? (data.projectGroupMembers[assigningProject.id] ?? null)
            : null
        }
        onClose={() => setAssigningProject(null)}
        onSaved={refresh}
      />
      <ProjectGroupAppearanceDialog
        target={stylingProjectGroup}
        onClose={() => setStylingProjectGroup(null)}
      />
    </div>
  );
}

export default definePluginApp((app) => {
  registerSidebarThreadActions(app);
  const LazyPanel = experimental_lazy(
    () => import("./src/modules/management/ui/panel-page"),
  );
  const LazyAttentionTray = experimental_lazy(
    () => import("./src/modules/attention/ui/attention-tray"),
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
  if (typeof app.experimental_sidebarFooter?.register === "function") {
    let bellIcon = "BellDot";
    if (
      typeof app.experimental_icons?.register === "function" &&
      typeof app.slots.experimental_appOverlay === "function"
    ) {
      bellIcon = "project-folders/Bell";
      app.experimental_icons.register({
        name: bellIcon,
        component: AttentionBellIcon,
      });
      app.slots.experimental_appOverlay({
        id: "attention-counter",
        component: AttentionCounter,
      });
    }
    app.experimental_sidebarFooter.register({
      kind: "disclosure",
      id: "attention",
      label: t("Требуют внимания"),
      icon: bellIcon,
      component: LazyAttentionTray,
    });
  }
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
