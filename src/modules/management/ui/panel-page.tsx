import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEventHandler,
} from "react";
import { ComposePopup, type PopupTarget } from "../../compose-popup";
import { createPortal } from "react-dom";
import {
  experimental_NewThreadComposer as NewThreadComposer,
  experimental_useSidebarThreads,
  useBbNavigate,
  type PluginNavPanelProps,
} from "@get-bb/plugin-sdk/app";
import { Help, RuleFields, type RuleDraft } from "../../../../agents-apply";
import {
  AppearanceDialog,
  Glyph,
  ItemStyleEditor,
  rowDecoration,
  useFolderLook,
} from "../../../../appearance";
import {
  hasFolderUnread,
  placeOf,
  sortFoldersByActivity,
} from "../../../../chat-list";
import {
  chipTakeover,
  takeableProjectControl,
} from "../../../../composer-chip";
import { Button } from "../../../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../components/ui/icon";
import { Input } from "../../../../components/ui/input";
import { ensureErrorCatalogLoaded, errorText } from "../../../../error-text";
import {
  managedWorktreeEnvironment,
  type PermissionMode,
  type ReasoningLevel,
  type ServiceTier,
} from "../../../../execution";
import { ExecutionEditor } from "../../../../execution-ui";
import { LanguagePicker, direction, t, useLanguage } from "../../../../i18n";
import {
  MoveDialog,
  PendingMoves,
  PendingSectionMoves,
  SectionMoveDialog,
} from "../../../../move-dialog";
import {
  SettingsNav,
  SettingsPane,
  isSettingsSection,
  type SettingsSection,
} from "../../../../plugin-settings";
import {
  folderKey,
  projectGroupKey,
  projectKey,
  type FolderNotificationChoice,
} from "../../../../preferences";
import {
  resolveFolderNotification,
  resolveProjectGroupNotification,
} from "../../notifications/models/cascade";
import { CompatibilityLinksCard } from "../../clean-move";
import {
  inheritedStyles,
  nextProjectGroupHidden,
  partitionProjectsByGroup,
  resolveProjectGroupStyle,
  type ProjectGroup,
} from "../../project-groups";
import {
  AssignProjectGroupDialog,
  ProjectGroupAppearanceDialog,
  ProjectGroupFormDialog,
  ProjectGroupHeading,
  ProjectGroupTree,
  type ProjectGroupFormTarget,
} from "../../project-groups/ui";
import {
  FolderMutedBadge,
  FolderNotificationsMenu,
  usePushNotificationsAvailable,
} from "../../notifications/ui/folder-notifications-menu";
import { usePrefs } from "../../../../prefs-store";
import { SECTION_ENVIRONMENT_ID } from "../../../../section-environment";
import type { ComposerRequest, Folder } from "../../../../server";
import {
  SessionPolicyEditor,
  useSessionPolicyAvailable,
} from "../../../../session-policy-ui";
import { showPluginError } from "../../../shared/ui/notify";
import {
  MachinePanelCard,
  MachinePanelList,
  type MachineTab,
} from "../../machine-groups";
import { RepoLink } from "../../repo-hosting/ui";
import {
  markFolderThreadsRead,
  useThreadCommands,
} from "../../sidebar-actions";
import {
  anchorOf,
  foreignHost,
  isDetached,
  isGroupFolder,
  reparentTargets,
  sectionLevel,
  useTreeWithThreads,
  type Modal,
} from "../../tree-data";
import {
  ProjectWorkingFoldersPane,
  useWorkingFoldersAvailable,
} from "../../working-folders";
import { ProjectSettingsPage } from "../../project-settings";
import { ArchiveList } from "./settings-page";
import CopiesDialog from "./dialogs/copies-dialog";
import FolderDialog from "./dialogs/folder-dialog";
import MoveToGroupDialog from "./dialogs/move-to-group-dialog";
import ProjectDialog from "./dialogs/project-dialog";

