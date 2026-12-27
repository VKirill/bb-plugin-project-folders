import { ThreadSectionLabel } from "./thread-section-label";
import {
  ComposePopup,
  PopupModelBanner,
  popupHostId,
  type PopupTarget,
} from "./src/modules/compose-popup";
import { useChatSettings } from "./chat-settings-hook";
import { MessageTime } from "./src/modules/message-time";
import {
  Glyph,
  rowDecoration,
  useFolderLook,
} from "./src/modules/machine-appearance/ui/glyph";
import { NativeDraftBanner } from "./src/modules/draft-settings";
import { usePrefs } from "./prefs-store";
import { SharedFiles } from "./src/modules/shared-files";
import {
  folderKey,
  projectGroupKey,
  projectKey,
  type FolderNotificationChoice,
} from "./preferences";
import { MachineSidebar } from "./src/modules/machine-groups/ui/sidebar";
import type { MachineProjectScope } from "./src/modules/machine-groups/models/tree";
import { SECTION_ENVIRONMENT_ID } from "./section-tree";
import {
  boundWorkEnvironmentId,
  collectFolderThreads,
  displayProjectOf,
  naturalPlaceOf,
  sortChats,
  isSectionCollapsed,
  placeOf,
  type ChatSort,
  hasFolderUnread,
  sortFoldersByActivity,
} from "./chat-list";
import {
  ancestorsInTree,
  buildChatTree,
  visibleChatRows,
  type ChatRow,
  type ChatTreePriority,
} from "./chat-tree";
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
import { RepoLink } from "./src/modules/repo-hosting/ui/repo-link";
import {
  foreignHost,
  isGroupFolder,
  sectionLevel,
  useTreeWithThreads,
  type Modal,
} from "./src/modules/tree-data";
import {
  ComposerDropAnchor,
  copyPlaceRef,
  insertPlaceRef,
  markFolderThreadsRead,
  placeDisplayLabel,
  registerSidebarThreadActions,
  showSidebarNotice,
  SidebarNotice,
  useThreadCommands,
} from "./src/modules/sidebar-actions";
import { guardSlot } from "./src/modules/client-errors/ui/slot-guard";
import {
  createSelectionStore,
  useSelectionDismiss,
  useSelectionState,
} from "./src/modules/sidebar-selection";
import {
  chatStyleKey,
  DragGhost,
  dropReasonText,
  evaluateDrop,
  indexChatTree,
  moveChats,
  PlaceDragGhost,
  planPlaceDrop,
  rootForChat,
  projectSidebarThreads,
  saveChatOrder,
  savePlaceDrop,
  sidebarTarget,
  UNGROUP_KEY,
  usePlaceDrag,
  usePointerDrag,
  useSidebarFiling,
  type ChatDestination,
  type ChatTarget,
  type DropTargetEntry,
  type Position,
} from "./src/modules/sidebar-dnd";
import { showPluginError } from "./src/shared/ui/notify";
import { pfDebug } from "./src/shared/ui/debug-log";
import { lazyComponent } from "./src/shared/ui/lazy";
import { hasRuntimeMember } from "./src/shared/ui/runtime";
import {
  branchParentIds,
  includeMatchedBranches,
  isThreadFlagged,
  isUnreadChat,
  isWorkingChat,
  registerThreadFlagIcon,
  registerThreadFlagAction,
  SplitMiniMap,
  ThreadRow,
  useThreadFlags,
} from "./src/modules/chat-list";
import {
  resolveFolderNotification,
  resolveProjectGroupNotification,
  type ResolvedFolderNotification,
} from "./src/modules/notifications/models/cascade";
import {
  ancestors,
  collectNestedRoots,
  inheritedStyles,
  isProjectGroupHidden,
  nextProjectGroupHidden,
  partitionProjectsByGroup,
  resolveProjectGroupStyle,
  type ProjectGroup,
} from "./src/modules/project-groups";
import {
  ProjectGroupHeading,
  ProjectGroupTree,
  SidebarNewProjectButton,
  type ProjectGroupFormTarget,
} from "./src/modules/project-groups/ui";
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
  buildProjectGroupNameMap,
  chatMatchesSearch,
  CollapsedStatus,
  computeShownThreads,
  computeSidebarBulkState,
  computeSubtreeCollapseTargets,
  createdFolderParentKeys,
  filterViewScopedThreads,
  folderCollapseKey,
  movedFolderKeys,
  partitionVisibleSections,
  RecentChatsView,
  resolveSidebarViewMode,
  SidebarBulkCollapseButton,
  SidebarEmptyFilter,
  SidebarSearchInput,
  SidebarStatusChips,
  SidebarViewSwitcher,
  threadTitleMatches,
  useCollapsedStatuses,
  usePinnedFilter,
  useSidebarCollapse,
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

const LazyMoveDialog = lazyComponent(() =>
  import("./move-dialog").then((m) => ({ default: m.MoveDialog })),
);
const LazyProjectDialog = lazyComponent(
  () => import("./src/modules/management/ui/dialogs/project-dialog"),
);
const LazyFolderDialog = lazyComponent(
  () => import("./src/modules/management/ui/dialogs/folder-dialog"),
);
const LazyProjectGroupFormDialog = lazyComponent(() =>
  import("./src/modules/project-groups/ui/project-group-dialogs").then((m) => ({
    default: m.ProjectGroupFormDialog,
  })),
);
const LazyAssignProjectGroupDialog = lazyComponent(() =>
  import("./src/modules/project-groups/ui/project-group-dialogs").then((m) => ({
    default: m.AssignProjectGroupDialog,
  })),
);
const LazyProjectGroupAppearanceDialog = lazyComponent(() =>
  import("./src/modules/project-groups/ui/project-group-dialogs").then((m) => ({
    default: m.ProjectGroupAppearanceDialog,
  })),
);
const LazyPanel = lazyComponent(
  () => import("./src/modules/management/ui/panel-page"),
);
const LazyAttentionTray = lazyComponent(
  () => import("./src/modules/attention/ui/attention-tray"),
);
const LazySettingsSection = lazyComponent(
  () => import("./src/modules/management/ui/settings-page"),
);
const LazySectionEnvironmentInputs = lazyComponent(() =>
  import("./section-environment").then((m) => ({
    default: m.SectionEnvironmentInputs,
  })),
);
const LazyComposerProjectChip = lazyComponent(() =>
  import("./composer-chip").then((m) => ({
    default: m.ComposerProjectChip,
  })),
);
const LazySectionComposerAction = lazyComponent(() =>
  import("./section-environment").then((m) => ({
    default: m.SectionComposerAction,
  })),
);
const LazyComposerSectionBanner = lazyComponent(() =>
  import("./section-environment").then((m) => ({
    default: m.ComposerSectionBanner,
  })),
);

// Composer surfaces catch their own crashes: the composer works without them,
// and the crash goes to the plugin log instead of a "crashed" badge.
const GuardedPopupModel = guardSlot("composer:popup-model", PopupModelBanner);
const GuardedDropAnchor = guardSlot("composer:drop-anchor", ComposerDropAnchor);
const GuardedProjectChip = guardSlot(
  "composer:project-chip",
  LazyComposerProjectChip,
);
const GuardedNativeDraft = guardSlot("composer:native-draft", NativeDraftBanner);
const GuardedSectionAction = guardSlot(
  "composer:section-picker",
  LazySectionComposerAction,
);
const GuardedSectionBanner = guardSlot(
  "composer:section-banner",
  LazyComposerSectionBanner,
);
const GuardedSectionEnvironmentInputs = guardSlot(
  "composer:section-environment-inputs",
  LazySectionEnvironmentInputs,
);

function RowSortMenu({ itemKey }: { itemKey: string }) {
  const [settings, update] = useChatSettings();
  const { items, saveItem } = usePrefs();
  const style = items[itemKey];
  const clearOrder = (field: "chatOrder" | "manualSections", sort?: ChatSort) =>
    void saveItem(itemKey, {
      ...style,
      [field]: undefined,
      ...(sort && { sort }),
    }).catch(showPluginError);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon name="Sort" />
        {t("Сортировка")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuLabel>{t("Сортировка чатов")}</DropdownMenuLabel>
        {style?.chatOrder && (
          <DropdownMenuItem onSelect={() => clearOrder("chatOrder")}>
            {t("Сбросить")} · {t("Ручной порядок")}
          </DropdownMenuItem>
        )}
        <DropdownMenuRadioGroup
          value={style?.chatOrder ? "manual" : style?.sort ?? settings.sort}
          onValueChange={(sort) => {
            if (style?.chatOrder || style?.sort) clearOrder("chatOrder", sort as ChatSort);
            else update({ sort: sort as ChatSort });
          }}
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
          value={settings.sortSectionsByActivity && !style?.manualSections ? "activity" : "manual"}
          onValueChange={(value) => {
            if (value === "activity" && style?.manualSections) clearOrder("manualSections");
            if (settings.sortSectionsByActivity !== (value === "activity"))
              update({ sortSectionsByActivity: value === "activity" });
          }}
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
  statusIcons,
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
  dropPosition,
  onNewProject,
  onNewProjectGroup,
  onAssignProjectGroup,
  onCreate,
  onConfigure,
  onProjectSettings,
  onMove,
  onRename,
  onRemove,
  onArchive,
  hidden = false,
  onToggleHidden,
  onMarkAllRead,
  onCopyRef,
  onInsertRef,
  onPointerDown,
  shouldSuppressClick,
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
  statusIcons?: React.ReactNode;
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
  dropPosition?: Position;
  onNewProject: () => void;
  onNewProjectGroup?: () => void;
  onAssignProjectGroup?: () => void;
  onCreate?: () => void;
  onConfigure?: () => void;
  /** The plugin's own project settings page; keeps the sidebar tree put. */
  onProjectSettings?: () => void;
  onMove: () => void;
  onRename: () => void;
  onRemove: () => void;
  onArchive: () => void;
  onMarkAllRead?: () => void;
  onCopyRef?: () => void;
  onInsertRef?: () => void;
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  shouldSuppressClick?: () => boolean;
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
      data-pf-position={dropPosition}
      style={row.style}
      onPointerDown={onPointerDown}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
    >
      <button
        className={"pf-label" + (unread ? " pf-unread" : "")}
        onClick={() => {
          if (shouldSuppressClick?.()) return;
          onToggle();
        }}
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
        {closed && statusIcons}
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
        <DropdownMenuContent
          align="end"
          mobileTitle={folder.name}
          className={compact ? "pf-mobile-folder-menu" : undefined}
        >
          {compact && (
            <div className="pf-mobile-menu-header">
              <Glyph {...look} />
              <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              {device && <span className="pf-host-badge">{device}</span>}
            </div>
          )}
          {compact ? (
            <>
              <div className="pf-mobile-action-grid">
                {root && (
                    <DropdownMenuItem
                      className="pf-mobile-tile"
                      onSelect={onNewProject}
                    >
                      <Icon name="FolderPlus" />
                      <span className="truncate">{t("Новый проект")}</span>
                    </DropdownMenuItem>
                  )}
                  {onCreate && (
                    <DropdownMenuItem
                      className="pf-mobile-tile"
                      onSelect={onCreate}
                    >
                      <Icon name="SectionAdd" />
                      <span className="truncate">{t("Новый раздел")}</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    className="pf-mobile-tile"
                    onSelect={onNewGroup}
                  >
                    <Icon name="Layers" />
                    <span className="truncate">{t("Новая группа")}</span>
                  </DropdownMenuItem>
                </div>
              {(onCopyRef || onInsertRef) && (
                <div className="pf-mobile-action-grid">
                  {onCopyRef && (
                    <DropdownMenuItem
                      className="pf-mobile-tile"
                      onSelect={onCopyRef}
                    >
                      <Icon name="Copy" />
                      <span className="truncate">
                        {root
                          ? t("Скопировать @project:ID")
                          : t("Скопировать @section:ID")}
                      </span>
                    </DropdownMenuItem>
                  )}
                  {onInsertRef && (
                    <DropdownMenuItem
                      className="pf-mobile-tile"
                      onSelect={onInsertRef}
                    >
                      <Icon name="MessageSquarePlus" />
                      <span className="truncate">
                        {t("Вставить в текущий чат")}
                      </span>
                    </DropdownMenuItem>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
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
              {(onCopyRef || onInsertRef) && <DropdownMenuSeparator />}
              {onCopyRef && (
                <DropdownMenuItem onSelect={onCopyRef}>
                  <Icon name="Copy" />
                  {root
                    ? t("Скопировать @project:ID")
                    : t("Скопировать @section:ID")}
                </DropdownMenuItem>
              )}
              {onInsertRef && (
                <DropdownMenuItem onSelect={onInsertRef}>
                  <Icon name="MessageSquarePlus" />
                  {t("Вставить в текущий чат")}
                </DropdownMenuItem>
              )}
            </>
          )}
          {onNewProjectGroup && (
            <DropdownMenuItem onSelect={onNewProjectGroup}>
              <Icon name="Layers" aria-hidden="true" />
              {t("Новая группа проектов")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {compact && onMarkAllRead && (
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
          <RowSortMenu itemKey={root ? projectKey(folder.projectId) : folderKey(folder.id)} />
          {notifications && (
            <FolderNotificationsMenu
              resolved={notifications.resolved}
              busy={notifications.busy}
              onSelect={notifications.onSelect}
            />
          )}
          {root && onProjectSettings && (
            <DropdownMenuItem onSelect={onProjectSettings}>
              <Icon name="Settings" />
              {t("Настройки проекта")}
            </DropdownMenuItem>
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
          {compact && (
            <div className="pf-mobile-primary-wrap">
              <DropdownMenuItem
                className="pf-mobile-primary-cta"
                onSelect={onNewChat}
              >
                <Icon name="MessageCirclePlus" />
                <span>{t("Новый чат")}</span>
              </DropdownMenuItem>
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
function Tree(props: PluginThreadListProps) {
  const language = useLanguage();
  const {
    threads: sourceThreads,
    projects,
    status,
    hasMorePages,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    fetchAllPages,
  } = useThreadPages();
  const tree = useTreeWithThreads(sourceThreads);
  const { rpc, error, refresh } = tree;
  const [moveError, setMoveError] = useState("");
  const reportDropError = (reason: unknown) => {
    setMoveError(errorText(reason));
    showPluginError(reason);
  };
  const filing = useSidebarFiling(tree, reportDropError);
  const { flags: threadFlags } = useThreadFlags();
  const { prefs, look } = useFolderLook(tree.data.folders);
  const { data, threads, projected } = useMemo(
    () => projectSidebarThreads(sourceThreads, projects, tree.data, filing.targets, prefs.view.groupByMachine),
    [sourceThreads, projects, tree.data, filing.targets, prefs.view.groupByMachine],
  );
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const listSettings = prefs.chatList;
  // Hidden projects and sections stay out of the tree unless «Show hidden» is on; their chats keep working.
  const {
    items: rawItems,
    savePrefs,
    saveItem,
    saveFolderNotifications,
    saveProjectGroupNotifications,
  } = usePrefs();
  const items = useMemo(() => inheritedStyles(data.projectGroups, rawItems), [data.projectGroups, rawItems]);
  const activeViewMode = resolveSidebarViewMode(prefs.view);
  const {
    collapseRecords,
    collapsedChats,
    expandedBranches,
    expanded,
    setExpanded,
    activeSnapshot,
    isProjectClosed,
    toggleFolder: toggle,
    markFoldersOpen,
    expandedSections,
    setExpandedSections,
    expandSections,
    toggleChatBranch,
    revealChatAncestors,
    collapseBranch,
    expandBranch,
    collapseAll: runCollapseAll,
    expandAll: runExpandAll,
  } = useSidebarCollapse(activeViewMode);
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
      ...(rawItems[key] ?? {}),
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
    () => new Map(sourceThreads.map((item) => [item.id, item])),
    [sourceThreads],
  );
  const bulkTargets = useMemo(() => {
    if (selection.ids.length < 2) return undefined;
    const resolved = selection.ids
      .map((id) => threadsById.get(id))
      .filter((item): item is PluginSidebarThread => Boolean(item));
    return resolved.length >= 2 ? resolved : undefined;
  }, [selection.ids, threadsById]);
  const treeRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!dropped.size) return;
    const row = Array.from(treeRef.current?.querySelectorAll<HTMLElement>("[data-pf-thread-id]") ?? [])
      .find((el) => dropped.has(el.dataset.pfThreadId!));
    row?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [dropped]);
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
  const chatDestination = (key: string): ChatDestination | undefined => {
    if (!key.startsWith("pg:")) return dropTargetsRef.current.get(key);
    const group = data.projectGroups.find((g) => g.id === key.slice(3));
    return group ? { key, group } : undefined;
  };
  const chatTargets = new Map<string, ChatTarget>();
  useLayoutEffect(() => {
    visibleOrderRef.current = getVisibleOrder();
  });
  useEffect(() => {
    if (selectionStore.getState().ids.length === 0) return;
    selectionStore.prune(new Set(getVisibleOrder()));
  });
  const [modal, setModal] = useState<Modal | null>(null);
  const [popup, setPopup] = useState<PopupTarget | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [projectGroupForm, setProjectGroupForm] =
    useState<ProjectGroupFormTarget | null>(null);
  const openNewProjectGroup = () => setProjectGroupForm({ mode: "create" });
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
    const target = projected.get(chat.id);
    if (target) {
      const natural = naturalPlaceOf(chat, data.bindings);
      if (target.kind === "folder" && natural === target.id) return;
      if (target.kind === "project" && !natural && target.id === chat.projectId) return;
      const origin = natural
        ? data.folders.find((f) => f.id === natural)
        : data.roots.find((r) => r.projectId === chat.projectId && r.hostId === chat.host?.id);
      const label = origin?.name ?? projects.find((p) => p.id === chat.projectId)?.name ?? t("Без проекта");
      return { label, path: `${t("Работает в")} ${origin?.path ?? label}` };
    }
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
        markFoldersOpen(
          movedFolderKeys(revealTree, folder, root, result.movedChats),
        );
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
        if (result.moved === 0) setMovingChats(chatsToMove);
      }
    } finally {
      setMoveBusy(false);
    }
  };
  const unplaceChats = async (chatsToUnplace: readonly PluginSidebarThread[]) => {
    setMoveError("");
    const visual = chatsToUnplace.filter((chat) => data.sidebarPlaces[chat.id]);
    if (visual.length) {
      filing.file(visual.map((chat) => chat.id), null);
      selectionStore.clear();
    }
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
  const orderContext = {
    rpc, data, threads, items: rawItems, saveItem,
    sortSectionsByActivity: listSettings.sortSectionsByActivity,
  };
  const applyDrop = async (save: () => Promise<void>) => {
    if (moveBusy) return;
    setMoveBusy(true);
    setMoveError("");
    setMoveNotice("");
    try {
      await save();
    } catch (e) {
      showPluginError(e);
    } finally {
      refresh();
      setMoveBusy(false);
    }
  };
  const pointerDrag = usePointerDrag({
    scrollElement: props.experimental_scrollElement,
    disabled: moveBusy,
    context: dropContext,
    getDropTarget: chatDestination,
    chatTargets,
    onReject: reportDropError,
    onDrop: (draggedThreads, target, insertion) => {
      const moving = insertion?.file ?? draggedThreads.filter((chat) =>
        chatTargets.get(chat.id)?.entry?.key !== target?.key,
      );
      if (!insertion && !moving.length) return;
      setMoveError("");
      setMoveNotice("");
      selectionStore.clear();
      if (target && moving.length) {
        markFoldersOpen([target.key]);
        const ancestors = new Set<string>();
        for (const chat of moving) {
          let id = chat.parentThreadId;
          while (id && !ancestors.has(id)) {
            ancestors.add(id);
            id = threadsById.get(id)?.parentThreadId ?? null;
          }
        }
        if (ancestors.size) revealChatAncestors([...ancestors]);
        if (filtering) resetSidebarFilters();
        setDropped(new Set(moving.map((chat) => chat.id)));
      }
      filing.file(
        moving.map((chat) => chat.id),
        target ? sidebarTarget(target) : null,
        async () => {
          if (insertion) await saveChatOrder(orderContext, insertion);
          if (moving.length) showSidebarNotice(
            t("Перемещено {moved} из {total}")
              .replace("{moved}", String(moving.length))
              .replace("{total}", String(moving.length)),
          );
        },
      );
    },
  });
  const activeDropKey = pointerDrag.activeDrag?.insertion
    ? null
    : (pointerDrag.activeDrag?.destination?.key ?? null);
  const activeDropRefused = !!pointerDrag.activeDrag?.refusal;
  const ensureBbSection = async (folderId: string): Promise<string | null> => {
    const res = await rpc.call("section_bb_id", { folderId });
    return res.bbSectionId;
  };
  const placeDrag = usePlaceDrag({
    disabled: moveBusy || pointerDrag.isDragging,
    scrollElement: props.experimental_scrollElement,
    resolveTree: (item, row) => planPlaceDrop(
      item, row, dropTargetsRef.current.get(row.key),
      { ...data, groupByMachine: prefs.view.groupByMachine },
    ),
    onDropTree: (drop) => void applyDrop(async () => {
      await savePlaceDrop(orderContext, drop);
      if (drop.position === "inside" && drop.key !== UNGROUP_KEY) {
        markFoldersOpen([drop.key]);
        if (drop.kind === "section") expandSections([drop.key]);
      }
    }),
    onDropComposer: (item, composer) => {
      void insertPlaceRef({
        folder: item.folder,
        root: item.root,
        allFolders: data.folders,
        sectionIds: data.sectionIds,
        ensureBbSection,
        composer,
      });
    },
  });
  const placement = placeDrag.activeDrag?.placement;
  const placePosition = (key: string) => placement?.key === key ? placement.position : undefined;
  const draggedPlace = placeDrag.activeDrag?.item;
  const showUngroup = !prefs.view.groupByMachine && draggedPlace && (
    "projectGroupId" in draggedPlace
      ? data.projectGroups.some((g) => g.id === draggedPlace.projectGroupId && g.parentId)
      : draggedPlace.root && !!data.projectGroupMembers[draggedPlace.folder.projectId]
  );
  const insertion = pointerDrag.activeDrag?.insertion;

  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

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
    revealChatAncestors(above);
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
  const personalProject = projects.find((p) => p.isPersonal);
  const open = (f: Folder, root: boolean, hostScope?: string) => {
    if (prefs.view.composePopup) {
      setPopup({
        projectId: f.projectId,
        folder: f,
        root,
        hostId: popupHostId(f, root, hostScope),
      });
      return;
    }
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
    (r) => showHidden || (!isHidden(r, true) && !isProjectGroupHidden(data.projectGroupMembers[r.projectId]??"",items)),
  );
  const revealTree = {
    groupByMachine: prefs.view.groupByMachine,
    roots: allVisibleRoots,
    folders: data.folders,
  };
  /** One entry per project; per-device copies are opened from the card or composer machine control. */
  const visibleRoots = allVisibleRoots.filter(
    (r, i) => allVisibleRoots.findIndex((x) => x.projectId === r.projectId) === i,
  );
  const viewListed = filterViewScopedThreads(threads, {
    mode: activeViewMode,
    allVisibleRoots,
    machines: data.machines,
    machineOrder: prefs.view.machineOrder,
    folders: data.folders,
    bindings: data.bindings,
    places: data.places,
    items,
    showHidden,
    projectGroupMembers: data.projectGroupMembers,
  });
  const unreadTotal = viewListed.filter(isUnreadChat).length;
  const busyTotal = viewListed.filter(isWorkingChat).length;
  const { pinnedTotal, pinnedSelected, togglePinnedFilter, resetPinnedFilter } =
    usePinnedFilter(viewListed);
  // Clear empty filters so later changes do not re-enable them.
  useEffect(() => {
    if (unreadFilter && !unreadTotal) setUnreadFilter(false);
    if (busyFilter && !busyTotal) setBusyFilter(false);
  }, [unreadFilter, unreadTotal, busyFilter, busyTotal]);
  const unreadSelected = unreadFilter && unreadTotal > 0;
  const workingSelected = busyFilter && busyTotal > 0;
  const needle = searchQuery.trim().toLowerCase();
  const searching = needle.length > 0;
  const statusFilter = unreadSelected || workingSelected || pinnedSelected;
  const filtering = statusFilter || searching;
  const chatsView = activeViewMode === "chats";
  const machinesView = activeViewMode === "machines";
  const folderById = new Map(data.folders.map((f) => [f.id, f]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const projectGroupNameByProjectId = buildProjectGroupNameMap(
    data.projectGroups,
    data.projectGroupMembers,
  );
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
  const shownThreads = computeShownThreads({
    allThreads: threads,
    viewListed,
    unreadSelected,
    workingSelected,
    pinnedSelected,
    searching,
    activeThreadId: props.activeThreadId,
    sameTreeGroup,
  });
  const shownThreadIdSet = new Set(shownThreads.map((c) => c.id));
  const partitionedGroups =
    !chatsView && !machinesView
      ? partitionProjectsByGroup(
          visibleRoots,
          data.projectGroups,
          data.projectGroupMembers,
        )
      : null;
  const { statuses, scopedStatuses } = useCollapsedStatuses({
    threads: viewListed,
    data,
    otherProjects,
    visibleRoots,
    chatsView,
    machinesView,
    threadFlags,
  });
  const hasPersonalOther = otherProjects.some((p) => p.isPersonal);
  const unplacedBucketThreads =
    !chatsView && !hasPersonalOther
      ? threads.filter((t) => {
          if (t.isArchived || (displayProject(t) || "")) return false;
          const p = place(t);
          return !p || !folderById.has(p);
        })
      : [];
  const {
    closedById,
    branchParentsByGroup,
    folderTargets: allFolderTargets,
    chatBranchIds: allThreadBranchIds,
    hasBulkTargets,
    canCollapseAll,
  } = computeSidebarBulkState({
    mode: activeViewMode,
    filtering,
    showHidden,
    language,
    activeThreadId: props.activeThreadId,
    threads,
    threadsById,
    viewListed,
    allVisibleRoots,
    visibleRoots,
    visibleFolders,
    folders: data.folders,
    bindings: data.bindings,
    places: data.places,
    folderById,
    rootByProject,
    otherProjects,
    otherProjectIds,
    unplacedBucketThreads,
    partitionedGroups,
    projectGroupMembers: data.projectGroupMembers,
    machines: data.machines,
    machineOrder: prefs.view.machineOrder,
    items,
    collapsedChats,
    expandedBranches,
    expanded,
    isClosed,
    isProjectClosed,
    displayProject,
    place,
  });
  const collapseAll = () =>
    runCollapseAll({
      folderTargets: allFolderTargets,
      chatBranchIds: allThreadBranchIds,
    });
  const expandAll = () =>
    runExpandAll({
      folderTargets: allFolderTargets,
      chatBranchIds: allThreadBranchIds,
    });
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
    if (!chatsView) {
      const entry = chatDestination(group);
      const key = chatStyleKey(entry, group);
      indexChatTree(roots, entry, key, items[key]?.chatOrder, chatTargets);
    }
    if (props.activeThreadId)
      openChain.current =
        ancestorsInTree(roots, props.activeThreadId) ?? openChain.current;
    const listOpts = {
      limit,
      hideIdleMs: opts?.hideIdleMs ?? listSettings.hideIdleHours * 60 * 60 * 1000,
      activeThreadId: props.activeThreadId,
      revealedThreadIds: dropped,
      collapsed: filtering ? undefined : collapsedChats,
      expandedBranches: filtering ? new Set(branchParentIds(ts)) : expandedBranches,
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
      bulkTargets?.some((item) => data.filed[item.id] !== undefined || data.sidebarPlaces[item.id]),
    );
    const renderNode = ({
      node,
      depth,
      expanded: open,
      summary,
    }: ChatRow<PluginSidebarThread>): React.ReactNode => {
      const thread = threadsById.get(node.thread.id) ?? node.thread;
      const branch = node.children.length > 0;
      const rowSelected = selectedIdSet.has(thread.id);
      const row = (
        <ThreadRow
          thread={thread}
          flagged={isThreadFlagged(threadFlags, thread.id)}
          threadDisplay={listSettings.threadDisplay}
          showRowMetadata={listSettings.showRowMetadata}
          provider={providersById.get(thread.providerId)}
          active={props.activeThreadId}
          selected={rowSelected}
          bulkTargets={rowSelected ? bulkTargets : undefined}
          dragging={pointerDrag.isDragging}
          dropPosition={insertion?.key === thread.id ? insertion.position : undefined}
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
            data.filed[thread.id] === undefined && !data.sidebarPlaces[thread.id]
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
      if (rowId === props.activeThreadId || selectedIdSet.has(rowId) || dropped.has(rowId)) {
        pinnedKeys.push(rowId);
      }
    }
    return (
      <div
        className="pf-chats"
        data-pf-chat-group={domGroupKey}
        data-pf-chat-container={chatsView ? undefined : group}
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
              : `${t("Показать все")} (${roots.length}${hasMorePages ? "+" : ""})`}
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
      ...(rawItems[key] ?? {}),
      hidden: nextProjectGroupHidden(data.projectGroups, groupId, rawItems),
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
    const unfilteredScopedThreads = scope?.threads ?? threads;
    const scopedThreads = statusFilter
      ? unfilteredScopedThreads.filter((t) => shownThreadIdSet.has(t.id))
      : unfilteredScopedThreads;
    const nodeKey = folderCollapseKey(f, root, hostScope);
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
        enabled: listSettings.sortSectionsByActivity && !items[hiddenKey(f, root)]?.manualSections,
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
        ? includeMatchedBranches(folderThreads, (c) =>
            threadTitleMatches(c, needle),
          )
        : folderThreads;
    const folderClosed =
      !filtering &&
      (closedById.get(nodeKey) ??
        isClosed(f, root, nodeKey, scopedFolders, unfilteredScopedThreads));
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
          minVisibleSections: listSettings.minVisibleSections,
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
    const summary = folderClosed && scope ? scopedStatuses(scope.threads) : statuses;
    const folderUnread = hasFolderUnread({
      folderId: f.id,
      projectId: f.projectId,
      root,
      folders: scopedFolders,
      bindings: data.bindings,
      places: data.places,
      threads: unfilteredScopedThreads,
    });
    const subtreeTargets = computeSubtreeCollapseTargets({
      folder: f,
      root,
      hostScope,
      nodeKey,
      folderClosed,
      filtering,
      scopedFolders,
      scopedThreads: unfilteredScopedThreads,
      visibleFolders,
      isFolderVisible,
      closedById,
      branchParentsByGroup,
      expandedBranches,
      displayProject,
      place,
    });
    const splitRollupPanes: readonly PluginSidebarSplitPane[] | undefined =
      (() => {
        if (!folderClosed || !splitLayout || splitLayout.panes.length <= 1) {
          return undefined;
        }
        const subtreeThreads = root
          ? unfilteredScopedThreads.filter(
              (item) => displayProject(item) === f.projectId && !item.isArchived,
            )
          : collectFolderThreads(
              f.id,
              f.projectId,
              scopedFolders,
              data.bindings,
              unfilteredScopedThreads,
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
          statusIcons={<CollapsedStatus statuses={root ? summary.project(f.projectId) : summary.section(f.id)} />}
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
                    threads: unfilteredScopedThreads,
                  })
              : undefined
          }
          onCopyRef={() =>
            void copyPlaceRef({
              folder: f,
              root,
              allFolders: data.folders,
              sectionIds: data.sectionIds,
              ensureBbSection,
            })
          }
          onInsertRef={() =>
            void insertPlaceRef({
              folder: f,
              root,
              allFolders: data.folders,
              sectionIds: data.sectionIds,
              ensureBbSection,
            })
          }
          onPointerDown={(event) =>
            placeDrag.onPointerDown(event, {
              folder: f,
              root,
              group,
              label: placeDisplayLabel(f, root, data.folders),
            })
          }
          shouldSuppressClick={placeDrag.shouldSuppressClick}
          onCollapseBranch={
            subtreeTargets.canCollapseBranch
              ? () =>
                  collapseBranch(
                    subtreeTargets.folderIds,
                    subtreeTargets.chatBranchIds,
                  )
              : undefined
          }
          onExpandBranch={
            subtreeTargets.canExpandBranch
              ? () =>
                  expandBranch(
                    subtreeTargets.folderIds,
                    subtreeTargets.chatBranchIds,
                  )
              : undefined
          }
          onToggle={() => !filtering && toggle(nodeKey, folderClosed)}
          onNewChat={() => open(f, root, hostScope)}
          dropKey={nodeKey}
          dropPosition={placePosition(nodeKey)}
          onNewProject={() => setNewProject(true)}
          onNewProjectGroup={root ? openNewProjectGroup : undefined}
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
          onProjectSettings={
            root
              ? () => {
                  nav.toPluginPanel("folders", {
                    subPath: `project-settings/${f.projectId}`,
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
                (hostScope
                  ? branchParentIds(
                      unfilteredScopedThreads.filter(
                        (t) =>
                          displayProject(t) === f.projectId &&
                          (root ? !place(t) : place(t) === f.id),
                      ),
                    ).length > 0
                  : branchParentsByGroup.has(
                      root ? `root:${f.projectId}` : `folder:${f.id}`,
                    )),
            })}
          </div>
        )}
      </div>
    );
  };
  const resetSidebarFilters = () => {
    setSearchQuery("");
    setUnreadFilter(false);
    setBusyFilter(false);
    resetPinnedFilter();
  };
  const searchBox = (
    <SidebarSearchInput
      value={searchQuery}
      inputRef={searchInputRef}
      onChange={setSearchQuery}
      onClear={() => setSearchQuery("")}
    />
  );
  const bulkToggleButton = hasBulkTargets ? (
    <SidebarBulkCollapseButton
      canCollapseAll={canCollapseAll}
      hasSnapshot={Boolean(activeSnapshot)}
      disabled={filtering}
      onClick={canCollapseAll ? collapseAll : expandAll}
    />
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
      <SidebarNewProjectButton
        compact={compact}
        onNewProject={() => setNewProject(true)}
        onNewProjectGroup={openNewProjectGroup}
      />
      {prefs.view.composePopup && personalProject && (
        <button type="button" className="pf-label mb-2" onClick={() => setPopup({ projectId: personalProject.id })}>
          <Icon name="MessageCirclePlus" /> {t("Новый чат в окне")}
        </button>
      )}
      {popup && (
        <ComposePopup target={popup} folders={data.folders} close={() => setPopup(null)} />
      )}
      {showUngroup && (
        <div className="pf-ungroup-wrap">
          <div
            className="pf-ungroup"
            data-pf-drop-key={UNGROUP_KEY}
            data-pf-position={placePosition(UNGROUP_KEY)}
          >
            <Icon name="Folder" />
            {t("Без группы (верхний уровень)")}
          </div>
        </div>
      )}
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
      <SidebarStatusChips
        unreadTotal={unreadTotal}
        busyTotal={busyTotal}
        pinnedTotal={pinnedTotal}
        unreadSelected={unreadSelected}
        workingSelected={workingSelected}
        pinnedSelected={pinnedSelected}
        onToggleUnread={() => setUnreadFilter((selected) => !selected)}
        onToggleBusy={() => setBusyFilter((selected) => !selected)}
        onTogglePinned={togglePinnedFilter}
      />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {status === "loading" && <p>{t("Загрузка…")}</p>}
      {activeViewMode === "chats" ? (
        (() => {
          const base = statusFilter ? shownThreads : viewListed;
          const filteredChats = searching
            ? includeMatchedBranches(base, (c) =>
                chatMatchesSearch(c, {
                  needle,
                  folders: data.folders,
                  folderById,
                  bindings: data.bindings,
                  places: data.places,
                  rootByProject,
                  projectById,
                  projectGroupNameByProjectId,
                  personalLabel: t("Без проекта"),
                }),
              )
            : base;
          if (filtering && !filteredChats.some((c) => !c.isArchived)) {
            return <SidebarEmptyFilter onReset={resetSidebarFilters} />;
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
              const groupName = projectGroupNameByProjectId.get(p.id);
              const nameMatched =
                searching &&
                (label.toLowerCase().includes(needle) ||
                  Boolean(groupName?.toLowerCase().includes(needle)));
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
                  enabled: listSettings.sortSectionsByActivity && !items[projectKey(p.id)]?.manualSections,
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
                  ? includeMatchedBranches(pThreads, (c) =>
                      threadTitleMatches(c, needle),
                    )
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
                    minVisibleSections: listSettings.minVisibleSections,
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
                    data-pf-position={placePosition(p.id)}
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
                      {projectClosed && <CollapsedStatus statuses={statuses.project(p.id)} />}
                    </button>
                    <button
                      className="pf-icon"
                      aria-label={t("Новый чат без проекта")}
                      onClick={() => {
                        if (prefs.view.composePopup) {
                          setPopup({ projectId: p.id });
                          return;
                        }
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
                ? includeMatchedBranches(baseUnplaced, (c) =>
                    threadTitleMatches(c, needle),
                  )
                : baseUnplaced;
            if (unplacedThreads.length === 0) return null;
            const bucketKey = "__pf_unplaced__";
            const bucketClosed = !filtering && isProjectClosed(bucketKey);
            const bucketUnread = unplacedBucketThreads.some((t) => !!t.isUnread);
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
                    {bucketClosed && <CollapsedStatus statuses={statuses.project("")} />}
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
                  renderStatus={(list) => <CollapsedStatus statuses={scopedStatuses(list).all} />}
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
                    nav.toPluginPanel("folders", {
                      subPath: "machine/" + encodeURIComponent(hostId),
                    });
                    props.onNavigate();
                  }}
                  renderProject={(root, scope, machineMatched) => {
                    const groupName = projectGroupNameByProjectId.get(
                      root.projectId,
                    );
                    const groupMatched =
                      searching &&
                      Boolean(groupName?.toLowerCase().includes(needle));
                    return node(
                      root,
                      true,
                      root.hostId,
                      scope,
                      Boolean(machineMatched) || groupMatched,
                    );
                  }}
                  filtering={filtering}
                  searchNeedle={searching ? needle : undefined}
                  empty={
                    renderedOther.length === 0 && !renderedUnplaced ? (
                      <SidebarEmptyFilter onReset={resetSidebarFilters} />
                    ) : undefined
                  }
                />
                {renderedOther}
                {renderedUnplaced}
              </>
            );
          }

          const groupNameMatched = (group: ProjectGroup) =>
            searching &&
            ancestors(data.projectGroups, group.id).some((g) =>
              g.name.toLowerCase().includes(needle),
            );
          const directChats = new Map<string, PluginSidebarThread[]>();
          const unreadGroups = new Set<string>();
          for (const chat of shownThreads) {
            if (chat.isArchived || !chat.projectId?.startsWith("pg:")) continue;
            const id = chat.projectId.slice(3);
            const list = directChats.get(id) ?? [];
            list.push(chat);
            directChats.set(id, list);
            if (isUnreadChat(chat) && !unreadGroups.has(id)) {
              for (const g of ancestors(data.projectGroups, id)) unreadGroups.add(g.id);
            }
          }
          const renderedUngrouped = (partitionedGroups?.ungrouped ?? [])
            .map((f) => node(f, true))
            .filter(Boolean);
          const hasRenderedOutsideGroups =
            renderedUngrouped.length > 0 ||
            renderedOther.length > 0 ||
            !!renderedUnplaced;
          const renderedGroups = (
            <ProjectGroupTree
              entries={partitionedGroups?.grouped ?? []}
              items={items}
              showHidden={showHidden}
              isClosed={(group) =>
                !filtering && isProjectClosed(`pg:${group.id}`)
              }
              childrenClassName="pf-children"
              childrenStyle={childrenStyle}
              empty={
                filtering && !hasRenderedOutsideGroups ? (
                  <SidebarEmptyFilter onReset={resetSidebarFilters} />
                ) : undefined
              }
              keepBranch={({ group, childGroups, renderedRoots, renderedChats }) =>
                !filtering ||
                !!renderedChats ||
                childGroups.length > 0 ||
                renderedRoots.length > 0 ||
                (groupNameMatched(group) && !statusFilter)
              }
              renderChats={(group) => {
                const list = directChats.get(group.id);
                if (!list) return null;
                const matches = searching && !groupNameMatched(group)
                  ? includeMatchedBranches(list, (chat) => threadTitleMatches(chat, needle))
                  : list;
                return matches.length ? rows(matches, `pg:${group.id}`) : null;
              }}
              renderProject={(f, { group }) =>
                node(f, true, undefined, undefined, groupNameMatched(group))
              }
              renderHeading={({ branch, group, hidden, closed }) => {
                const groupKey = `pg:${group.id}`;
                const groupUnread =
                  listSettings.boldUnread &&
                  (unreadGroups.has(group.id) || collectNestedRoots(branch).some((r) =>
                    hasFolderUnread({
                      folderId: r.id,
                      projectId: r.projectId,
                      root: true,
                      folders: data.folders,
                      bindings: data.bindings,
                      places: data.places,
                      threads,
                    }),
                  ));
                const groupNotifications = pushNotificationsAvailable
                  ? {
                      resolved: resolveProjectGroupNotification(
                        group.id,
                        rawItems,
                        data.projectGroups,
                      ),
                      busy: busyNotificationKey === projectGroupKey(group.id),
                      onSelect: (level: FolderNotificationChoice) =>
                        updateProjectGroupNotifications(group.id, level),
                    }
                  : undefined;
                return (
                  <ProjectGroupHeading
                    name={group.name}
                    dropKey={groupKey}
                    dropPosition={placePosition(groupKey)}
                    highlighted={activeDropKey === groupKey}
                    onPointerDown={(event) => placeDrag.onPointerDown(event, {
                      projectGroupId: group.id, label: group.name,
                    })}
                    closed={closed}
                    statusIcons={<CollapsedStatus statuses={statuses.group(group.id)} />}
                    unread={groupUnread}
                    hidden={hidden}
                    look={resolveProjectGroupStyle(group.id, items)}
                    notifications={groupNotifications}
                    onToggle={() => !placeDrag.shouldSuppressClick() && !filtering && toggle(groupKey, closed)}
                    onCreateGroup={() =>
                      setProjectGroupForm({ mode: "create", parentId: group.id })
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
                );
              }}
            />
          );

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
      <PlaceDragGhost drag={placeDrag.activeDrag} />
      <div className="pf-notice-overlay"><SidebarNotice /></div>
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
          <LazyMoveDialog
            folder={movingProject}
            onClose={() => setMovingProject(null)}
            onMoved={refresh}
          />
        )}
        {newProject && (
          <LazyProjectDialog
            defaultHostId={data.roots[0]?.hostId}
            open={newProject}
            onClose={() => setNewProject(false)}
            onCreated={refresh}
          />
        )}
        {modal && (
          <LazyFolderDialog
            modal={modal}
            onClose={() => setModal(null)}
            onCreated={(created) => {
              if (created) {
                expandSections(
                  createdFolderParentKeys(revealTree, modal.folder, created),
                );
              }
              refresh();
            }}
          />
        )}
        {projectGroupForm && (
          <LazyProjectGroupFormDialog
            target={projectGroupForm} groups={data.projectGroups}
            onClose={() => setProjectGroupForm(null)}
            onSaved={refresh}
          />
        )}
        {assigningProject && (
          <LazyAssignProjectGroupDialog
            project={assigningProject}
            groups={data.projectGroups}
            currentGroupId={
              data.projectGroupMembers[assigningProject.id] ?? null
            }
            onClose={() => setAssigningProject(null)}
            onSaved={refresh}
          />
        )}
        {stylingProjectGroup && (
          <LazyProjectGroupAppearanceDialog
            target={stylingProjectGroup}
            onClose={() => setStylingProjectGroup(null)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default definePluginApp((app) => {
  if (typeof app.slots.experimental_messageMetadata === "function") {
    app.slots.experimental_messageMetadata({
      id: "message-time",
      placement: "above",
      component: MessageTime,
    });
  }
  registerThreadFlagIcon(app);
  registerThreadFlagAction(app);
  registerSidebarThreadActions(app);
  app.slots.experimental_threadHeaderRow({
    id: "section-label",
    component: ThreadSectionLabel,
  });
  app.slots.experimental_threadHeaderRow({ id: "shared-files", component: SharedFiles });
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
    component: GuardedSectionEnvironmentInputs,
  });
  app.composer.customize({
    id: "place-drop-target",
    scopes: ["thread", "new-thread"],
    banners: [{ id: "anchor", chrome: "bare", component: GuardedDropAnchor }],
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
      { id: "popup-model", chrome: "bare", component: GuardedPopupModel },
      // Renders nothing of its own: it puts the tree into BB's project chip,
      // where the choice of place belongs.
      { id: "project-chip", chrome: "bare", component: GuardedProjectChip },
      {
        id: "section-picker",
        chrome: "bare",
        component: GuardedSectionAction,
      },
      { id: "native-draft", chrome: "bare", component: GuardedNativeDraft },
      { id: "section", chrome: "bare", component: GuardedSectionBanner },
    ],
  });
});