export function Panel({ subPath }: PluginNavPanelProps) {
  useEffect(() => {
    void ensureErrorCatalogLoaded();
  }, []);
  const { threads } = experimental_useSidebarThreads();
  const { rpc, data, error, refresh } = useTreeWithThreads(threads);
  const sessionPolicyAvailable = useSessionPolicyAvailable();
  const workingFoldersAvailable = useWorkingFoldersAvailable();
  const [submitError, setSubmitError] = useState("");
  const composeRef = useRef<HTMLDivElement>(null);
  const [containedCompose, setContainedCompose] = useState(false);
  const [projectSlot, setProjectSlot] = useState<{
    node: HTMLElement;
    className: string;
  } | null>(null);
  /**
   * What a new chat in the chosen place starts with. These are seeds for BB's
   * own composer, not locks: its pickers still win, and a group nobody pinned
   * leaves BB's remembered choice exactly as it was. The composer re-seeds
   * every selection when a seed changes, so it is mounted only once the
   * values for the chosen folder have arrived.
   */
  const [chatSeeds, setChatSeeds] = useState<{
    key: string;
    seeds: {
      defaultProviderId?: string;
      defaultModel?: string;
      defaultReasoningLevel?: ReasoningLevel;
      defaultServiceTier?: ServiceTier;
      defaultPermissionMode?: PermissionMode;
      defaultEnvironment?:
        | ReturnType<typeof managedWorktreeEnvironment>
        | {
            type: "provider";
            environmentProviderId: "project-checkout";
            machine: { type: "existing"; hostId: string };
            inputs: { path: string };
          }
        | {
            type: "provider";
            environmentProviderId: typeof SECTION_ENVIRONMENT_ID;
            machine: { type: "existing"; hostId: string };
            inputs: { folderId: string };
          };
    };
  } | null>(null);
  useEffect(() => {
    const owner = composeRef.current;
    if (!owner) return;
    const takeover = chipTakeover(
      () => takeableProjectControl(owner),
      setProjectSlot,
    );
    const varName = "--composer-editor-available-height";
    const overflowAttr = "data-pf-overflow";
    // Below this height, keep layout="document" so BB places inline mention
    // suggestions below the editor instead of clipping them above a short pane.
    const minContainedHeight = 320;
    let observedShell: HTMLElement | null = null;
    let observedEditor: HTMLElement | null = null;
    const syncComposerHeight = () => {
      const shell = owner.querySelector<HTMLElement>("[data-promptbox-shell]");
      const editor = owner.querySelector<HTMLElement>(
        "[data-promptbox-editor-scroll]",
      );
      if (ro) {
        if (observedShell && observedShell !== shell) ro.unobserve(observedShell);
        if (observedEditor && observedEditor !== editor)
          ro.unobserve(observedEditor);
        if (shell && observedShell !== shell) ro.observe(shell);
        if (editor && observedEditor !== editor) ro.observe(editor);
        observedShell = shell;
        observedEditor = editor;
      }
      if (owner.clientHeight <= 0) {
        setContainedCompose(false);
        owner.removeAttribute(overflowAttr);
        if (owner.style.getPropertyValue(varName))
          owner.style.removeProperty(varName);
        return;
      }
      setContainedCompose(owner.clientHeight >= minContainedHeight);
      if (!shell || !editor) {
        owner.removeAttribute(overflowAttr);
        if (owner.style.getPropertyValue(varName))
          owner.style.removeProperty(varName);
        return;
      }
      const cs = getComputedStyle(owner);
      const padY =
        (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const innerH = owner.clientHeight - padY;
      const chromeH = shell.offsetHeight - editor.offsetHeight;
      let extraH = 0;
      for (const child of Array.from(owner.children)) {
        if (child instanceof HTMLElement && !child.contains(shell)) {
          extraH += child.offsetHeight;
        }
      }
      const avail = Math.max(28, Math.floor(innerH - chromeH - extraH));
      const next = `${avail}px`;
      if (owner.style.getPropertyValue(varName) !== next) {
        owner.style.setProperty(varName, next);
      }
      // BB's editor can stay taller than the cap (for example on BB 0.51).
      // Measure the shell after applying it, without counting inline popovers.
      const needsScroll = shell.offsetHeight + extraH > innerH + 1;
      if (needsScroll) owner.setAttribute(overflowAttr, "true");
      else owner.removeAttribute(overflowAttr);
    };
    const ro =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => syncComposerHeight())
        : null;
    ro?.observe(owner);
    const syncAll = () => {
      takeover.sync();
      syncComposerHeight();
    };
    syncAll();
    const observer = new MutationObserver(syncAll);
    observer.observe(owner, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      ro?.disconnect();
      owner.removeAttribute(overflowAttr);
      owner.style.removeProperty(varName);
      takeover.release();
    };
  }, [subPath, data.folders.length, data.roots.length]);
  useLanguage();
  const threadActions = useThreadCommands();
  const [modal, setModal] = useState<Modal | null>(null);
  const [popup, setPopup] = useState<PopupTarget | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [movingProject, setMovingProject] = useState<Folder | null>(null);
  const [movingSection, setMovingSection] = useState<Folder | null>(null);
  const [movingSectionHost, setMovingSectionHost] = useState<string | null>(
    null,
  );
  const [copyRoot, setCopyRoot] = useState<Folder | null>(null);
  const { prefs, look } = useFolderLook(data.folders);
  // Hide/show from the management page, the same flag the sidebar menu sets.
  const {
    items: itemStyles,
    saveItem: saveItemStyle,
    saveFolderNotifications,
    saveProjectGroupNotifications,
  } = usePrefs();
  const effectiveStyles=inheritedStyles(data.projectGroups,itemStyles);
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
  const [projectGroupDropId, setProjectGroupDropId] = useState<string | null>(
    null,
  );
  const pushNotificationsAvailable = usePushNotificationsAvailable();
  const [busyNotificationKey, setBusyNotificationKey] = useState<string | null>(
    null,
  );
  const updatePanelNotifications = (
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
  const updatePanelProjectGroupNotifications = (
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
  const togglePanelProjectGroupHidden = (groupId: string) => {
    const key = projectGroupKey(groupId);
    void saveItemStyle(key, {
      ...(itemStyles[key] ?? {}),
      hidden: nextProjectGroupHidden(data.projectGroups, groupId, itemStyles),
    }).catch((e) => showPluginError(e));
  };
  const deletePanelProjectGroup = async (group: ProjectGroup) => {
    if (
      !confirm(
        t(
          "Удалить группу проектов «{name}»? Проекты останутся на месте и вернутся на верхний уровень.",
        ).replace("{name}", group.name),
      )
    )
      return;
    setReorderError("");
    try {
      await rpc.call("project_group_delete", { groupId: group.id });
      refresh();
    } catch (e) {
      setReorderError(errorText(e));
    }
  };
  const assignProjectToGroup = async (
    projectId: string,
    groupId: string | null,
  ) => {
    setReorderError("");
    try {
      await rpc.call("project_group_assign", { projectId, groupId });
      refresh();
    } catch (e) {
      setReorderError(errorText(e));
    }
  };
  const moveProjectGroup = async (groupId: string, dir: -1 | 1) => {
    const ordered = [...data.projectGroups]
      .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))
      .map((g) => g.id);
    const idx = ordered.indexOf(groupId);
    const parent=data.projectGroups.find(g=>g.id===groupId)?.parentId;
    const siblings = ordered.filter(id=>data.projectGroups.find(g=>g.id===id)?.parentId===parent);
    const target = ordered.indexOf(siblings[siblings.indexOf(groupId)+dir]!);
    if (idx < 0 || target < 0 || target >= ordered.length) return;
    [ordered[idx], ordered[target]] = [ordered[target]!, ordered[idx]!];
    setReorderError("");
    try {
      await rpc.call("project_group_reorder", { ids: ordered });
      refresh();
    } catch (e) {
      setReorderError(errorText(e));
    }
  };
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(
    null,
  );
  const [machineTab, setMachineTab] = useState<MachineTab>("style");
  const [newProjectHost, setNewProjectHost] = useState<string | undefined>(
    undefined,
  );
  const panelHiddenKey = (f: Folder, root: boolean) =>
    root ? projectKey(f.projectId) : folderKey(f.id);
  const panelHidden = (f: Folder, root: boolean) =>
    itemStyles[panelHiddenKey(f, root)]?.hidden === true;
  const togglePanelHidden = (f: Folder, root: boolean) => {
    const key = panelHiddenKey(f, root);
    void saveItemStyle(key, {
      ...(itemStyles[key] ?? {}),
      hidden: panelHidden(f, root) ? undefined : true,
    }).catch((e) => showPluginError(e));
  };
  const [styling, setStyling] = useState<{
    projectId: string;
    folder: Folder | null;
    name: string;
  } | null>(null);
  /** Device preselected in the working-copies dialog, when it opens from a free tab. */
  const [copyHost, setCopyHost] = useState<string | null>(null);
  /** Device tab in the project card; null = the selected root's own device. */
  const [cardHostState, setCardHostState] = useState<string | null>(null);
  /** AGENTS.md draft of the card's active device copy: draft, saved copy, its CLAUDE.md. */
  const [cardDraft, setCardDraft] = useState<string | null>(null);
  const [cardSaved, setCardSaved] = useState("");
  const [cardClaude, setCardClaude] = useState<string | null>(null);
  const [cardClaudeDraft, setCardClaudeDraft] = useState<string | null>(null);
  const [cardSaving, setCardSaving] = useState(false);
  const [cardRuleError, setCardRuleError] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selectNode = (key: string) => {
    setSelectedMachineId(null);
    setSelectedKey(key);
  };
  const [detailsPane, setDetailsPane] = useState<
    "rules" | "execution" | "session" | "working-folders" | "style"
  >("rules");
  /** Settings section shown while no project or section is selected. */
  const [settingsView, setSettingsView] = useState<SettingsSection>("list");
  const [sideClosed, setSideClosed] = useState<Record<string, boolean>>({});
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [dragInfo, setDragInfo] = useState<{
    key: string;
    scope: string;
  } | null>(null);
  const [dropKey, setDropKey] = useState<{
    key: string;
    pos: "above" | "below" | "into";
  } | null>(null);
  const [regrouping, setRegrouping] = useState<Folder | null>(null);
  const reparent = async (folderId: string, parentId: string | null) => {
    setReorderError("");
    try {
      await rpc.call("section_reparent", { folderId, parentId });
      refresh();
    } catch (e) {
      setReorderError(errorText(e));
    }
  };
  const deleteGroup = async (g: Folder) => {
    if (data.folders.some((c) => c.parentId === g.id)) {
      setReorderError(
        t("Группа не пустая: сначала перенесите или заархивируйте её разделы."),
      );
      return;
    }
    if (!confirm(`${t("Удалить группу")} «${g.name}»?`)) return;
    try {
      await rpc.call("group_delete", { folderId: g.id });
      if (selectedKey === g.id) setSelectedKey(null);
      refresh();
    } catch (e) {
      setReorderError(errorText(e));
    }
  };
  const [reorderError, setReorderError] = useState("");
  const [ruleDraft, setRuleDraft] = useState<RuleDraft | null>(null);
  const [ruleDraftSaved, setRuleDraftSaved] = useState<RuleDraft | null>(null);
  const [ruleSaving, setRuleSaving] = useState(false);
  const [ruleSaved, setRuleSaved] = useState(false);
  const [ruleError, setRuleError] = useState("");
  /** The mode saved for the folder; the open tab may differ until saved. */
  const [ruleModeSaved, setRuleModeSaved] = useState<
    "manual" | "inherit" | "custom" | null
  >(null);
  const nav = useBbNavigate();
  const [action, projectId, folderId, scopedChatHost] = (subPath || "")
    .replace(/^\//, "")
    .split("/")
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
  const f =
    data.folders.find((f) => f.id === folderId && f.projectId === projectId) ??
    data.roots.find(
      (r) => r.projectId === projectId && folderId === `root:${r.hostId}`,
    );
  const rootSelected = folderId?.startsWith("root:") ?? false;
  /** A group runs chats where its nearest section, else the project root, does. */
  const envSection =
    f && !rootSelected
      ? isGroupFolder(f)
        ? anchorOf(data.folders, f)
        : f
      : null;
  const runIn =
    f && isGroupFolder(f)
      ? (envSection ??
        data.roots.find(
          (r) => r.projectId === f.projectId && r.hostId === (scopedChatHost ?? f.hostId),
        ) ??
        data.roots.find((r) => r.projectId === f.projectId))
      : f;
  const launchHost = scopedChatHost ?? (runIn ?? f)?.hostId;
  const seedKey =
    action === "chat" && f
      ? `${f.projectId}:${rootSelected ? "" : f.id}:${launchHost}`
      : "";
  useEffect(() => {
    if (!seedKey || !f) return;
    let live = true;
    const read = async () => {
      // A place that cannot be read still opens a chat: BB's own defaults.
      let seeds: NonNullable<typeof chatSeeds>["seeds"] = {};
      try {
        const r = await rpc.call("execution_launch_read", {
          projectId: f.projectId,
          folderId: rootSelected ? null : f.id,
          ...(launchHost ? { hostId: launchHost } : {}),
        });
        const model = r.effective.model;
        const place = r.place;
        seeds = {
          ...(model
            ? {
                defaultProviderId: model.providerId,
                defaultModel: model.model,
                ...(model.reasoningLevel
                  ? { defaultReasoningLevel: model.reasoningLevel }
                  : {}),
                ...(model.serviceTier
                  ? { defaultServiceTier: model.serviceTier }
                  : {}),
              }
            : {}),
          ...(r.effective.permissionMode
            ? { defaultPermissionMode: r.effective.permissionMode.value }
            : {}),
          defaultEnvironment:
            r.effective.environment?.value === "worktree"
              ? managedWorktreeEnvironment(place.hostId)
              : envSection
                ? {
                    type: "provider",
                    environmentProviderId: SECTION_ENVIRONMENT_ID,
                    machine: { type: "existing", hostId: place.hostId },
                    inputs: { folderId: envSection.id },
                  }
                : {
                    type: "provider",
                    environmentProviderId: "project-checkout",
                    machine: { type: "existing", hostId: place.hostId },
                    inputs: { path: place.path },
                  },
        };
      } catch {}
      if (live) setChatSeeds({ key: seedKey, seeds });
    };
    void read();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey, rpc]);
  // `settings/<section>` opens a plugin settings section.
  useEffect(() => {
    if (action !== "settings" || !projectId || !isSettingsSection(projectId))
      return;
    setSelectedKey(null);
    setSelectedMachineId(null);
    setSettingsView(projectId);
  }, [action, projectId]);
  // `machine/<hostId>` opens management with that machine card selected.
  useEffect(() => {
    if (action !== "machine" || !projectId) return;
    setSelectedKey(null);
    setSelectedMachineId(projectId);
    setMachineTab("style");
  }, [action, projectId]);
  // `select/<project>/<folder-or-root:host>` opens management with the row selected.
  useEffect(() => {
    if (action !== "select" || !projectId) return;
    setSelectedMachineId(null);
    setSelectedKey(
      folderId?.startsWith("root:")
        ? `${projectId}|${folderId.slice("root:".length)}`
        : (folderId ?? null),
    );
  }, [action, projectId, folderId]);
  // Expand the project when management opens directly on one of its sections.
  useEffect(() => {
    if (action !== "select" || !projectId || !folderId || folderId.startsWith("root:"))
      return;
    const projRoot = data.roots.find((r) => r.projectId === projectId);
    if (!projRoot) return;
    const rootKey = `${projRoot.projectId}|${projRoot.hostId}`;
    setSideClosed((old) => (old[rootKey] === false ? old : { ...old, [rootKey]: false }));
  }, [action, projectId, folderId, data.roots]);
  const machineName = (hostId: string) =>
    data.machines.find((m) => m.id === hostId)?.name ?? hostId;
  const projectCopies = (projectId: string) =>
    data.roots.filter((r) => r.projectId === projectId);
  /** One project entry in the tree; per-device copies live in the copies dialog. */
  const visibleRoots = data.roots.filter(
    (r, i) => data.roots.findIndex((x) => x.projectId === r.projectId) === i,
  );
  const sectionMenu = (r: Folder, depth = 0): React.ReactNode => {
    const otherHost =
      depth > 0 ? foreignHost(data.folders, data.roots, r) : null;
    const selected =
      depth === 0
        ? rootSelected && f?.projectId === r.projectId
        : f?.id === r.id;
    return (
      <div key={r.id}>
        <DropdownMenuItem
          style={depth > 0 ? { paddingLeft: 8 + depth * 16 } : undefined}
          onSelect={() => {
            setSubmitError("");
            const dest =
              depth === 0
                ? `root:${
                    rootSelected && f?.projectId === r.projectId
                      ? f.hostId
                      : r.hostId
                  }`
                : r.id;
            nav.toPluginPanel("folders", {
              subPath: `chat/${r.projectId}/${dest}`,
            });
          }}
        >
          <Icon name={isGroupFolder(r) ? "Layers" : "Folder"} />
          {r.name}
          {otherHost && (
            <span className="pf-menu-host">· {machineName(otherHost)}</span>
          )}
          {selected ? " ✓" : ""}
        </DropdownMenuItem>
        {data.folders
          .filter(
            (c) =>
              c.projectId === r.projectId &&
              c.parentId === (depth === 0 ? null : r.id),
          )
          .map((c) => sectionMenu(c, depth + 1))}
      </div>
    );
  };
  const selectedNames: string[] = [];
  let ancestor = f;
  const visited = new Set<string>();
  while (ancestor && !visited.has(ancestor.id)) {
    visited.add(ancestor.id);
    selectedNames.unshift(ancestor.name);
    ancestor = ancestor.parentId
      ? data.folders.find((x) => x.id === ancestor!.parentId)
      : undefined;
  }
  const projectName =
    data.roots.find((r) => r.projectId === projectId && r.hostId === f?.hostId)
      ?.name ?? data.roots.find((r) => r.projectId === projectId)?.name;
  if (!rootSelected && projectName) selectedNames.unshift(projectName);
  const levelOf = (f: Folder) => sectionLevel(data.folders, f);
  const scopeOf = (root: boolean, f: Folder) =>
    root ? "projects" : (f.parentId ?? `project:${f.projectId}`);
  const siblingKeys = (scope: string): string[] =>
    scope === "projects"
      ? visibleRoots.map((r) => `${r.projectId}|${r.hostId}`)
      : scope.startsWith("project:")
        ? data.folders
            .filter(
              (x) =>
                !x.parentId && x.projectId === scope.slice("project:".length),
            )
            .map((x) => x.id)
        : data.folders.filter((x) => x.parentId === scope).map((x) => x.id);
  const reorder = (scope: string, from: string, to: string, below = false) => {
    setReorderError("");
    const ids = siblingKeys(scope);
    const i = ids.indexOf(from);
    const j = ids.indexOf(to);
    if (i < 0 || j < 0 || (i === j && !below)) return;
    ids.splice(i, 1);
    ids.splice(ids.indexOf(to) + (below ? 1 : 0), 0, from);
    const call =
      scope === "projects"
        ? rpc.call("reorder", {
            kind: "projects",
            ids: ids.map((k) => k.split("|")[0]),
          })
        : rpc.call("reorder", {
            kind: "sections",
            projectId:
              data.folders.find((x) => x.id === ids[0])?.projectId ?? "",
            parentId: scope.startsWith("project:") ? null : scope,
            ids,
          });
    call.then(
      () => refresh(),
      (e) => setReorderError(errorText(e)),
    );
  };
  const sideNode = (f: Folder, root: boolean): React.ReactNode => {
    const key = root ? `${f.projectId}|${f.hostId}` : f.id;
    const children = data.folders.filter(
      (c) => c.projectId === f.projectId && c.parentId === (root ? null : f.id),
    );
    const open = root ? sideClosed[key] === false : !sideClosed[key];
    const level = root ? 0 : levelOf(f);
    const group = !root && isGroupFolder(f);
    const target = { projectId: f.projectId, folderId: root ? null : f.id };
    const scope = scopeOf(root, f);
    const dragged =
      dragInfo && !dragInfo.key.includes("|")
        ? data.folders.find((x) => x.id === dragInfo.key)
        : undefined;
    // Dropping a section on a group (or on its folder parent) regroups it without moving files.
    const canNest =
      !!dragged &&
      dragged.id !== f.id &&
      reparentTargets(data.folders, dragged, data.roots).some(
        (x) =>
          x.id === (root ? null : f.id) &&
          (root ? f.projectId === dragged.projectId : true),
      );
    const siblings = siblingKeys(scope);
    const at = siblings.indexOf(key);
    const move = (dir: -1 | 1) => {
      const other = siblings[at + dir];
      if (other) reorder(scope, key, other);
    };
    const dropHere = dropKey?.key === key ? dropKey.pos : null;
    const folderLook = look(f.projectId, root ? null : f);
    const row = rowDecoration(folderLook);
    const folderUnread = hasFolderUnread({
      folderId: f.id,
      projectId: f.projectId,
      root,
      folders: data.folders,
      bindings: data.bindings,
      places: data.places,
      threads,
    });
    return (
      <div key={key} className={root ? "pf-side-project" : undefined}>
        <div
          className={
            "pf-side-row" +
            row.className +
            (selectedKey === key ? " pf-selected" : "") +
            (dropHere ? ` pf-drop-${dropHere}` : "")
          }
          style={row.style}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData("text/plain", key);
            event.dataTransfer.effectAllowed = "move";
            setDragInfo({ key, scope });
          }}
          onDragEnd={() => {
            setDragInfo(null);
            setDropKey(null);
          }}
          onDragOver={(event) => {
            if (!dragInfo || dragInfo.key === key) return;
            if (dragInfo.scope !== scope) {
              if (!canNest) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDropKey({ key, pos: "into" });
              return;
            }
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            const rect = event.currentTarget.getBoundingClientRect();
            setDropKey({
              key,
              pos:
                event.clientY < rect.top + rect.height / 2 ? "above" : "below",
            });
          }}
          onDrop={(event) => {
            event.preventDefault();
            const info = dragInfo;
            const drop = dropKey;
            setDragInfo(null);
            setDropKey(null);
            if (!info || !drop || drop.key !== key) return;
            if (drop.pos === "into") {
              void reparent(info.key, root ? null : f.id);
              return;
            }
            reorder(scope, info.key, key, drop.pos === "below");
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenuKey(key);
          }}
        >
          <button
            type="button"
            className="pf-icon"
            aria-label={f.name}
            aria-expanded={open}
            style={{ visibility: children.length ? "visible" : "hidden" }}
            onClick={() => setSideClosed((old) => ({ ...old, [key]: open }))}
          >
            <Icon name={open ? "ChevronDown" : "ChevronRight"} />
          </button>
          <button
            type="button"
            className="pf-side-label"
            title={f.path}
            onClick={() => selectNode(key)}
          >
            <Glyph {...folderLook} />
            <span>{f.name}</span>
            {pushNotificationsAvailable && (
              <FolderMutedBadge
                resolved={resolveFolderNotification(
                  { projectId: f.projectId, folderId: root ? null : f.id },
                  data.folders,
                  effectiveStyles,
                  data.projectGroupMembers,
                )}
              />
            )}
          </button>
          <DropdownMenu
            open={menuKey === key}
            onOpenChange={(o) => setMenuKey(o ? key : null)}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="pf-icon"
                aria-label={`${t("Действия")}: ${f.name}`}
              >
                <Icon name="MoreHorizontal" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {folderUnread && (
                <DropdownMenuItem
                  onSelect={() =>
                    markFolderThreadsRead(threadActions.setRead, {
                      folderId: f.id,
                      projectId: f.projectId,
                      root,
                      folders: data.folders,
                      bindings: data.bindings,
                      places: data.places,
                      threads,
                    })
                  }
                >
                  <Icon name="Check" />
                  {t("Прочитать всё")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onSelect={() =>
                  prefs.view.composePopup
                    ? setPopup({ projectId: f.projectId, folder: f, root })
                    : nav.toPluginPanel("folders", {
                    subPath: `chat/${f.projectId}/${
                      root ? `root:${f.hostId}` : f.id
                    }`,
                  })
                }
              >
                <Icon name="MessageCirclePlus" />
                {t("Новый чат")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  setModal({ action: "create", target, folder: f, level })
                }
              >
                <Icon name="SectionAdd" />
                {t("Новый раздел")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  setModal({ action: "group", target, folder: f, level })
                }
              >
                <Icon name="Layers" />
                {t("Новая группа")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => selectNode(key)}>
                <Icon name="SlidersHorizontal" />
                {t("Настройка")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  setStyling({
                    projectId: f.projectId,
                    folder: root ? null : f,
                    name: f.name,
                  })
                }
              >
                <Icon name="Palette" />
                {t("Оформление")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => togglePanelHidden(f, root)}>
                <Icon name={panelHidden(f, root) ? "Eye" : "EyeOff"} />
                {panelHidden(f, root)
                  ? t("Показать в дереве")
                  : t("Скрыть из дерева")}
              </DropdownMenuItem>
              {pushNotificationsAvailable && (
                <FolderNotificationsMenu
                  resolved={resolveFolderNotification(
                    { projectId: f.projectId, folderId: root ? null : f.id },
                    data.folders,
                    effectiveStyles,
                    data.projectGroupMembers,
                  )}
                  busy={
                    busyNotificationKey ===
                    (root ? projectKey(f.projectId) : folderKey(f.id))
                  }
                  onSelect={(level) => updatePanelNotifications(f, root, level)}
                />
              )}
              {root && (
                <DropdownMenuItem onSelect={() => setNewProject(true)}>
                  <Icon name="FolderPlus" />
                  {t("Новый проект")}
                </DropdownMenuItem>
              )}
              {root && (
                <DropdownMenuItem
                  onSelect={() => setProjectGroupForm({ mode: "create" })}
                >
                  <Icon name="Layers" />
                  {t("Новая группа проектов")}
                </DropdownMenuItem>
              )}
              {root && (
                <DropdownMenuItem
                  onSelect={() =>
                    setAssigningProject({ id: f.projectId, name: f.name })
                  }
                >
                  <Icon name="MoveTo" />
                  {t("Переместить в группу проектов…")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {(root || !group) && (
                <DropdownMenuItem
                  onSelect={() =>
                    setModal({
                      action: "rules",
                      target,
                      folder: f,
                      level,
                      copies: projectCopies(f.projectId),
                    })
                  }
                >
                  <Icon name="Settings" />
                  {t("Правила")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onSelect={() =>
                  setModal({ action: "rename", target, folder: f, level })
                }
              >
                <Icon name="Edit" />
                {t("Переименовать")}
              </DropdownMenuItem>
              {!root &&
                reparentTargets(data.folders, f, data.roots).length > 0 && (
                  <DropdownMenuItem onSelect={() => setRegrouping(f)}>
                    <Icon name="MoveTo" />
                    {t("Переместить в группу…")}
                  </DropdownMenuItem>
                )}
              {!root && !group && (
                <DropdownMenuItem onSelect={() => setMovingSection(f)}>
                  <Icon name="FolderExport" />
                  {t("Изменить путь")}
                </DropdownMenuItem>
              )}
              {root && (
                <DropdownMenuItem onSelect={() => setMovingProject(f)}>
                  <Icon name="Folder" />
                  {t("Перенести")}
                </DropdownMenuItem>
              )}
              {root && (
                <DropdownMenuItem onSelect={() => setCopyRoot(f)}>
                  <Icon name="Copy" />
                  {t("Рабочие копии")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={at <= 0} onSelect={() => move(-1)}>
                {t("Сдвинуть вверх")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={at < 0 || at >= siblings.length - 1}
                onSelect={() => move(1)}
              >
                {t("Сдвинуть вниз")}
              </DropdownMenuItem>
              {group && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => void deleteGroup(f)}
                >
                  <Icon name="Trash2" />
                  {t("Удалить группу")}
                </DropdownMenuItem>
              )}
              {!root && !group && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    setModal({
                      action: "forget",
                      target: { projectId: f.projectId, folderId: f.id },
                      folder: f,
                      level,
                    })
                  }
                >
                  <Icon name="Trash2" />
                  {t("Удалить")}
                </DropdownMenuItem>
              )}
              {root && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() =>
                      setModal({
                        action: "remove",
                        target: {
                          projectId: f.projectId,
                          folderId: null,
                        },
                        folder: f,
                        level,
                      })
                    }
                  >
                    <Icon name="Trash2" />
                    {t("Удалить")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {open && children.length > 0 && (
          <div className="pf-side-children">
            {children.map((c) => sideNode(c, false))}
          </div>
        )}
      </div>
    );
  };
  const selectedNode = (() => {
    if (!selectedKey) return null;
    if (selectedKey.includes("|")) {
      const [projectId, hostId] = selectedKey.split("|");
      return (
        data.roots.find(
          (r) => r.projectId === projectId && r.hostId === hostId,
        ) ?? null
      );
    }
    return data.folders.find((x) => x.id === selectedKey) ?? null;
  })();
  const sel = selectedNode;
  const selRoot = !!sel && (selectedKey?.includes("|") ?? false);
  const selLevel = sel && !selRoot ? levelOf(sel) : 0;
  const selGroup = !selRoot && isGroupFolder(sel);
  const selRulesAllowed = !!sel && (selRoot || !selGroup);
  useEffect(() => {
    if (!selectedNode || !selRulesAllowed) {
      setRuleDraft(null);
      setRuleDraftSaved(null);
      setRuleModeSaved(null);
      setDetailsPane("rules");
      return;
    }
    let live = true;
    rpc
      .call("rules_read", {
        projectId: selectedNode.projectId,
        folderId: selRoot ? null : selectedNode.id,
      })
      .then(
        (r) => {
          if (live) {
            const loadedDraft: RuleDraft = {
              mode: r.mode,
              sectionTemplate: r.template || r.suggestedSection,
              projectTemplate: r.projectTemplate || r.suggestedProject,
              custom: r.custom,
              customTarget: r.customTarget,
              startup: r.startup,
            };
            setRuleDraft(loadedDraft);
            setRuleDraftSaved(loadedDraft);
            setRuleModeSaved(r.mode);
          }
        },
        () => {
          if (live) {
            setRuleDraft(null);
            setRuleDraftSaved(null);
            setRuleModeSaved(null);
          }
        },
      );
    return () => {
      live = false;
    };
    // The row itself, not just the key: a card opened by deep link or from the
    // ⋯ menu has its key before the tree has loaded, and without the resolved
    // node here the first run bailed out and nothing ever asked again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedKey,
    selectedNode?.id,
    selectedNode?.projectId,
    selRoot,
    selGroup,
    selLevel,
    selRulesAllowed,
    rpc,
  ]);
  const cardCopies = sel && selRoot ? projectCopies(sel.projectId) : [];
  const sectionPaths =
    sel && !selRoot && !selGroup
      ? sel.paths?.length
        ? sel.paths
        : [{ hostId: sel.hostId, path: sel.path }]
      : [];
  /** Every machine BB knows: the ones holding a copy first, then the free ones. */
  const cardMachines = sel
    ? selRoot
      ? [
          ...cardCopies.map((c) => c.hostId),
          ...data.machines
            .filter((m) => !cardCopies.some((c) => c.hostId === m.id))
            .map((m) => m.id),
        ]
      : !selGroup
        ? [
            ...sectionPaths.map((p) => p.hostId),
            ...projectCopies(sel.projectId)
              .filter((c) => !sectionPaths.some((p) => p.hostId === c.hostId))
              .map((c) => c.hostId),
            ...data.machines
              .filter(
                (m) =>
                  !sectionPaths.some((p) => p.hostId === m.id) &&
                  !projectCopies(sel.projectId).some((c) => c.hostId === m.id),
              )
              .map((m) => m.id),
          ]
        : []
    : [];
  const cardHost =
    (sel && cardMachines.find((id) => id === (cardHostState ?? sel.hostId))) ||
    sel?.hostId ||
    "";
  /** The copy on the open device tab, or null when that machine has none yet. */
  const cardCopy = selRoot
    ? (cardCopies.find((c) => c.hostId === cardHost) ?? null)
    : null;
  const cardSectionPath =
    !selRoot && !selGroup
      ? (sectionPaths.find((p) => p.hostId === cardHost)?.path ?? null)
      : null;
  const online = (id: string) =>
    data.machines.find((m) => m.id === id)?.connected ?? false;
  useEffect(() => {
    // Follow the clicked row: stale device tabs leaked content across projects.
    setCardHostState(null);
    setDetailsPane((pane) => (pane === "working-folders" ? "rules" : pane));
  }, [selectedKey]);
  useEffect(() => {
    setCardDraft(null);
    setCardClaude(null);
    setCardClaudeDraft(null);
    setCardRuleError("");
    // Every project and section with rules shows its own AGENTS.md.
    if (!sel || !selRulesAllowed) return;
    // A machine without a copy or section path has no file to read yet.
    if (selRoot && !cardCopy) return;
    if (!selRoot && !selGroup && !cardSectionPath) return;
    let live = true;
    rpc
      .call("rules_read", {
        projectId: sel.projectId,
        folderId: selRoot ? null : sel.id,
        hostId: cardHost,
      })
      .then(
        (r) => {
          if (live) {
            setCardDraft(r.content);
            setCardSaved(r.content);
            setCardClaude(r.claude);
            setCardClaudeDraft(r.claude);
          }
        },
        (e) => {
          if (live) {
            setCardDraft("");
            setCardRuleError(errorText(e));
          }
        },
      );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sel?.projectId,
    sel?.id,
    selRoot,
    selRulesAllowed,
    cardHost,
    cardCopy,
    rpc,
  ]);
  const saveCardRules = async (file: "AGENTS.md" | "CLAUDE.md") => {
    if (!sel) return;
    const draft = file === "AGENTS.md" ? cardDraft : cardClaudeDraft;
    if (draft === null) return;
    setCardSaving(true);
    setCardRuleError("");
    try {
      const at = {
        projectId: sel.projectId,
        folderId: selRoot ? null : sel.id,
        hostId: cardHost,
      };
      await rpc.call("rules_save", {
        ...at,
        content: draft,
        sha: null,
        ...(file === "CLAUDE.md" ? { file } : {}),
      });
      if (file === "AGENTS.md") {
        setCardSaved(draft);
        const r = await rpc.call("rules_read", at);
        setCardClaude(r.claude);
        setCardClaudeDraft(r.claude);
      } else {
        setCardClaude(draft);
      }
    } catch (e) {
      setCardRuleError(errorText(e));
    } finally {
      setCardSaving(false);
    }
  };
  const saveRules = async () => {
    if (!selectedNode || !ruleDraft) return;
    setRuleSaving(true);
    setRuleSaved(false);
    setRuleError("");
    try {
      await rpc.call("rules_settings_save", {
        projectId: selectedNode.projectId,
        folderId: selRoot ? null : selectedNode.id,
        mode: ruleDraft.mode,
        sectionTemplate: ruleDraft.sectionTemplate,
        projectTemplate: ruleDraft.projectTemplate,
        custom: ruleDraft.custom,
        customTarget: ruleDraft.customTarget,
        startup: ruleDraft.startup,
      });
      setRuleDraftSaved(ruleDraft);
      setRuleModeSaved(ruleDraft.mode);
      setRuleSaved(true);
    } catch (e) {
      setRuleError(errorText(e));
    } finally {
      setRuleSaving(false);
    }
  };
  // AGENTS.md and CLAUDE.md of the selected copy: the files the agents read.
  const [fileExpanded, setFileExpanded] = useState(false);
  const fileIsExpanded =
    fileExpanded ||
    (cardDraft !== null && cardDraft !== cardSaved) ||
    (cardClaudeDraft !== null && cardClaudeDraft !== cardClaude);
  const fileEditors = (
    <div
      className={
        "pf-file-editors" + (fileIsExpanded ? " pf-expanded" : "")
      }
      key={cardHost}
    >
      <div className="pf-file-head">
        <span>AGENTS.md · {machineName(cardHost)}</span>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={fileIsExpanded}
          onClick={() => setFileExpanded(!fileIsExpanded)}
        >
          <Icon name={fileIsExpanded ? "ChevronUp" : "ChevronDown"} />
          <span className="pf-btn-label">
            {fileIsExpanded ? t("Свернуть") : t("Развернуть")}
          </span>
        </Button>
      </div>
      {cardDraft === null ? (
        <p className="pf-agents-hint">{t("Загрузка…")}</p>
      ) : (
        <textarea
          className="pf-rules"
          rows={8}
          aria-label={`${t("Содержимое AGENTS.md")} — ${machineName(cardHost)}`}
          value={cardDraft}
          disabled={cardSaving}
          onChange={(e) => setCardDraft(e.target.value)}
        />
      )}
      {cardClaude !== null && cardClaudeDraft !== null && (
        <>
          <div className="pf-file-head">
            <span>CLAUDE.md · {machineName(cardHost)}</span>
          </div>
          <textarea
            className="pf-rules"
            rows={5}
            aria-label={`CLAUDE.md — ${machineName(cardHost)}`}
            value={cardClaudeDraft}
            disabled={cardSaving}
            onChange={(e) => setCardClaudeDraft(e.target.value)}
          />
          {cardClaudeDraft !== cardClaude && (
            <span className="pf-agents-actions">
              <Button
                size="sm"
                disabled={cardSaving || !cardClaudeDraft.trim()}
                onClick={() => void saveCardRules("CLAUDE.md")}
              >
                {cardSaving ? t("Сохраняю…") : t("Сохранить")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={cardSaving}
                onClick={() => setCardClaudeDraft(cardClaude)}
              >
                {t("Отмена")}
              </Button>
            </span>
          )}
        </>
      )}
      {cardDraft !== null && cardDraft !== cardSaved && (
        <div className="pf-agents-actions">
          <Button
            size="sm"
            disabled={cardSaving || !cardDraft.trim()}
            onClick={() => void saveCardRules("AGENTS.md")}
          >
            <Icon name={cardSaving ? "Settings" : "CircleCheck"} />
            {cardSaving ? t("Сохраняю…") : t("Сохранить")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={cardSaving}
            onClick={() => setCardDraft(cardSaved)}
          >
            {t("Отмена")}
          </Button>
        </div>
      )}
      {cardRuleError && (
        <p role="alert" className="text-destructive text-sm">
          {cardRuleError}
        </p>
      )}
    </div>
  );
  const groupAnchor = selGroup ? anchorOf(data.folders, sel) : null;
  const groupDetails = sel && selGroup && (
    <section className="pf-card pf-details">
      <div className="pf-details-head">
        <h2>{sel.name}</h2>
        <div className="pf-details-primary">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setModal({
                action: "create",
                target: { projectId: sel.projectId, folderId: sel.id },
                folder: sel,
                level: selLevel,
              })
            }
          >
            <Icon name="SectionAdd" />
            {t("Новый раздел")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setModal({
                action: "group",
                target: { projectId: sel.projectId, folderId: sel.id },
                folder: sel,
                level: selLevel,
              })
            }
          >
            <Icon name="Layers" />
            {t("Новая группа")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="w-8 px-0"
                aria-label={t("Другие действия")}
              >
                <Icon name="MoreHorizontal" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() =>
                  setStyling({
                    projectId: sel.projectId,
                    folder: sel,
                    name: sel.name,
                  })
                }
              >
                <Icon name="Palette" />
                {t("Оформление")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  setModal({
                    action: "rename",
                    target: { projectId: sel.projectId, folderId: sel.id },
                    folder: sel,
                    level: selLevel,
                  })
                }
              >
                <Icon name="Edit" />
                {t("Переименовать")}
              </DropdownMenuItem>
              {reparentTargets(data.folders, sel, data.roots).length > 0 && (
                <DropdownMenuItem onSelect={() => setRegrouping(sel)}>
                  <Icon name="MoveTo" />
                  {t("Переместить в группу…")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => void deleteGroup(sel)}
              >
                <Icon name="Trash2" />
                {t("Удалить группу")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <p className="pf-agents-hint">
        {t(
          "Группа объединяет разделы в дереве и не создаёт папку. Разделы внутри неё создаются в ближайшей папке выше.",
        )}{" "}
        {groupAnchor ? (
          <code>{groupAnchor.path}</code>
        ) : (
          t("Корень проекта на выбранном устройстве.")
        )}
      </p>
    </section>
  );
  const details = selGroup
    ? groupDetails
    : sel && (
        <section className="pf-card pf-details">
          <div className="pf-details-head">
            <h2>{sel.name}</h2>
            <div className="pf-details-primary">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  prefs.view.composePopup
                    ? setPopup({
                        projectId: sel.projectId,
                        folder: selRoot ? cardCopy ?? sel : sel,
                        root: selRoot,
                      })
                    : nav.toPluginPanel("folders", {
                    // Follow the open device tab: the copy you are looking at.
                    subPath: `chat/${sel.projectId}/${
                      selRoot ? `root:${cardCopy?.hostId ?? sel.hostId}` : sel.id
                    }`,
                  })
                }
              >
                <Icon name="MessageCirclePlus" />
                {t("Новый чат")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setModal({
                    action: "create",
                    target: {
                      projectId: sel.projectId,
                      folderId: selRoot ? null : sel.id,
                    },
                    folder: selRoot ? (cardCopy ?? sel) : sel,
                    level: selLevel,
                  })
                }
              >
                <Icon name="SectionAdd" />
                {t("Новый раздел")}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-8 px-0"
                    aria-label={t("Другие действия")}
                  >
                    <Icon name="MoreHorizontal" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() =>
                      setModal({
                        action: "group",
                        target: {
                          projectId: sel.projectId,
                          folderId: selRoot ? null : sel.id,
                        },
                        folder: selRoot ? (cardCopy ?? sel) : sel,
                        level: selLevel,
                      })
                    }
                  >
                    <Icon name="Layers" />
                    {t("Новая группа")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      setStyling({
                        projectId: sel.projectId,
                        folder: selRoot ? null : sel,
                        name: sel.name,
                      })
                    }
                  >
                    <Icon name="Palette" />
                    {t("Оформление")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    data-testid="pf-toggle-hidden"
                    onSelect={() => togglePanelHidden(sel, selRoot)}
                  >
                    <Icon name={panelHidden(sel, selRoot) ? "Eye" : "EyeOff"} />
                    {panelHidden(sel, selRoot)
                      ? t("Показать в дереве")
                      : t("Скрыть из дерева")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      setModal({
                        action: "rename",
                        target: {
                          projectId: sel.projectId,
                          folderId: selRoot ? null : sel.id,
                        },
                        folder: sel,
                        level: selLevel,
                      })
                    }
                  >
                    <Icon name="Edit" />
                    {t("Переименовать")}
                  </DropdownMenuItem>
                  {!selRoot &&
                    reparentTargets(data.folders, sel, data.roots).length > 0 && (
                      <DropdownMenuItem onSelect={() => setRegrouping(sel)}>
                        <Icon name="MoveTo" />
                        {t("Переместить в группу…")}
                      </DropdownMenuItem>
                    )}
                  {!selRoot && (
                    <DropdownMenuItem
                      onSelect={() => {
                        setMovingSectionHost(cardHost);
                        setMovingSection(sel);
                      }}
                    >
                      <Icon name="FolderExport" />
                      {t("Изменить путь")}
                    </DropdownMenuItem>
                  )}
                  {selRoot && (
                    <DropdownMenuItem onSelect={() => setCopyRoot(sel)}>
                      <Icon name="Copy" />
                      {t("Рабочие копии")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  {!selRoot && (
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() =>
                        setModal({
                          action: "forget",
                          target: { projectId: sel.projectId, folderId: sel.id },
                          folder: sel,
                          level: selLevel,
                        })
                      }
                    >
                      <Icon name="Trash2" />
                      {t("Удалить")}
                    </DropdownMenuItem>
                  )}
                  {selRoot && (
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() =>
                        setModal({
                          action: "remove",
                          target: { projectId: sel.projectId, folderId: null },
                          folder: sel,
                          level: selLevel,
                        })
                      }
                    >
                      <Icon name="Trash2" />
                      {t("Удалить")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          {selRoot ? (
            <div className="pf-root-copies">
              {cardMachines.length > 1 && (
                <div
                  className="pf-tabs"
                  role="tablist"
                  aria-label={t("Устройство")}
                >
                  {cardMachines.map((id) => {
                    const copy =
                      cardCopies.find((c) => c.hostId === id) ?? null;
                    // A solid bolt means the machine is connected right now.
                    return (
                      <button
                        key={`${sel.projectId}:${id}`}
                        type="button"
                        role="tab"
                        aria-selected={cardHost === id}
                        className={
                          "pf-tab" +
                          (cardHost === id ? " pf-selected" : "") +
                          (online(id) ? " pf-tab-live" : "") +
                          (copy ? "" : " pf-tab-free")
                        }
                        title={
                          copy?.path ??
                          (online(id)
                            ? t("Копии проекта на этой машине нет")
                            : t("Машина не подключена"))
                        }
                        onClick={() => setCardHostState(id)}
                      >
                        <Icon name="Zap" />
                        {machineName(id)}
                      </button>
                    );
                  })}
                </div>
              )}
              {cardCopy ? (
                <div className="pf-path-control">
                  <Input
                    readOnly
                    aria-label={t("Папка проекта")}
                    value={cardCopy.path}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t("Выбрать папку")}
                    onClick={() => setMovingProject(cardCopy)}
                  >
                    <Icon name="Folder" />
                  </Button>
                </div>
              ) : (
                <div className="pf-path-control">
                  <Input
                    readOnly
                    disabled
                    value=""
                    aria-label={t("Папка проекта")}
                    placeholder={t("Копии проекта на этой машине нет")}
                  />
                  <Button
                    variant="outline"
                    disabled={!online(cardHost)}
                    onClick={() => {
                      setCopyHost(cardHost);
                      setCopyRoot(sel);
                    }}
                  >
                    <Icon name="Plus" />
                    {online(cardHost)
                      ? t("Добавить копию")
                      : t("Машина не подключена")}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="pf-root-copies">
              {cardMachines.length > 1 && (
                <div
                  className="pf-tabs"
                  role="tablist"
                  aria-label={t("Устройство")}
                >
                  {cardMachines.map((id) => {
                    const sectionPath =
                      sectionPaths.find((p) => p.hostId === id)?.path ?? null;
                    return (
                      <button
                        key={`${sel.id}:${id}`}
                        type="button"
                        role="tab"
                        aria-selected={cardHost === id}
                        className={
                          "pf-tab" +
                          (cardHost === id ? " pf-selected" : "") +
                          (online(id) ? " pf-tab-live" : "") +
                          (sectionPath ? "" : " pf-tab-free")
                        }
                        title={
                          sectionPath ??
                          (online(id)
                            ? t("Пути раздела на этой машине нет")
                            : t("Машина не подключена"))
                        }
                        onClick={() => setCardHostState(id)}
                      >
                        <Icon name="Zap" />
                        {machineName(id)}
                      </button>
                    );
                  })}
                </div>
              )}
              {cardSectionPath ? (
                <div className="pf-path-control">
                  <Input
                    readOnly
                    aria-label={t("Папка раздела")}
                    value={cardSectionPath}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t("Выбрать папку")}
                    onClick={() => {
                      setMovingSectionHost(cardHost);
                      setMovingSection(sel);
                    }}
                  >
                    <Icon name="Folder" />
                  </Button>
                  {cardHost !== sel.hostId && sectionPaths.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        void rpc
                          .call("section_path_remove", {
                            folderId: sel.id,
                            hostId: cardHost,
                          })
                          .then(refresh, (e) => setCardRuleError(errorText(e)))
                      }
                    >
                      {t("Убрать путь")}
                    </Button>
                  )}
                  {cardHost !== sel.hostId && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        void rpc
                          .call("section_home_set", {
                            folderId: sel.id,
                            hostId: cardHost,
                          })
                          .then(refresh, (e) => setCardRuleError(errorText(e)))
                      }
                    >
                      {t("Сделать основной")}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="pf-path-control">
                  <Input
                    readOnly
                    disabled
                    value=""
                    aria-label={t("Папка раздела")}
                    placeholder={t("Пути раздела на этой машине нет")}
                  />
                  <Button
                    variant="outline"
                    disabled={!online(cardHost)}
                    onClick={() => {
                      setMovingSectionHost(cardHost);
                      setMovingSection(sel);
                    }}
                  >
                    <Icon name="Plus" />
                    {online(cardHost)
                      ? t("Добавить путь")
                      : t("Машина не подключена")}
                  </Button>
                </div>
              )}
            </div>
          )}
          {sel && (
            <div
              className="pf-tabs pf-details-nav pf-tabs-underline"
              role="tablist"
              aria-label={t("Настройки места")}
            >
              {selRulesAllowed && (
                <>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailsPane === "rules"}
                    className={
                      "pf-tab" + (detailsPane === "rules" ? " pf-selected" : "")
                    }
                    onClick={() => setDetailsPane("rules")}
                  >
                    {t("Правила")}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailsPane === "execution"}
                    className={
                      "pf-tab" +
                      (detailsPane === "execution" ? " pf-selected" : "")
                    }
                    onClick={() => setDetailsPane("execution")}
                  >
                    {t("Провайдер")}
                  </button>
                  {selRoot && workingFoldersAvailable && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailsPane === "working-folders"}
                      className={
                        "pf-tab" +
                        (detailsPane === "working-folders"
                          ? " pf-selected"
                          : "")
                      }
                      onClick={() => setDetailsPane("working-folders")}
                    >
                      {t("Рабочие папки")}
                    </button>
                  )}
                  {sessionPolicyAvailable && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailsPane === "session"}
                      className={
                        "pf-tab" +
                        (detailsPane === "session" ? " pf-selected" : "")
                      }
                      onClick={() => setDetailsPane("session")}
                    >
                      {t("Контекст сессии")}
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={detailsPane === "style" || !selRulesAllowed}
                className={
                  "pf-tab" +
                  (detailsPane === "style" || !selRulesAllowed
                    ? " pf-selected"
                    : "")
                }
                onClick={() => setDetailsPane("style")}
              >
                {t("Стиль")}
              </button>
            </div>
          )}
          {selRulesAllowed && detailsPane === "rules" && (
            <div className="pf-agents-rule">
              <h3>
                {t("Правила AGENTS.md")}
                <Help
                  text={t(
                    "Вкладка решает, кто ведёт AGENTS.md этой папки: шаблон из настроек плагина, свой шаблон для этого места или ваш файл, в который плагин не пишет ничего.",
                  )}
                />
              </h3>
              {ruleDraft ? (
                <>
                  <RuleFields
                    draft={ruleDraft}
                    onChange={(patch) => {
                      setRuleDraft({ ...ruleDraft, ...patch });
                      setRuleSaved(false);
                    }}
                    showProject={selRoot}
                    namePrefix="pf-details"
                    fileSlot={
                      selRoot && !cardCopy ? (
                        <p className="pf-agents-empty">
                          {t("Копии проекта на этой машине нет")}
                        </p>
                      ) : (
                        fileEditors
                      )
                    }
                    customNote={
                      <p className="pf-agents-hint">
                        {selRoot
                          ? t(
                              "Общие для всех машин проекта: применяются к новым разделам и по кнопке «Применить к существующим разделам» в настройках плагина.",
                            )
                          : t(
                              "Этот шаблон получают новые подразделы и команда «Применить к существующим разделам» в настройках плагина.",
                            )}
                      </p>
                    }
                  />
                  {/* The file tab saves through its own buttons; the mode itself
                  is only saved when it differs from the stored one. */}
                  {JSON.stringify(ruleDraft) !==
                    JSON.stringify(ruleDraftSaved) && (
                    <div className="pf-agents-actions pf-save-bar">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={ruleSaving}
                        onClick={() => {
                          if (ruleDraftSaved) setRuleDraft({ ...ruleDraftSaved });
                          setRuleSaved(false);
                        }}
                      >
                        {t("Отмена")}
                      </Button>
                      <Button
                        size="sm"
                        disabled={ruleSaving}
                        onClick={() => void saveRules()}
                      >
                        <Icon name={ruleSaved ? "CircleCheck" : "Settings"} />
                        {ruleSaved ? t("Сохранено") : t("Сохранить")}
                      </Button>
                    </div>
                  )}
                  {ruleError && (
                    <p role="alert" className="text-destructive text-sm">
                      {ruleError}
                    </p>
                  )}
                </>
              ) : (
                <p className="pf-agents-hint">{t("Загрузка…")}</p>
              )}
            </div>
          )}
          {sel && !selGroup && detailsPane === "execution" && (
            <div className="pf-agents-rule">
              <h3>
                {t("Провайдер, модель и агент")}
                <Help
                  text={t(
                    "Новый чат использует настройки ближайшего раздела, затем проекта, устройства запуска и плагина. Если ни один уровень не задаёт значение, действует обычный выбор BB.",
                  )}
                />
              </h3>
              <ExecutionEditor
                scope={
                  selRoot
                    ? {
                        kind: "project",
                        projectId: sel.projectId,
                        ...(prefs.view.groupByMachine && cardCopy ? { hostId: cardCopy.hostId } : {}),
                      }
                    : {
                        kind: "folder",
                        projectId: sel.projectId,
                        folderId: sel.id,
                      }
                }
              />
            </div>
          )}
          {sel && selRoot && workingFoldersAvailable &&
            detailsPane === "working-folders" && (
              <ProjectWorkingFoldersPane
                projectId={sel.projectId}
                hostId={cardHost}
                projectPath={cardCopy?.path ?? ""}
                hasCopy={Boolean(cardCopy)}
                connected={online(cardHost)}
                browseOnHost={(hostId, path) =>
                  rpc.call("project_browse", { hostId, path })
                }
              />
            )}
          {sel &&
            !selGroup &&
            sessionPolicyAvailable &&
            detailsPane === "session" && (
              <div className="pf-agents-rule">
                <h3>
                  {t("Контекст сессии")}
                  <Help
                    text={t(
                      "Что загружается в сессию агента, начатую здесь: плагины BB, навыки, MCP-серверы и плагины CLI. Группа без своего значения наследуется: ближайший раздел выше, затем проект, затем настройки плагина.",
                    )}
                  />
                </h3>
                <SessionPolicyEditor
                  scope={
                    selRoot
                      ? { kind: "project", projectId: sel.projectId }
                      : {
                          kind: "folder",
                          projectId: sel.projectId,
                          folderId: sel.id,
                        }
                  }
                />
              </div>
            )}
          {sel && (detailsPane === "style" || !selRulesAllowed) && (
            <div className="pf-agents-rule">
              <h3>
                {t("Оформление")}
                <Help
                  text={t(
                    "Индивидуальная иконка, цвет и заливка этого проекта или раздела. Включите каскад, чтобы все вложенные разделы унаследовали цвет.",
                  )}
                />
              </h3>
              <ItemStyleEditor
                target={{
                  projectId: sel.projectId,
                  folder: selRoot ? null : sel,
                  name: sel.name,
                }}
                folders={data.folders}
              />
            </div>
          )}
        </section>
      );
  if (action === "project-settings" && projectId)
    return <ProjectSettingsPage key={projectId} projectId={projectId} />;
  if (action === "chat")
    return f ? (
      <div className="pf-native-compose" ref={composeRef}>
        {projectSlot &&
          createPortal(
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={projectSlot.className}
                  data-promptbox-project-control=""
                  data-bb-russian-skip=""
                  aria-label={t("Проекты и разделы")}
                  title={selectedNames.join(" / ")}
                >
                  <Icon name={isGroupFolder(f) ? "Layers" : "Folder"} />
                  <span className="min-w-0 truncate">{f.name}</span>
                  <Icon name="ChevronDown" />
                </button>
              </DropdownMenuTrigger>
              {/* Anchored to the chip's left edge: centred on a chip that sits
                  at the composer's left edge, a wide tree hangs off-screen. */}
              <DropdownMenuContent
                align="start"
                collisionPadding={8}
                mobileTitle={selectedNames.join(" / ")}
                className="max-h-80 overflow-auto min-w-64 max-w-[min(90vw,26rem)]"
              >
                {visibleRoots.map((r) => sectionMenu(r))}
              </DropdownMenuContent>
            </DropdownMenu>,
            projectSlot.node,
          )}
        {submitError && (
          <p role="alert" className="text-destructive p-4">
            {submitError}
          </p>
        )}
        {chatSeeds?.key !== seedKey ? (
          <p className="p-4">{t("Загрузка…")}</p>
        ) : (
          <NewThreadComposer
            key={seedKey}
            {...chatSeeds.seeds}
            defaultProjectId={projectId}
            defaultEnvironment={
              chatSeeds.seeds.defaultEnvironment ??
              (envSection
                ? {
                    type: "provider",
                    environmentProviderId: SECTION_ENVIRONMENT_ID,
                    machine: { type: "existing", hostId: (runIn ?? f).hostId },
                    inputs: { folderId: envSection.id },
                  }
                : {
                    type: "provider",
                    environmentProviderId: "project-checkout",
                    machine: { type: "existing", hostId: (runIn ?? f).hostId },
                    inputs: { path: (runIn ?? f).path },
                  })
            }
            draftKey={`project-folders:${f.id}`}
            layout={containedCompose ? "contained" : "document"}
            className={
              containedCompose
                ? "w-full flex-1 min-h-0 pf-native-compose-contained"
                : "w-full"
            }
            onSubmit={async (request) => {
              setSubmitError("");
              try {
                const t = await rpc.call("spawn", {
                  projectId,
                  folderId: rootSelected ? null : folderId,
                  hostId: launchHost ?? f.hostId,
                  request: request as unknown as ComposerRequest,
                });
                nav.toThread(t.id);
              } catch (e) {
                setSubmitError(errorText(e));
                throw e;
              }
            }}
          />
        )}
      </div>
    ) : (
      <p className="p-4">{error || t("Загрузка…")}</p>
    );
  const selectedMachine = prefs.view.groupByMachine
    ? data.machines.find((machine) => machine.id === selectedMachineId)
    : undefined;

  return (
    <div className="pf pf-panel" dir={direction()} data-bb-ru-skip="" data-bb-russian-skip="">
      <div className="pf-header">
        <h1>{t("Проекты и разделы")}</h1>
        <div className="pf-header-side">
          <LanguagePicker />
          <Button onClick={() => setNewProject(true)}>
            <Icon name="FolderPlus" />
            {t("Новый проект")}
          </Button>
        </div>
      </div>
      <p className="pf-intro">
        {t(
          "Разделы — папки проекта. Переписка и служебные материалы хранятся в скрытой папке",
        )}{" "}
        <code>.bb/chats/</code> {t("каждого раздела.")}
      </p>
      <div className="pf-layout">
        <aside className="pf-side" aria-label={t("Проекты и разделы")}>
          <nav aria-label={t("Настройки плагина")}>
            <div className="pf-side-heading">{t("Настройки")}</div>
            <SettingsNav
              variant="side"
              value={sel || selectedMachine ? null : settingsView}
              onChange={(section) => {
                setSelectedKey(null);
                setSelectedMachineId(null);
                setSettingsView(section);
              }}
            />
          </nav>
          {prefs.view.groupByMachine && (
            <MachinePanelList
              machines={data.machines}
              selectedId={selectedMachineId}
              onSelect={(hostId) => {
                setSelectedKey(null);
                setSelectedMachineId(hostId);
              }}
              onError={setReorderError}
            />
          )}
          <div
            className={
              "pf-side-heading-row" +
              (projectGroupDropId === "__root__" ? " pf-drop-target" : "")
            }
            onDragOver={(event) => {
              if (!dragInfo || dragInfo.scope !== "projects") return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setProjectGroupDropId("__root__");
            }}
            onDragLeave={() => {
              setProjectGroupDropId((cur) => (cur === "__root__" ? null : cur));
            }}
            onDrop={(event) => {
              if (!dragInfo || dragInfo.scope !== "projects") return;
              event.preventDefault();
              const projectId = dragInfo.key.split("|")[0];
              setDragInfo(null);
              setDropKey(null);
              setProjectGroupDropId(null);
              if (projectId) void assignProjectToGroup(projectId, null);
            }}
          >
            <div className="pf-side-heading">{t("Проекты")}</div>
            <button
              type="button"
              className="pf-icon"
              title={t("Новая группа проектов")}
              aria-label={t("Новая группа проектов")}
              onClick={() => setProjectGroupForm({ mode: "create" })}
            >
              <Icon name="Layers" aria-hidden="true" />
            </button>
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {(() => {
            const { grouped, ungrouped } = partitionProjectsByGroup(
              visibleRoots,
              data.projectGroups,
              data.projectGroupMembers,
            );
            return (
              <>
                <ProjectGroupTree
                  entries={grouped}
                  items={effectiveStyles}
                  showHidden
                  isClosed={(group) => !!sideClosed[`pg:${group.id}`]}
                  childrenClassName="pf-side-children"
                  renderProject={(root) => sideNode(root, true)}
                  renderHeading={({
                    group,
                    roots,
                    index,
                    siblings,
                    hidden,
                    closed,
                  }) => {
                    const groupKey = `pg:${group.id}`;
                    const groupNotifications = pushNotificationsAvailable
                      ? {
                          resolved: resolveProjectGroupNotification(
                            group.id,
                            itemStyles,
                            data.projectGroups,
                          ),
                          busy: busyNotificationKey === projectGroupKey(group.id),
                          onSelect: (level: FolderNotificationChoice) =>
                            updatePanelProjectGroupNotifications(group.id, level),
                        }
                      : undefined;
                    return (
                      <ProjectGroupHeading
                        name={group.name}
                        closed={closed}
                        hidden={hidden}
                        count={roots.length}
                        look={resolveProjectGroupStyle(group.id, effectiveStyles)}
                        highlighted={projectGroupDropId === group.id}
                        notifications={groupNotifications}
                        onToggle={() =>
                          setSideClosed((old) => ({
                            ...old,
                            [groupKey]: !closed,
                          }))
                        }
                        onCreateGroup={() =>
                          setProjectGroupForm({
                            mode: "create",
                            parentId: group.id,
                          })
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
                        onToggleHidden={() =>
                          togglePanelProjectGroupHidden(group.id)
                        }
                        onMoveUp={() => void moveProjectGroup(group.id, -1)}
                        onMoveDown={() => void moveProjectGroup(group.id, 1)}
                        canMoveUp={index > 0}
                        canMoveDown={index < siblings.length - 1}
                        onDelete={() => void deletePanelProjectGroup(group)}
                        onDragOver={(event) => {
                          if (!dragInfo || dragInfo.scope !== "projects") return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          setProjectGroupDropId(group.id);
                        }}
                        onDragLeave={() => {
                          setProjectGroupDropId((cur) =>
                            cur === group.id ? null : cur,
                          );
                        }}
                        onDrop={(event) => {
                          if (!dragInfo || dragInfo.scope !== "projects") return;
                          event.preventDefault();
                          const projectId = dragInfo.key.split("|")[0];
                          setDragInfo(null);
                          setDropKey(null);
                          setProjectGroupDropId(null);
                          if (projectId)
                            void assignProjectToGroup(projectId, group.id);
                        }}
                      />
                    );
                  }}
                />
                {ungrouped.map((root) => sideNode(root, true))}
              </>
            );
          })()}
          {reorderError && (
            <p role="alert" className="text-destructive pf-side-error">
              {reorderError}
            </p>
          )}
        </aside>
        <main className="pf-main">
          <PendingMoves />
          <PendingSectionMoves />
          <CompatibilityLinksCard />
          {selectedMachine ? (
            <MachinePanelCard
              machine={selectedMachine}
              machines={data.machines}
              roots={data.roots}
              tab={machineTab}
              onTabChange={setMachineTab}
              projectLook={(id) => look(id, null, selectedMachine.id)}
              onNewProject={() => {
                setNewProjectHost(selectedMachine.id);
                setNewProject(true);
              }}
              onSelectProject={(root) => selectNode(root.projectId + "|" + root.hostId)}
              onOpenCopies={(root) => {
                setCopyHost(selectedMachine.id);
                setCopyRoot(root);
              }}
              onChanged={refresh}
            />
          ) : details}
          {!sel && !selectedMachine && (
            <SettingsPane
              section={settingsView}
              archive={<ArchiveList bare />}
            />
          )}
          {[error, ...data.errors].filter(Boolean).map((e, i) => {
            const sep = e.indexOf(": ");
            const text =
              sep > 0 && /^thr_[\w-]+$/.test(e.slice(0, sep))
                ? `${e.slice(0, sep)}: ${errorText(e.slice(sep + 2))}`
                : errorText(e);
            return (
              <p className="text-destructive" role="alert" key={i}>
                {text}
              </p>
            );
          })}
        </main>
      </div>
      {popup && (
        <ComposePopup target={popup} folders={data.folders} close={() => setPopup(null)} />
      )}
      <MoveDialog
        folder={movingProject}
        onClose={() => setMovingProject(null)}
        onMoved={refresh}
      />
      <SectionMoveDialog
        folder={movingSection}
        presetHost={movingSectionHost}
        onClose={() => {
          setMovingSection(null);
          setMovingSectionHost(null);
        }}
        onMoved={refresh}
      />
      <ProjectDialog
        defaultHostId={newProjectHost ?? data.roots[0]?.hostId}
        open={newProject}
        onClose={() => {
          setNewProject(false);
          setNewProjectHost(undefined);
        }}
        onCreated={refresh}
      />
      <FolderDialog
        modal={modal}
        onClose={() => setModal(null)}
        onCreated={refresh}
      />
      <AppearanceDialog
        target={styling}
        folders={data.folders}
        onClose={() => setStyling(null)}
      />
      <MoveToGroupDialog
        folder={regrouping}
        folders={data.folders}
        roots={data.roots}
        onClose={() => setRegrouping(null)}
        onMoved={refresh}
      />
      <CopiesDialog
        root={copyRoot}
        presetHost={copyHost}
        onRelocate={(copy) => {
          setCopyRoot(null);
          setMovingProject(copy);
        }}
        onClose={() => setCopyRoot(null)}
        onChanged={refresh}
      />
      <ProjectGroupFormDialog
        target={projectGroupForm} groups={data.projectGroups}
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

export default Panel;
