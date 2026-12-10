import { FolderBrowser } from "./folder-browser";
import { ThreadSectionLabel } from "./thread-section-label";
import {
  MoveDialog,
  PendingMoves,
  PendingSectionMoves,
  SectionMoveDialog,
} from "./move-dialog";
import { useChatSettings } from "./chat-settings";
import {
  PluginSettings,
  SettingsNav,
  SettingsPane,
  isSettingsSection,
  type SettingsSection,
} from "./plugin-settings";
import {
  AppearanceDialog,
  Glyph,
  ItemStyleEditor,
  MachineAppearanceDialog,
  MachineStyleEditor,
  rowDecoration,
  useFolderLook,
} from "./appearance";
import { Help, RuleFields, type RuleDraft } from "./agents-apply";
import { usePrefs } from "./prefs-store";
import { folderKey, machineKey, projectKey, startingFolderSchema } from "./preferences";
import {
  foldersForProjectHost,
  groupRootsByMachine,
  orderMachines,
  threadsForProjectHost,
} from "./machine-groups";
import {
  SessionPolicyEditor,
  useSessionPolicyAvailable,
} from "./session-policy-ui";
import { ExecutionEditor } from "./execution-ui";
import {
  ComposerProjectChip,
  chipTakeover,
  takeableProjectControl,
} from "./composer-chip";
import {
  ComposerSectionBanner,
  SECTION_ENVIRONMENT_ID,
  SectionComposerAction,
  SectionEnvironmentInputs,
} from "./section-environment";
import {
  managedWorktreeEnvironment,
  placeOnHost,
  type PermissionMode,
  type ReasoningLevel,
  type ServiceTier,
} from "./execution";
import {
  sortChats,
  isSectionCollapsed,
  parseCollapseState,
  placeOf,
  followParentPlaces,
  type ChatSort,
  type CollapseRecord,
  hasFolderUnread,
  sortFoldersByActivity,
  threadsToMarkRead,
} from "./chat-list";
import {
  ancestorsInTree,
  branchSummary,
  buildChatTree,
  parseCollapsedChats,
  visibleChatRows,
  type ChatRow,
} from "./chat-tree";
import { t, useLanguage, LanguagePicker, direction } from "./i18n";
import {
  Fragment,
  useCallback,
  useEffect,
  useState,
  useRef,
  type DragEventHandler,
} from "react";
import {
  definePluginApp,
  useRpc,
  useRealtime,
  useBbNavigate,
  experimental_useSidebarThreads,
  experimental_useSidebarThreadActions,
  experimental_useProviders,
  experimental_ProviderIcon as ProviderIcon,
  type ExperimentalProviderIconProps,
  experimental_NewThreadComposer as NewThreadComposer,
  type PluginThreadListProps,
  type PluginNavPanelProps,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { createPortal } from "react-dom";
import type { Folder, ComposerRequest, rpcContract } from "./server";
import type { Archive } from "./archive";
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
import { ThreadStatusIcon } from "./src/modules/chat-list";
import {
  ProjectWorkingFoldersPane,
  useWorkingFoldersAvailable,
} from "./src/modules/working-folders";
import {
  sidebarTreeLayout, TREE_ROW_PADDING, TREE_CONTENT_PADDING,
  TREE_CHEVRON_WIDTH, TREE_LABEL_GAP, TREE_MARKER_WIDTH,
  TREE_BRANCH_TOGGLE_WIDTH, TREE_THREAD_GAP,
} from "./tree-layout";
import "./style.css";
import { errorText } from "./error-text";
import { userError } from "./user-error";
const COLLAPSED_CHATS_KEY = "project-folders:collapsed-chats";
type Target = { projectId: string; folderId: string | null };
type Modal = {
  action: "create" | "group" | "rules" | "rename" | "forget" | "remove";
  target: Target;
  folder: Folder;
  /** 0 = project root, 1 = section, 2 = subsection; 3+ has no rules. */
  level: number;
  /** Per-device copies of the project root, for the rules tabs. */
  copies?: Folder[];
  /** Preset the rules dialog to this device's tab. */
  rulesHost?: string;
};
const isGroupFolder = (f: { kind?: string } | null | undefined) =>
  f?.kind === "group";
/** Section level for rules and looks: groups do not count, like on the server. */
function sectionLevel(folders: readonly Folder[], f: Folder): number {
  let level = isGroupFolder(f) ? 0 : 1;
  const visited = new Set<string>();
  let cur = f.parentId ? folders.find((x) => x.id === f.parentId) : undefined;
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    if (!isGroupFolder(cur)) level++;
    cur = cur.parentId
      ? folders.find((x) => x.id === cur!.parentId)
      : undefined;
  }
  return level;
}
/** The nearest real folder of a tree node (groups skipped); null is the project root. */
function anchorOf(folders: readonly Folder[], f: Folder | null | undefined) {
  const visited = new Set<string>();
  let cur = f ?? undefined;
  while (cur && isGroupFolder(cur) && !visited.has(cur.id)) {
    visited.add(cur.id);
    cur = cur.parentId
      ? folders.find((x) => x.id === cur!.parentId)
      : undefined;
  }
  return cur ?? null;
}
/**
 * A section whose folder is outside its tree parent: on another device or
 * elsewhere on the disk. It can sit anywhere in its project's tree.
 */
function isDetached(
  folders: readonly Folder[],
  roots: readonly Folder[],
  f: Folder,
) {
  if (isGroupFolder(f)) return false;
  const parent = f.parentId ? folders.find((x) => x.id === f.parentId) : null;
  const base =
    anchorOf(folders, parent) ??
    roots.find((r) => r.projectId === f.projectId && r.hostId === f.hostId);
  return (
    !base ||
    base.hostId !== f.hostId ||
    !(
      f.path === base.path ||
      f.path.startsWith(base.path.replace(/\/$/, "") + "/")
    )
  );
}
/** The device of a section when it differs from its place in the tree, else null. */
function foreignHost(
  folders: readonly Folder[],
  roots: readonly Folder[],
  f: Folder,
) {
  if (isGroupFolder(f)) return null;
  const parent = f.parentId ? folders.find((x) => x.id === f.parentId) : null;
  const host =
    anchorOf(folders, parent)?.hostId ??
    roots.find((r) => r.projectId === f.projectId)?.hostId;
  return host && host !== f.hostId ? f.hostId : null;
}
/** Where a section or group can go by changing only its place in the tree. */
function reparentTargets(
  folders: readonly Folder[],
  f: Folder,
  roots: readonly Folder[],
) {
  const parent = f.parentId ? folders.find((x) => x.id === f.parentId) : null;
  const anchor = anchorOf(folders, parent);
  const free = isDetached(folders, roots, f);
  const inside = (node: Folder) => {
    const visited = new Set<string>();
    for (
      let cur: Folder | undefined = node;
      cur && !visited.has(cur.id);
      cur = cur.parentId
        ? folders.find((x) => x.id === cur!.parentId)
        : undefined
    ) {
      visited.add(cur.id);
      if (cur.id === f.id) return true;
    }
    return false;
  };
  const label = (node: Folder) => {
    const names: string[] = [];
    const visited = new Set<string>();
    for (
      let cur: Folder | undefined = node;
      cur && !visited.has(cur.id);
      cur = cur.parentId
        ? folders.find((x) => x.id === cur!.parentId)
        : undefined
    ) {
      visited.add(cur.id);
      names.unshift(cur.name);
    }
    return names.join(" / ");
  };
  const groups = folders.filter(
    (g) =>
      g.projectId === f.projectId &&
      !inside(g) &&
      (free ||
        (isGroupFolder(g) &&
          (anchor ? g.hostId === f.hostId : true) &&
          anchorOf(folders, g)?.id === anchor?.id)),
  );
  return [
    free
      ? { id: null, label: null }
      : { id: anchor?.id ?? null, label: anchor ? label(anchor) : null },
    ...groups.map((g) => ({ id: g.id as string | null, label: label(g) })),
  ].filter((x) => x.id !== (f.parentId ?? null));
}
function MoveToGroupDialog({
  folder,
  folders,
  roots,
  onClose,
  onMoved,
}: {
  folder: Folder | null;
  folders: readonly Folder[];
  roots: readonly Folder[];
  onClose: () => void;
  onMoved: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setChoice(undefined);
    setError("");
  }, [folder?.id]);
  if (!folder) return null;
  const targets = reparentTargets(folders, folder, roots);
  const save = async () => {
    if (choice === undefined) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("section_reparent", {
        folderId: folder.id,
        parentId: choice,
      });
      onMoved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>{t("Переместить в группу")}</DialogTitle>
          <DialogDescription>{folder.name}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {t(
            "Меняется только место в дереве: папка, файлы и чаты остаются на месте.",
          )}
        </p>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {targets.length === 0 ? (
          <p className="text-sm">
            {t("Подходящих групп нет. Создайте группу рядом с этим разделом.")}
          </p>
        ) : (
          <div className="pf-reparent-list" role="radiogroup">
            {targets.map((target) => (
              <label key={target.id ?? "root"} className="pf-reparent-option">
                <input
                  type="radio"
                  name="pf-reparent"
                  checked={choice === target.id}
                  onChange={() => setChoice(target.id)}
                />
                <Icon
                  name={
                    target.id &&
                    isGroupFolder(folders.find((x) => x.id === target.id))
                      ? "Layers"
                      : "Folder"
                  }
                />
                <span>{target.label ?? t("Корень проекта")}</span>
              </label>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("Отмена")}
          </Button>
          <Button
            disabled={busy || choice === undefined}
            onClick={() => void save()}
          >
            {busy ? t("Сохраняю…") : t("Переместить")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function useTree() {
  const rpc = useRpc<typeof rpcContract>();
  const [data, setData] = useState<{
    folders: Folder[];
    roots: Folder[];
    bindings: Record<string, string>;
    /** Chats filed by hand: thread id to section id, empty for the project root. */
    places: Record<string, string>;
    errors: string[];
    machines: { id: string; name: string; connected: boolean }[];
  }>({
    folders: [],
    roots: [],
    bindings: {},
    places: {},
    errors: [],
    machines: [],
  });
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    rpc.call("list").then(
      (d) => {
        // A server that predates hand-filed places simply has none.
        setData({ ...d, places: d.places ?? {}, machines: d.machines ?? [] });
        setError("");
      },
      (e) => setError(errorText(e)),
    );
  }, [rpc]);
  useEffect(refresh, [refresh]);
  useRealtime("changed", refresh);
  // Children of a hand-filed chat sit with it; `filed` keeps the hand-filed ones.
  const { threads } = experimental_useSidebarThreads();
  const tree = {
    ...data,
    places: followParentPlaces(threads, data.places),
    filed: data.places,
  };
  return { rpc, data: tree, error, refresh };
}
function FolderDialog({
  modal,
  onClose,
  onCreated,
}: {
  modal: Modal | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [hostId, setHostId] = useState("");
  const [locations, setLocations] = useState<
    {
      hostId: string;
      name: string;
      path: string | null;
      available: boolean;
      reason: string | null;
    }[]
  >([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const selectedLocation = locations.find((l) => l.hostId === hostId);
  const folderPath =
    modal?.action === "create"
      ? (selectedLocation?.path ?? modal.folder.path)
      : modal?.folder.path;
  const [matches, setMatches] = useState<Archive[]>([]);
  const [name, setName] = useState("");
  const [relative, setRelative] = useState("");
  const [picked, setPicked] = useState(false);
  /** The absolute folder open in the picker; null while the form is shown. */
  const [browse, setBrowse] = useState<string | null>(null);
  const [listing, setListing] = useState<{
    path: string;
    parent: string | null;
    directories: { name: string; path: string }[];
  } | null>(null);
  const [content, setContent] = useState("");
  const [claude, setClaude] = useState<string | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [dialogRules, setDialogRules] = useState<RuleDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [projectFiles, setProjectFiles] = useState<"keep" | "archive">("keep");
  const [sectionMode, setSectionMode] = useState<
    "archive" | "unbind" | "purge"
  >("unbind");
  /** Rules tabs: which device's copy of the project root is being edited. */
  const [rulesHost, setRulesHost] = useState<string | null>(null);
  const [machines, setMachines] = useState<
    { id: string; name: string; connected: boolean }[]
  >([]);
  const ruleCopies =
    modal?.action === "rules" && !modal.target.folderId
      ? (modal.copies ?? [modal.folder])
      : null;
  const machineName = (id: string) =>
    machines.find((m) => m.id === id)?.name ?? id;
  useEffect(() => {
    setHostId(modal?.folder.hostId ?? "");
    setLocations([]);
    setLocationsLoading(modal?.action === "create");
    let live = true;
    if (modal?.action === "rules" && !modal.target.folderId)
      rpc.call("machines").then(
        (r) => live && setMachines(r.machines),
        () => {},
      );
    if (modal?.action === "create")
      rpc.call("locations", modal.target).then(
        (r) => {
          if (live) {
            setLocations(r.locations);
            setLocationsLoading(false);
          }
        },
        (e) => {
          if (live) {
            setError(errorText(e));
            setLocationsLoading(false);
          }
        },
      );
    setName(modal?.action === "rename" ? modal.folder.name : "");
    setRelative("");
    setPicked(false);
    setBrowse(null);
    setError("");
    setContent("");
    setClaude(null);
    setDialogRules(null);
    setProjectFiles("keep");
    setSectionMode("unbind");
    setLoading(false);
    // Root rules wait for the rules tab (rulesHost); sections load right away.
    if (
      modal?.action === "rules" &&
      (modal.target.folderId || rulesHost !== null)
    ) {
      setLoading(true);
      rpc
        .call("rules_read", {
          ...modal.target,
          ...(rulesHost ? { hostId: rulesHost } : {}),
        })
        .then(
          (r) => {
            setContent(r.content);
            setClaude(r.claude);
            setSha(r.sha);
            setDialogRules({
              mode: r.mode,
              sectionTemplate: r.template || r.suggestedSection,
              projectTemplate: r.projectTemplate || r.suggestedProject,
              custom: r.custom,
              customTarget: r.customTarget,
              startup: r.startup,
            });
            setLoading(false);
          },
          (e) => {
            setError(errorText(e));
            setLoading(false);
          },
        );
    }
    return () => {
      live = false;
    };
  }, [modal, rpc, rulesHost]);
  useEffect(() => {
    setRulesHost(
      modal?.action === "rules" && !modal.target.folderId
        ? (modal.rulesHost ?? modal.folder.hostId)
        : null,
    );
  }, [modal]);
  useEffect(() => {
    if (browse === null || !modal || !hostId) return;
    let live = true;
    setLoading(true);
    setListing(null);
    rpc.call("project_browse", { hostId, path: browse }).then(
      (r) => {
        if (live) {
          setListing(r);
          setError("");
          setLoading(false);
        }
      },
      (e) => {
        if (live) {
          setError(errorText(e));
          setLoading(false);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [browse, modal, rpc, hostId]);
  const base = (folderPath ?? "").replace(/\/$/, "");
  /** A picked folder inside the parent is kept relative; any other is absolute. */
  const pickedPath = (p: string) =>
    p.startsWith(base + "/") ? p.slice(base.length + 1) : p;
  const sectionPath =
    picked && relative.startsWith("/")
      ? relative
      : base + "/" + (picked ? relative : name);
  const save = async (allowFresh = false) => {
    if (!modal) return;
    setBusy(true);
    setError("");
    try {
      if (modal.action === "create") {
        if (!allowFresh) {
          const found = await rpc.call("archive_matches", {
            ...modal.target,
            hostId,
            name,
            relativePath: picked ? relative : name,
          });
          if (found.archives.length) {
            setMatches(found.archives);
            return;
          }
        }
        await rpc.call("create", {
          ...modal.target,
          hostId,
          name,
          relativePath: picked ? relative : name,
          allowFresh,
        });
      } else if (modal.action === "group")
        await rpc.call("group_create", { ...modal.target, name });
      else if (modal.action === "rename")
        await rpc.call("rename", { ...modal.target, name });
      else if (modal.action === "forget") {
        if (!modal.target.folderId) throw userError("file_section_not_found");
        await rpc.call("section_remove", {
          folderId: modal.target.folderId,
          mode: sectionMode,
        });
      } else if (modal.action === "remove")
        await rpc.call("project_delete", {
          projectId: modal.target.projectId,
          files: projectFiles,
        });
      else {
        const at = {
          ...modal.target,
          ...(rulesHost ? { hostId: rulesHost } : {}),
        };
        await rpc.call("rules_save", {
          ...at,
          content,
          sha,
        });
        if (claude !== null)
          await rpc.call("rules_save", {
            ...at,
            content: claude,
            sha: null,
            file: "CLAUDE.md",
          });
        if (dialogRules)
          await rpc.call("rules_settings_save", {
            projectId: modal.target.projectId,
            folderId: modal.target.folderId,
            mode: dialogRules.mode,
            sectionTemplate: dialogRules.sectionTemplate,
            projectTemplate: dialogRules.projectTemplate,
            custom: dialogRules.custom,
            customTarget: dialogRules.customTarget,
            startup: dialogRules.startup,
          });
      }
      onCreated();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => setMatches([]), [name, relative, hostId, picked, modal]);
  const restoreMatch = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      await rpc.call("restore", { id });
      onCreated();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const title =
    browse !== null
      ? t("Выбор папки")
      : modal?.action === "create"
        ? t("Новый раздел")
        : modal?.action === "group"
          ? t("Новая группа")
          : modal?.action === "rules"
            ? t("Правила работы")
            : modal?.action === "rename"
              ? t("Переименовать")
              : modal?.action === "remove"
                ? t("Удалить проект")
                : t("Удалить раздел");
  return (
    <Dialog
      open={!!modal}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{modal?.folder.name}</DialogDescription>
        </DialogHeader>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {modal?.action === "create" && (
          <label className="pf-field">
            {t("Устройство")}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2 w-full justify-between"
                  disabled={busy || locationsLoading}
                >
                  <span className="flex items-center gap-2">
                    <Icon name="Monitor" />
                    {locationsLoading
                      ? t("Загрузка устройств…")
                      : (selectedLocation?.name ?? t("Выберите устройство"))}
                  </span>
                  <Icon name="ChevronDown" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {locations.map((l) => (
                  <DropdownMenuItem
                    key={l.hostId}
                    disabled={!l.available}
                    onSelect={() => {
                      setHostId(l.hostId);
                      setBrowse(null);
                      setRelative("");
                      setPicked(false);
                      setError("");
                    }}
                  >
                    <Icon name="Monitor" />
                    <span>
                      {l.name}
                      {l.reason && (
                        <span className="block text-xs text-muted-foreground">
                          {l.reason}
                        </span>
                      )}
                    </span>
                    {hostId === l.hostId && <Icon name="Check" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </label>
        )}
        {browse !== null ? (
          <>
            <FolderBrowser
              key={hostId + browse}
              hostId={hostId}
              path={listing?.path ?? browse}
              parent={
                listing
                  ? listing.parent
                  : browse.replace(/\/[^/]*\/?$/, "") ||
                    (browse === "/" ? null : "/")
              }
              directories={listing?.directories ?? []}
              loading={loading || busy}
              navigate={setBrowse}
              refresh={() => {
                setLoading(true);
                void rpc
                  .call("project_browse", { hostId, path: browse })
                  .then(setListing, (e) => setError(errorText(e)))
                  .finally(() => setLoading(false));
              }}
              onBusyChange={setBusy}
              onBack={() => setBrowse(null)}
              chooseDisabled={!listing}
              onChoose={(picked) => {
                setRelative(pickedPath(picked));
                setPicked(true);
                if (!name) setName(picked.split("/").at(-1) || "");
                setBrowse(null);
              }}
            />
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(matches.length > 0);
            }}
          >
            {matches.length > 0 && (
              <div className="rounded-lg border p-3 mb-4">
                <p className="font-medium mb-2">
                  {t("В архиве найден раздел с таким названием")}
                </p>
                {matches.map((a) => (
                  <div key={a.id} className="mb-3">
                    <p>
                      {a.folder.name} ·{" "}
                      {new Date(a.createdAt).toLocaleDateString()}
                    </p>
                    <p className="pf-folder-path">{a.folder.path}</p>
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void restoreMatch(a.id)}
                    >
                      <Icon name="Archive" />
                      {t("Восстановить с историей")}
                    </Button>
                  </div>
                ))}
                <p className="text-sm text-muted-foreground">
                  {t(
                    "Восстановление вернёт прежнюю папку, правила, вложенные разделы и чаты на исходное место.",
                  )}
                </p>
              </div>
            )}
            {modal?.action === "group" && (
              <p className="text-sm text-muted-foreground mb-3">
                {t(
                  "Группа объединяет разделы в дереве и не создаёт папку. Разделы внутри неё создаются в ближайшей папке выше.",
                )}{" "}
                {t(
                  "Разделы внутри группы можно создавать на любом устройстве, где у проекта есть папка.",
                )}
              </p>
            )}
            {(modal?.action === "create" ||
              modal?.action === "rename" ||
              modal?.action === "group") && (
              <label className="pf-field">
                {t(
                  modal?.action === "rename" && !modal.target.folderId
                    ? "Название проекта"
                    : modal?.action === "group" ||
                        (modal?.action === "rename" &&
                          isGroupFolder(modal.folder))
                      ? "Название группы"
                      : "Название раздела",
                )}
                <Input
                  autoFocus
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            {modal?.action === "create" && (
              <>
                <label className="pf-field">
                  {t("Папка")}
                  <div className="pf-path-control">
                    <Input
                      readOnly
                      value={sectionPath}
                      aria-label={t("Папка раздела")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={t("Выбрать папку")}
                      disabled={!selectedLocation?.path}
                      onClick={() => {
                        setListing(null);
                        setBrowse(base);
                      }}
                    >
                      <Icon name="Folder" />
                    </Button>
                  </div>
                </label>
                <p className="text-sm text-muted-foreground mb-4">
                  {t(
                    "Новая папка создастся по названию раздела. Кнопка папки позволяет выбрать существующую.",
                  )}{" "}
                  {t("Разные разделы могут указывать на одну папку.")}{" "}
                  {t(
                    "Папку можно выбрать и вне проекта, например папку сайта на сервере.",
                  )}
                </p>
                {picked && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setPicked(false);
                      setRelative("");
                    }}
                  >
                    {t("Создать новую папку по названию")}
                  </Button>
                )}
              </>
            )}
            {modal?.action === "rules" && (
              <>
                {ruleCopies && ruleCopies.length > 1 && (
                  <div
                    className="pf-tabs"
                    role="tablist"
                    aria-label={t("Устройство")}
                  >
                    {ruleCopies.map((c) => (
                      <button
                        key={`${c.projectId}:${c.hostId}`}
                        type="button"
                        role="tab"
                        aria-selected={rulesHost === c.hostId}
                        className={
                          "pf-tab" +
                          (rulesHost === c.hostId ? " pf-selected" : "") +
                          (machines.find((m) => m.id === c.hostId)?.connected
                            ? " pf-tab-live"
                            : "")
                        }
                        title={c.path}
                        disabled={busy}
                        onClick={() => setRulesHost(c.hostId)}
                      >
                        <Icon name="Zap" />
                        {machineName(c.hostId)}
                      </button>
                    ))}
                  </div>
                )}
                {dialogRules && (
                  <div className="pf-agents-override">
                    <RuleFields
                      draft={dialogRules}
                      onChange={(patch) =>
                        setDialogRules({ ...dialogRules, ...patch })
                      }
                      showProject={!modal.target.folderId}
                      namePrefix="pf-dialog"
                      fileSlot={
                        loading ? (
                          <p className="pf-agents-hint">{t("Загрузка…")}</p>
                        ) : (
                          <div className="pf-file-editors">
                            <p className="pf-folder-path">
                              {ruleCopies?.find((c) => c.hostId === rulesHost)
                                ?.path ?? modal.folder.path}
                            </p>
                            <textarea
                              className="pf-rules"
                              aria-label={t("Содержимое AGENTS.md")}
                              rows={10}
                              value={content}
                              onChange={(e) => setContent(e.target.value)}
                            />
                            {claude !== null && (
                              <label className="pf-field">
                                CLAUDE.md
                                <textarea
                                  className="pf-rules"
                                  aria-label="CLAUDE.md"
                                  rows={8}
                                  value={claude}
                                  onChange={(e) => setClaude(e.target.value)}
                                />
                              </label>
                            )}
                          </div>
                        )
                      }
                    />
                    <p className="pf-agents-hint">
                      {t(
                        "Сохранение вписывает свои правила вниз AGENTS.md и CLAUDE.md, если он есть.",
                      )}
                    </p>
                  </div>
                )}
              </>
            )}
            {modal?.action === "forget" && (
              <fieldset className="pf-choices">
                {(
                  [
                    {
                      mode: "unbind" as const,
                      icon: "EyeOff" as const,
                      title: t("Убрать из дерева"),
                      hint: t(
                        "Папка на диске останется. Раздел пропадёт из дерева вместе с чатами, которые в нём открывались. Эти чаты уйдут в архив чатов BB.",
                      ),
                    },
                    {
                      mode: "archive" as const,
                      icon: "Archive" as const,
                      title: t("В архив проекта"),
                      hint: t(
                        "Папка, вложенные разделы и история переедут в скрытый архив. Чаты тоже архивируются. Потом можно восстановить.",
                      ),
                    },
                    {
                      mode: "purge" as const,
                      icon: "Trash2" as const,
                      title: t("Удалить полностью"),
                      hint: t(
                        "Раздел и его чаты исчезнут безвозвратно. Папка на диске удалится, если её не делит другой раздел и внутри нет другого проекта BB.",
                      ),
                      danger: true,
                    },
                  ] as const
                ).map((choice) => (
                  <label
                    key={choice.mode}
                    className={
                      "pf-choice" +
                      (sectionMode === choice.mode ? " pf-choice-on" : "") +
                      ("danger" in choice && choice.danger
                        ? " pf-choice-danger"
                        : "")
                    }
                  >
                    <span className="pf-choice-head">
                      <input
                        type="radio"
                        name="section-remove"
                        checked={sectionMode === choice.mode}
                        onChange={() => setSectionMode(choice.mode)}
                      />
                      <Icon name={choice.icon} />
                      <span className="pf-choice-title">{choice.title}</span>
                    </span>
                    <span className="pf-choice-hint">{choice.hint}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {modal?.action === "remove" && (
              <fieldset className="mb-4 space-y-3">
                <p className="text-sm">
                  {t(
                    "Проект пропадёт из дерева BB. Его чаты будут удалены из BB. Это нельзя отменить из плагина.",
                  )}
                </p>
                <label className="pf-field">
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="project-files"
                      checked={projectFiles === "keep"}
                      onChange={() => setProjectFiles("keep")}
                    />
                    {t("Не трогать файлы")}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t("Папки проекта на всех устройствах останутся на месте.")}
                  </span>
                </label>
                <label className="pf-field">
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="project-files"
                      checked={projectFiles === "archive"}
                      onChange={() => setProjectFiles("archive")}
                    />
                    {t("Перенести файлы в архив")}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t(
                      "Каждая копия папки переедет в скрытый архив рядом с ней, в .bb/archive/projects/.",
                    )}
                  </span>
                </label>
              </fieldset>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {t("Отмена")}
              </Button>
              <Button
                type="submit"
                variant={
                  modal?.action === "remove" ||
                  (modal?.action === "forget" && sectionMode === "purge")
                    ? "destructive"
                    : "default"
                }
                disabled={
                  busy ||
                  loading ||
                  (modal?.action === "create" &&
                    (locationsLoading || !selectedLocation?.available))
                }
              >
                {busy
                  ? t("Сохраняю…")
                  : modal?.action === "group"
                    ? t("Создать")
                    : modal?.action === "create"
                      ? matches.length
                        ? t("Создать новый, не восстанавливая")
                        : t("Создать")
                      : modal?.action === "forget"
                        ? sectionMode === "unbind"
                          ? t("Убрать из дерева")
                          : sectionMode === "purge"
                            ? t("Удалить полностью")
                            : t("Архивировать")
                        : modal?.action === "remove"
                          ? t("Удалить")
                          : t("Сохранить")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function ProjectDialog({
  open,
  onClose,
  onCreated,
  defaultHostId,
}: {
  open: boolean;
  defaultHostId?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const { prefs, loaded: prefsLoaded } = usePrefs();
  // Read defaults at open/device change, without replacing an in-progress choice.
  const startingFolder = useRef(prefs.projects.startingFolder);
  startingFolder.current = prefs.projects.startingFolder;
  const startingFolders = useRef(prefs.projects.startingFolders);
  startingFolders.current = prefs.projects.startingFolders;
  const browseRequest = useRef(0);
  const [warning, setWarning] = useState("");
  const [hosts, setHosts] = useState<
    { id: string; name: string; connected: boolean }[]
  >([]);
  const [hostId, setHostId] = useState("");
  const [name, setName] = useState("");
  const [base, setBase] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  /** Open folder browser: null = closed, copyHost = picking for that copy's row. */
  const [browse, setBrowse] = useState(false);
  const [listing, setListing] = useState<{
    path: string;
    parent: string | null;
    directories: { name: string; path: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let live = true;
    setError("");
    setName("");
    setChosen(null);
    setBrowse(false);
    setHostId("");
    setBase("");
    setListing(null);
    setLoading(true);
    setWarning("");
    rpc.call("machines").then(
      (r) => {
        if (live) {
          setHosts(r.machines);
          setHostId(
            r.machines.find((h) => h.connected && h.id === defaultHostId)?.id ??
              r.machines.find((h) => h.connected)?.id ??
              "",
          );
        }
      },
      (e) => {
        if (live) setError(errorText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [open, rpc, defaultHostId]);
  useEffect(() => {
    if (!open || !hostId || !prefsLoaded) return;
    const request = ++browseRequest.current;
    setChosen(null);
    setBase("");
    setListing(null);
    setBrowse(false);
    setError("");
    setWarning("");
    setLoading(true);
    const path = startingFolders.current[hostId] || startingFolder.current;
    const load = async () => {
      try {
        let r;
        try {
          r = await rpc.call(
            "project_browse",
            path ? { hostId, path } : { hostId },
          );
        } catch (e) {
          if (!path || request !== browseRequest.current) throw e;
          r = await rpc.call("project_browse", { hostId });
          if (request === browseRequest.current)
            setWarning(
              t(
                "Начальная папка недоступна. Используется домашняя папка выбранного устройства.",
              ) +
                " " +
                path,
            );
        }
        if (request === browseRequest.current) {
          setBase(r.path);
          setListing(r);
        }
      } catch (e) {
        if (request === browseRequest.current) setError(errorText(e));
      } finally {
        if (request === browseRequest.current) setLoading(false);
      }
    };
    void load();
    return () => {
      browseRequest.current++;
    };
  }, [open, hostId, rpc, prefsLoaded]);
  const enter = async (path: string) => {
    const request = ++browseRequest.current;
    setLoading(true);
    setError("");
    try {
      const next = await rpc.call("project_browse", { hostId, path });
      if (request === browseRequest.current) setListing(next);
    } catch (e) {
      if (request === browseRequest.current) setError(errorText(e));
    } finally {
      if (request === browseRequest.current) setLoading(false);
    }
  };
  const save = async () => {
    if (busy || loading || !hostId || !base) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("project_create", {
        hostId,
        name,
        path: chosen ?? base.replace(/\/$/, "") + "/" + name,
      });
      onCreated();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>
            {browse ? t("Выбор папки") : t("Новый проект")}
          </DialogTitle>
          <DialogDescription>
            {t("Устройство и рабочая папка проекта")}
          </DialogDescription>
        </DialogHeader>
        {warning && (
          <p role="status" className="text-sm text-muted-foreground">
            {warning}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <label className="pf-field">
          {t("Устройство")}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-full justify-between"
                disabled={busy || loading}
              >
                <span className="flex items-center gap-2">
                  <Icon name="Monitor" />
                  {hosts.find((h) => h.id === hostId)?.name ?? t("Загрузка…")}
                </span>
                <Icon name="ChevronDown" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {hosts.map((h) => (
                <DropdownMenuItem
                  key={h.id}
                  disabled={!h.connected}
                  onSelect={() => setHostId(h.id)}
                >
                  <Icon name="Monitor" />
                  {h.name}
                  {!h.connected ? t("— не подключено") : ""}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </label>
        {browse ? (
          <>
            {listing && (
              <FolderBrowser
                key={hostId + listing.path}
                hostId={hostId}
                path={listing.path}
                parent={listing.parent}
                directories={listing.directories}
                loading={loading || busy}
                navigate={(p) => void enter(p)}
                refresh={() => void enter(listing.path)}
                onBusyChange={setBusy}
                onBack={() => setBrowse(false)}
                onChoose={(picked) => {
                  setChosen(picked);
                  if (!name) setName(picked.split("/").at(-1) ?? "");
                  setBrowse(false);
                }}
              />
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label className="pf-field">
              {t("Название проекта")}
              <Input
                required
                autoFocus
                disabled={busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="pf-field">
              {t("Папка")}
              <div className="pf-path-control">
                <Input
                  aria-label={t("Папка проекта")}
                  required
                  disabled={loading || busy}
                  value={
                    chosen ?? (base ? base.replace(/\/$/, "") + "/" + name : "")
                  }
                  onChange={(e) => setChosen(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading || !hostId}
                  aria-label={t("Выбрать папку")}
                  onClick={() => setBrowse(true)}
                >
                  <Icon name="Folder" />
                </Button>
              </div>
            </label>
            <p className="text-sm text-muted-foreground mb-4">
              {t(
                "Можно выбрать существующую папку или указать новую — она будет создана на выбранном устройстве.",
              )}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {t("Отмена")}
              </Button>
              <Button disabled={busy || loading || !hostId || !base}>
                {busy ? t("Создаю…") : t("Создать проект")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
function CopiesDialog({
  root,
  presetHost,
  onClose,
  onChanged,
  onRelocate,
}: {
  root: Folder | null;
  /** Opens with this device already chosen in the "add a copy" form. */
  presetHost?: string | null;
  onClose: () => void;
  onChanged: () => void;
  /** Hands a copy over to the folder picker of the move dialog. */
  onRelocate: (copy: Folder) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [machines, setMachines] = useState<
    { id: string; name: string; connected: boolean }[]
  >([]);
  const [copies, setCopies] = useState<Folder[]>([]);
  const [hostId, setHostId] = useState("");
  const [base, setBase] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [browse, setBrowse] = useState(false);
  const [listing, setListing] = useState<{
    path: string;
    parent: string | null;
    directories: { name: string; path: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmHost, setConfirmHost] = useState<string | null>(null);
  const load = useCallback(() => {
    rpc.call("machines").then(
      (r) => setMachines(r.machines),
      (e) => setError(errorText(e)),
    );
    if (root)
      rpc.call("list").then(
        (r) => setCopies(r.roots.filter((x) => x.projectId === root.projectId)),
        () => {},
      );
  }, [rpc, root]);
  useEffect(() => {
    if (!root) return;
    setHostId(presetHost ?? "");
    setChosen(null);
    setBrowse(false);
    setError("");
    setConfirmHost(null);
    load();
  }, [root, presetHost, load]);
  useEffect(() => {
    if (!root || !hostId) return;
    let live = true;
    setChosen(null);
    setBrowse(false);
    setLoading(true);
    rpc.call("project_browse", { hostId }).then(
      (r) => {
        if (live) {
          setBase(r.path);
          setListing(r);
          setLoading(false);
        }
      },
      (e) => {
        if (live) {
          setError(errorText(e));
          setLoading(false);
        }
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, hostId, rpc]);
  const enter = async (p: string) => {
    setLoading(true);
    setError("");
    try {
      setListing(await rpc.call("project_browse", { hostId, path: p }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  const add = async () => {
    if (!root || !hostId) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("copy_add", {
        projectId: root.projectId,
        hostId,
        path: chosen ?? base,
      });
      setHostId("");
      setChosen(null);
      onChanged();
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (host: string) => {
    if (!root) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("copy_remove", {
        projectId: root.projectId,
        hostId: host,
      });
      setConfirmHost(null);
      onChanged();
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const free = machines.filter(
    (m) => m.connected && !copies.some((c) => c.hostId === m.id),
  );
  const name = (id: string) => machines.find((m) => m.id === id)?.name ?? id;
  return (
    <Dialog
      open={!!root}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>
            {browse ? t("Выбор папки") : t("Рабочие копии")}
          </DialogTitle>
          <DialogDescription>
            {t("У проекта может быть своя рабочая папка на каждом устройстве.")}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {browse ? (
          <>
            {listing && (
              <FolderBrowser
                key={hostId + listing.path}
                hostId={hostId}
                path={listing.path}
                parent={listing.parent}
                directories={listing.directories}
                loading={loading || busy}
                navigate={(p) => void enter(p)}
                refresh={() => void enter(listing.path)}
                onBusyChange={setBusy}
                onBack={() => setBrowse(false)}
                onChoose={(picked) => {
                  setChosen(picked);
                  setBrowse(false);
                }}
              />
            )}
          </>
        ) : (
          <div className="pf-copies">
            <p className="text-sm text-muted-foreground">
              {t(
                "Папка копии на устройстве. Кнопка рядом с путём открывает выбор папки: проект можно перенести в новую папку или привязать к существующей.",
              )}
            </p>
            {copies.map((c) => (
              <div key={`${c.projectId}:${c.hostId}`} className="pf-copy-row">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">
                    <Icon
                      name="Zap"
                      className={
                        machines.find((m) => m.id === c.hostId)?.connected
                          ? "pf-bolt-live"
                          : ""
                      }
                    />
                    {name(c.hostId)}
                  </p>
                  <div className="pf-path-control">
                    <Input
                      readOnly
                      aria-label={`${t("Папка проекта")} — ${name(c.hostId)}`}
                      value={c.path}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      aria-label={t("Выбрать папку")}
                      onClick={() => onRelocate(c)}
                    >
                      <Icon name="Folder" />
                    </Button>
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-1">
                  {confirmHost === c.hostId ? (
                    <>
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => void remove(c.hostId)}
                      >
                        {t("Убрать")}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setConfirmHost(null)}
                      >
                        {t("Отмена")}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="ghost"
                      disabled={busy || copies.length <= 1}
                      onClick={() => setConfirmHost(c.hostId)}
                    >
                      <Icon name="Trash2" />
                      {t("Убрать")}
                    </Button>
                  )}
                </span>
              </div>
            ))}
            <form
              className="pf-copy-add"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <label className="pf-field">
                {t("Добавить копию на устройстве")}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2 w-full justify-between"
                      disabled={busy || loading}
                    >
                      <span className="flex items-center gap-2">
                        <Icon name="Monitor" />
                        {free.find((m) => m.id === hostId)?.name ??
                          t("Выберите устройство")}
                      </span>
                      <Icon name="ChevronDown" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {free.map((m) => (
                      <DropdownMenuItem
                        key={m.id}
                        onSelect={() => setHostId(m.id)}
                      >
                        <Icon name="Monitor" />
                        {m.name}
                      </DropdownMenuItem>
                    ))}
                    {!free.length && (
                      <DropdownMenuItem disabled>
                        {t("Все подключённые устройства уже заняты.")}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </label>
              {hostId && (
                <label className="pf-field">
                  {t("Папка")}
                  <div className="pf-path-control">
                    <Input
                      aria-label={t("Папка проекта")}
                      required
                      value={chosen ?? base}
                      onChange={(e) => setChosen(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loading}
                      aria-label={t("Выбрать папку")}
                      onClick={() => setBrowse(true)}
                    >
                      <Icon name="Folder" />
                    </Button>
                  </div>
                </label>
              )}
              <p className="text-sm text-muted-foreground">
                {t(
                  "Папка будет создана при необходимости, в неё впишутся правила AGENTS.md. Чаты проекта доступны на каждом устройстве отдельно.",
                )}
              </p>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                  {t("Готово")}
                </Button>
                <Button type="submit" disabled={busy || !hostId}>
                  {busy ? t("Сохраняю…") : t("Добавить копию")}
                </Button>
              </DialogFooter>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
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
  const a = experimental_useSidebarThreadActions();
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
function markFolderThreadsRead(
  setRead: (threadId: string, read: boolean) => Promise<void>,
  params: Parameters<typeof threadsToMarkRead>[0],
) {
  void Promise.allSettled(
    threadsToMarkRead(params).map((thread) => setRead(thread.id, true)),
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
function MachineHeading({
  name,
  connected,
  closed,
  unread,
  hidden = false,
  look,
  onToggle,
  onStyle,
  onConfigure,
  onToggleHidden,
}: {
  name: string;
  connected: boolean;
  closed: boolean;
  unread: boolean;
  hidden?: boolean;
  look: {
    icon: string;
    color?: string;
    fill: "none" | "badge" | "stripe" | "row";
  };
  onToggle: () => void;
  onStyle: () => void;
  onConfigure: () => void;
  onToggleHidden: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const row = rowDecoration(look);
  const glyphClass =
    look.icon === "icon:Zap"
      ? connected
        ? "pf-bolt-live"
        : "pf-bolt-offline"
      : !connected
        ? "pf-bolt-offline"
        : undefined;
  return (
    <div
      className={"pf-heading pf-machine-heading" + row.className}
      style={row.style}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
    >
      <button
        type="button"
        className={
          "pf-label pf-machine-label" + (unread ? " pf-unread" : "")
        }
        aria-expanded={!closed}
        onClick={onToggle}
      >
        <Icon
          className="pf-chevron"
          name={closed ? "ChevronRight" : "ChevronDown"}
        />
        <Glyph {...look} className={glyphClass} />
        <span>{name}</span>
      </button>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="pf-icon"
            aria-label={`${t("Оформление")}: ${name}`}
          >
            <Icon name="MoreHorizontal" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onStyle}>
            <Icon name="SlidersHorizontal" />
            {t("Оформление")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onConfigure}>
            <Icon name="Settings" />
            {t("Настройка")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onToggleHidden}>
            <Icon name={hidden ? "Eye" : "EyeOff"} />
            {hidden ? t("Показать в дереве") : t("Скрыть из дерева")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function Tree(props: PluginThreadListProps) {
  const language = useLanguage();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const { rpc, data, error, refresh } = useTree();
  const { prefs, look, machineLook } = useFolderLook(data.folders);
  const [stylingMachine, setStylingMachine] = useState<{
    hostId: string;
    name: string;
  } | null>(null);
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
    }).catch((e) => alert(errorText(e)));
  };
  const { threads, projects, status } = experimental_useSidebarThreads();
  const providersState = experimental_useProviders();
  const providersById = new Map(
    providersState.status === "ready"
      ? providersState.providers.map((provider) => [provider.id, provider])
      : [],
  );
  const threadSyncKey = threads
    .map((t) => `${t.environment?.id ?? ""}:${t.sectionId ?? ""}`)
    .join("|");
  useEffect(refresh, [threadSyncKey, refresh]);
  const actions = experimental_useSidebarThreadActions();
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
  const moveTarget = (
    chat: PluginSidebarThread | null,
    folder: Folder,
    root: boolean,
  ) => {
    if (!chat || chat.projectId !== folder.projectId) return null;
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
    return t("Чат остаётся в своём проекте.");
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
  const open = (f: Folder, root: boolean) => {
    if (!root && !data.roots.some((r) => r.projectId === f.projectId)) {
      actions.openNewThread({
        projectId: f.projectId,
        focusPrompt: true,
      });
      props.onNavigate();
      return;
    }
    nav.toPluginPanel("folders", {
      subPath: `chat/${f.projectId}/${root ? `root:${f.hostId}` : f.id}`,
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
  const isMachineHidden = (hostId: string) =>
    items[machineKey(hostId)]?.hidden === true;
  const toggleMachineHidden = (hostId: string) => {
    const key = machineKey(hostId);
    void saveItem(key, {
      ...(items[key] ?? {}),
      hidden: isMachineHidden(hostId) ? undefined : true,
    }).catch((e) => alert(errorText(e)));
  };
  const machineGroups = prefs.view.groupByMachine
    ? groupRootsByMachine(
        allVisibleRoots,
        data.machines,
        prefs.view.machineOrder,
      ).filter((m) => showHidden || !isMachineHidden(m.id))
    : [];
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
      alert(
        t("Группа не пустая: сначала перенесите или заархивируйте её разделы."),
      );
      return;
    }
    if (!confirm(`${t("Удалить группу")} «${g.name}»?`)) return;
    try {
      await rpc.call("group_delete", { folderId: g.id });
      refresh();
    } catch (e) {
      alert(errorText(e));
    }
  };
  const node = (
    f: Folder,
    root = false,
    hostScope?: string,
    scope?: { folders: Folder[]; threads: PluginSidebarThread[] },
  ): React.ReactNode => {
    const effectiveScope =
      scope ??
      (hostScope
        ? (() => {
            const projectRoots = allVisibleRoots.filter(
              (r) => r.projectId === f.projectId,
            );
            return {
              folders: foldersForProjectHost({
                projectId: f.projectId,
                hostId: hostScope,
                projectRoots,
                folders: data.folders,
              }),
              threads: threadsForProjectHost({
                projectId: f.projectId,
                hostId: hostScope,
                projectRoots,
                folders: data.folders,
                bindings: data.bindings,
                places: data.places,
                threads,
              }),
            };
          })()
        : undefined);
    const scopedFolders = effectiveScope?.folders ?? data.folders;
    const scopedThreads = effectiveScope?.threads ?? threads;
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
          onNewChat={() => void open(f, root)}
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
            {children.map((c) => node(c, false, hostScope, effectiveScope))}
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
      {prefs.view.groupByMachine
        ? machineGroups.map((machine) => {
            const machineKey = `machine:${machine.id}`;
            const machineClosed = isProjectClosed(machineKey);
            const machineUnread =
              listSettings.boldUnread &&
              machine.roots.some((r) => {
                const projectRoots = allVisibleRoots.filter(
                  (x) => x.projectId === r.projectId,
                );
                const scopedThreads = threadsForProjectHost({
                  projectId: r.projectId,
                  hostId: machine.id,
                  projectRoots,
                  folders: data.folders,
                  bindings: data.bindings,
                  places: data.places,
                  threads,
                });
                return scopedThreads.some((t) => !t.isArchived && !!t.isUnread);
              });
            const mLook = machineLook(machine.id);
            const machineHidden = isMachineHidden(machine.id);
            return (
              <div
                className={"pf-machine" + (machineHidden ? " pf-hidden" : "")}
                key={machineKey}
                data-machine-id={machine.id}
              >
                <MachineHeading
                  name={machine.name}
                  connected={machine.connected}
                  closed={machineClosed}
                  unread={machineUnread}
                  hidden={machineHidden}
                  look={mLook}
                  onToggle={() => toggle(machineKey, machineClosed)}
                  onStyle={() =>
                    setStylingMachine({
                      hostId: machine.id,
                      name: machine.name,
                    })
                  }
                  onConfigure={() => {
                    nav.toPluginPanel("folders", {
                      subPath: `machine/${machine.id}`,
                    });
                    props.onNavigate();
                  }}
                  onToggleHidden={() => toggleMachineHidden(machine.id)}
                />
                {!machineClosed && (
                  <div className="pf-children" style={childrenStyle}>
                    {machine.roots.map((f) => node(f, true, machine.id))}
                  </div>
                )}
              </div>
            );
          })
        : visibleRoots.map((f) => node(f, true))}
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
                data.roots.find((r) => r.projectId === movingChat?.projectId) ??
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
      <MachineAppearanceDialog
        target={stylingMachine}
        onClose={() => setStylingMachine(null)}
      />
      <MoveDialog
        folder={movingProject}
        onClose={() => setMovingProject(null)}
        onMoved={refresh}
      />
      <ProjectDialog
        defaultHostId={data.roots[0]?.hostId}
        open={newProject}
        onClose={() => setNewProject(false)}
        onCreated={refresh}
      />
      <FolderDialog
        modal={modal}
        onClose={() => setModal(null)}
        onCreated={refresh}
      />
    </div>
  );
}
function ArchiveList({ bare = false }: { bare?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const [items, setItems] = useState<Archive[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useCallback(() => {
    rpc.call("archive_list").then(
      (r) => setItems(r.archives),
      (e) => setError(errorText(e)),
    );
  }, [rpc]);
  useEffect(refresh, [refresh]);
  useRealtime("changed", refresh);
  const run = async (a: Archive) => {
    setBusy(a.id);
    setError("");
    try {
      if (a.state === "archiving")
        await rpc.call("archive", { folderId: a.folder.id });
      else await rpc.call("restore", { id: a.id });
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const Wrapper = bare ? "div" : "section";
  return (
    <Wrapper className={bare ? "pf-archive-bare" : "pf-card"}>
      {!bare && <h2>{t("Архив разделов")}</h2>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!items.length && <p className="pf-archive-empty">{t("Архив пуст")}</p>}
      {items.map((a) => (
        <div key={a.id} className="pf-archive-item">
          <div className="pf-archive-info">
            <strong>{a.folder.name}</strong>
            <span className="pf-archive-meta">{a.folder.path}</span>
            <span className="pf-archive-meta">
              {new Date(a.createdAt).toLocaleString()} · {a.members.length}{" "}
              {t("разделов ·")}
              {a.threadIds.length} {t("чатов")}
            </span>
            {a.error && (
              <span role="alert" className="text-destructive pf-archive-meta">
                {errorText(a.error)}
              </span>
            )}
          </div>
          <Button
            variant="outline"
            disabled={busy === a.id}
            onClick={() => void run(a)}
          >
            {busy === a.id
              ? t("Выполняю…")
              : a.state === "archived"
                ? t("Восстановить")
                : t("Повторить")}
          </Button>
        </div>
      ))}
    </Wrapper>
  );
}
function MachineStartingFolderEditor({ hostId }: { hostId: string }) {
  const { prefs, savePrefs } = usePrefs();
  const saved = prefs.projects.startingFolders[hostId] ?? "";
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setDraft(saved);
    setOk(false);
    setError("");
  }, [hostId, saved]);
  const trimmed = draft.trim();
  const valid = startingFolderSchema.safeParse(trimmed).success;
  const dirty = trimmed !== saved;
  const persist = async (nextValue: string) => {
    setBusy(true);
    setError("");
    try {
      const nextMap = { ...prefs.projects.startingFolders };
      if (nextValue) nextMap[hostId] = nextValue;
      else delete nextMap[hostId];
      await savePrefs({
        ...prefs,
        projects: { ...prefs.projects, startingFolders: nextMap },
      });
      setOk(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pf-agents-editor">
      <p className="pf-agents-hint">
        {prefs.projects.startingFolder
          ? `${t("Если оставить пустым, используется общая начальная папка:")} ${prefs.projects.startingFolder}`
          : t(
              "Абсолютный путь на выбранном устройстве. Пустое поле — домашняя папка устройства.",
            )}
      </p>
      <div className="pf-path-control">
        <Input
          aria-label={t("Начальная папка нового проекта")}
          placeholder={prefs.projects.startingFolder || "/home/user/projects"}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setOk(false);
          }}
        />
      </div>
      {!valid && (
        <p role="alert" className="text-destructive text-sm">
          {t(
            "Укажите абсолютный путь без управляющих символов или оставьте поле пустым.",
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="pf-agents-actions">
        <Button
          disabled={busy || !dirty || !valid}
          onClick={() => void persist(trimmed)}
        >
          <Icon name={ok && !dirty ? "CircleCheck" : "Settings"} />
          {ok && !dirty ? t("Сохранено") : t("Сохранить")}
        </Button>
        <Button
          variant="outline"
          disabled={busy || !saved}
          onClick={() => void persist("")}
        >
          {t("Сбросить")}
        </Button>
      </div>
    </div>
  );
}

function joinMachinePath(base: string, leaf: string): string {
  const cleanLeaf = leaf.replace(/^[/\\]+|[/\\]+$/g, "").trim();
  if (!base) return cleanLeaf;
  const sep = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  const trimmedBase = base.replace(/[/\\]+$/, "");
  if (!cleanLeaf) return trimmedBase || sep;
  return `${trimmedBase}${sep}${cleanLeaf}`;
}

function pathBasename(folderPath: string, fallback: string): string {
  const trimmed = folderPath.replace(/[/\\]+$/, "");
  const parts = trimmed.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] || fallback;
}

function MachineProjectsTab({
  machine,
  machines,
  allRoots,
  machineName,
  machineLook,
  projectLook,
  onSelectProject,
  onOpenCopies,
  onChanged,
}: {
  machine: { id: string; name: string; connected: boolean };
  machines: readonly { id: string; name: string; connected: boolean }[];
  allRoots: readonly Folder[];
  machineName: (hostId: string) => string;
  machineLook: (hostId: string) => {
    icon: string;
    color?: string;
    fill: "none" | "badge" | "stripe" | "row";
  };
  projectLook: (projectId: string) => {
    icon: string;
    color?: string;
    fill: "none" | "badge" | "stripe" | "row";
  };
  onSelectProject: (root: Folder) => void;
  onOpenCopies: (root: Folder) => void;
  onChanged: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const { prefs } = usePrefs();
  const [homeBase, setHomeBase] = useState("");
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [openHosts, setOpenHosts] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const configuredBase =
    prefs.projects.startingFolders[machine.id] ||
    prefs.projects.startingFolder ||
    "";

  useEffect(() => {
    setPaths({});
    setOpenHosts({});
    setError("");
    if (configuredBase || !machine.connected) {
      setHomeBase("");
      return;
    }
    let live = true;
    rpc.call("project_browse", { hostId: machine.id }).then(
      (r) => {
        if (live) setHomeBase(r.path);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [rpc, machine.id, machine.connected, configuredBase]);

  const baseDir = configuredBase || homeBase;
  const onThisMachine = allRoots.filter((r) => r.hostId === machine.id);
  const onThisMachineIds = new Set(onThisMachine.map((r) => r.projectId));

  // Projects living on other machines that do not yet have a copy here, grouped by source machine.
  const otherRoots = allRoots.filter((r) => !onThisMachineIds.has(r.projectId));
  const otherByMachine = groupRootsByMachine(
    otherRoots,
    machines,
    prefs.view.machineOrder,
  );

  const suggestedPath = (r: Folder) =>
    joinMachinePath(baseDir, pathBasename(r.path, r.name));

  const connect = async (r: Folder) => {
    const targetPath = (paths[r.projectId] ?? suggestedPath(r)).trim();
    if (!targetPath) return;
    setBusyId(r.projectId);
    setError("");
    try {
      await rpc.call("copy_add", {
        projectId: r.projectId,
        hostId: machine.id,
        path: targetPath,
      });
      setPaths((old) => {
        const next = { ...old };
        delete next[r.projectId];
        return next;
      });
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="pf-machine-card-projects">
      {onThisMachine.length === 0 ? (
        <p className="pf-agents-empty">
          {t("На этой машине пока нет проектов.")}
        </p>
      ) : (
        <ul className="pf-hidden-items">
          {onThisMachine.map((r) => (
            <li key={`${r.projectId}:${r.hostId}`} className="pf-hidden-row">
              <button
                type="button"
                className="pf-side-label"
                onClick={() => onSelectProject(r)}
              >
                <Glyph {...projectLook(r.projectId)} />
                <span>{r.name}</span>
                <span className="pf-machine-project-path">{r.path}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {otherByMachine.length > 0 && (
        <div className="pf-machine-connect">
          <div className="pf-machine-connect-head">
            <h3>{t("Подключить проекты с других машин")}</h3>
            <p className="pf-agents-hint">
              {t(
                "Привяжите существующий проект с другого устройства: папка создастся при необходимости, и проект сразу появится в дереве этой машины.",
              )}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="pf-machine-connect-groups">
            {otherByMachine.map((srcMachine) => {
              const open = !!openHosts[srcMachine.id];
              const mLook = machineLook(srcMachine.id);
              const glyphClass =
                mLook.icon === "icon:Zap"
                  ? srcMachine.connected
                    ? "pf-bolt-live"
                    : "pf-bolt-offline"
                  : !srcMachine.connected
                    ? "pf-bolt-offline"
                    : undefined;
              return (
                <div
                  key={srcMachine.id}
                  className="pf-machine-connect-group"
                  data-source-machine-id={srcMachine.id}
                >
                  <button
                    type="button"
                    className="pf-machine-connect-toggle"
                    aria-expanded={open}
                    onClick={() =>
                      setOpenHosts((old) => ({
                        ...old,
                        [srcMachine.id]: !old[srcMachine.id],
                      }))
                    }
                  >
                    <Icon
                      className="pf-chevron"
                      name={open ? "ChevronDown" : "ChevronRight"}
                    />
                    <Glyph {...mLook} className={glyphClass} />
                    <span className="pf-machine-connect-group-name">
                      {machineName(srcMachine.id)}
                    </span>
                    <span className="pf-host-badge">
                      {srcMachine.roots.length}
                    </span>
                  </button>
                  {open && (
                    <ul className="pf-machine-connect-list">
                      {srcMachine.roots.map((r) => {
                        const value = paths[r.projectId] ?? suggestedPath(r);
                        const busy = busyId === r.projectId;
                        return (
                          <li
                            key={`${srcMachine.id}:${r.projectId}`}
                            className="pf-machine-connect-row"
                          >
                            <div className="pf-machine-connect-meta">
                              <Glyph {...projectLook(r.projectId)} />
                              <span className="pf-machine-connect-name">
                                {r.name}
                              </span>
                            </div>
                            <div className="pf-machine-connect-controls">
                              <Input
                                aria-label={`${t("Папка проекта")}: ${r.name}`}
                                value={value}
                                disabled={!machine.connected || busy}
                                onChange={(e) =>
                                  setPaths((old) => ({
                                    ...old,
                                    [r.projectId]: e.target.value,
                                  }))
                                }
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!machine.connected || busy}
                                aria-label={`${t("Выбрать папку")}: ${r.name}`}
                                onClick={() => onOpenCopies(r)}
                              >
                                <Icon name="Folder" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  !machine.connected || busy || !value.trim()
                                }
                                onClick={() => void connect(r)}
                              >
                                {busy ? t("Подключаю…") : t("Подключить")}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Panel({ subPath }: PluginNavPanelProps) {
  const { rpc, data, error, refresh } = useTree();
  const sessionPolicyAvailable = useSessionPolicyAvailable();
  const workingFoldersAvailable = useWorkingFoldersAvailable();
  const [submitError, setSubmitError] = useState("");
  const composeRef = useRef<HTMLDivElement>(null);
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
    takeover.sync();
    const observer = new MutationObserver(() => takeover.sync());
    observer.observe(owner, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      takeover.release();
    };
  }, [subPath, data.folders.length, data.roots.length]);
  useLanguage();
  const { threads } = experimental_useSidebarThreads();
  const threadActions = experimental_useSidebarThreadActions();
  const [modal, setModal] = useState<Modal | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [movingProject, setMovingProject] = useState<Folder | null>(null);
  const [movingSection, setMovingSection] = useState<Folder | null>(null);
  const [movingSectionHost, setMovingSectionHost] = useState<string | null>(
    null,
  );
  const [copyRoot, setCopyRoot] = useState<Folder | null>(null);
  const { prefs, look, machineLook } = useFolderLook(data.folders);
  // Hide/show from the management page, the same flag the sidebar menu sets.
  const { items: itemStyles, saveItem: saveItemStyle, savePrefs } = usePrefs();
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(
    null,
  );
  const [machineTab, setMachineTab] = useState<
    "style" | "projects" | "starting-folder" | "execution"
  >("style");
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
    }).catch((e) => alert(errorText(e)));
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
  const [action, projectId, folderId] = (subPath || "")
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
  const runIn =
    f && isGroupFolder(f)
      ? (anchorOf(data.folders, f) ??
        data.roots.find(
          (r) => r.projectId === f.projectId && r.hostId === f.hostId,
        ) ??
        data.roots.find((r) => r.projectId === f.projectId))
      : f;
  const runAtRoot = rootSelected || (!!runIn && data.roots.includes(runIn));
  const seedKey =
    action === "chat" && f
      ? `${f.projectId}:${rootSelected ? "" : f.id}:${f.hostId}`
      : "";
  useEffect(() => {
    if (!seedKey || !f) return;
    let live = true;
    const read = async () => {
      // A place that cannot be read still opens a chat: BB's own defaults.
      let seeds: NonNullable<typeof chatSeeds>["seeds"] = {};
      try {
        const r = await rpc.call("execution_read", {
          scope: rootSelected
            ? { kind: "project", projectId: f.projectId, hostId: f.hostId }
            : { kind: "folder", projectId: f.projectId, folderId: f.id },
        });
        const model = r.effective.model;
        const at = runIn ?? f;
        const copies = runAtRoot
          ? data.roots.filter((r) => r.projectId === f.projectId)
          : (at.paths ?? [{ hostId: at.hostId, path: at.path }]);
        const place = placeOnHost(
          r.effective.machine?.hostId,
          { hostId: at.hostId, path: at.path },
          copies,
        );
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
  const projectName = data.roots.find(
    (r) => r.projectId === projectId && r.hostId === f?.hostId,
  )?.name;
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
            onClick={() => { setSelectedMachineId(null); setSelectedKey(key); }}
          >
            <Glyph {...folderLook} />
            <span>{f.name}</span>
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
                  nav.toPluginPanel("folders", {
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
              <DropdownMenuItem onSelect={() => setSelectedKey(key)}>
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
              {root && (
                <DropdownMenuItem onSelect={() => setNewProject(true)}>
                  <Icon name="FolderPlus" />
                  {t("Новый проект")}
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
                  nav.toPluginPanel("folders", {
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
                    "Новый чат, созданный здесь, начинается с этих настроек. Выключенная группа наследуется: ближайший раздел выше, затем проект, затем настройки плагина, затем обычный выбор BB.",
                  )}
                />
              </h3>
              <ExecutionEditor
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
                  <Icon name="Folder" />
                  <span className="min-w-0 truncate">
                    {selectedNames.join(" / ")}
                  </span>
                  <Icon name="ChevronDown" />
                </button>
              </DropdownMenuTrigger>
              {/* Anchored to the chip's left edge: centred on a chip that sits
                  at the composer's left edge, a wide tree hangs off-screen. */}
              <DropdownMenuContent
                align="start"
                collisionPadding={8}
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
            key={`${f.id}:${f.hostId}`}
            {...chatSeeds.seeds}
            defaultProjectId={projectId}
            defaultEnvironment={
              chatSeeds.seeds.defaultEnvironment ?? {
                type: "provider",
                environmentProviderId: "project-checkout",
                machine: { type: "existing", hostId: (runIn ?? f).hostId },
                inputs: { path: (runIn ?? f).path },
              }
            }
            draftKey={`project-folders:${f.id}`}
            layout="document"
            className="w-full"
            onSubmit={async (request) => {
              setSubmitError("");
              try {
                const t = await rpc.call("spawn", {
                  projectId,
                  folderId: rootSelected ? null : folderId,
                  hostId: (runIn ?? f).hostId,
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
  const orderedMachines = orderMachines(
    data.machines,
    prefs.view.machineOrder,
  );
  const togglePanelMachineHidden = (hostId: string) => {
    const key = machineKey(hostId);
    const hidden = itemStyles[key]?.hidden === true;
    void saveItemStyle(key, {
      ...(itemStyles[key] ?? {}),
      hidden: hidden ? undefined : true,
    }).catch((e) => alert(errorText(e)));
  };
  const moveMachine = async (hostId: string, delta: -1 | 1) => {
    const ids = orderedMachines.map((m) => m.id);
    const from = ids.indexOf(hostId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    await savePrefs({
      ...prefs,
      view: { ...prefs.view, machineOrder: ids },
    }).catch((e) => setReorderError(errorText(e)));
  };
  const selectedMachine = selectedMachineId
    ? (orderedMachines.find((m) => m.id === selectedMachineId) ?? null)
    : null;
  const machineDetails = selectedMachine ? (() => {
    const mKey = machineKey(selectedMachine.id);
    const mHidden = itemStyles[mKey]?.hidden === true;
    const mLook = machineLook(selectedMachine.id);
    const glyphClass =
      mLook.icon === "icon:Zap"
        ? selectedMachine.connected
          ? "pf-bolt-live"
          : "pf-bolt-offline"
        : !selectedMachine.connected
          ? "pf-bolt-offline"
          : undefined;
    return (
      <section className="pf-card pf-details" data-testid="pf-machine-card">
        <div className="pf-details-head">
          <div className="pf-details-title">
            <Glyph {...mLook} className={glyphClass} />
            <div>
              <h2>{selectedMachine.name}</h2>
              <p className="pf-agents-hint">
                {selectedMachine.connected
                  ? t("Машина подключена")
                  : t("Машина не подключена")}
              </p>
            </div>
          </div>
          <div className="pf-details-actions">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setNewProjectHost(selectedMachine.id);
                setNewProject(true);
              }}
            >
              <Icon name="FolderPlus" />
              {t("Новый проект")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => togglePanelMachineHidden(selectedMachine.id)}
            >
              <Icon name={mHidden ? "Eye" : "EyeOff"} />
              {mHidden ? t("Показать в дереве") : t("Скрыть из дерева")}
            </Button>
          </div>
        </div>
        <div
          className="pf-tabs pf-details-nav pf-tabs-underline"
          role="tablist"
          aria-label={t("Настройки машины")}
        >
          {(
            [
              ["style", t("Стиль")],
              ["projects", t("Проекты")],
              ["starting-folder", t("Начальная папка")],
              ["execution", t("Провайдер")],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={machineTab === tab}
              className={"pf-tab" + (machineTab === tab ? " pf-selected" : "")}
              onClick={() => setMachineTab(tab)}
            >
              {label}
            </button>
          ))}
        </div>
        {machineTab === "style" && (
          <MachineStyleEditor
            target={{ hostId: selectedMachine.id, name: selectedMachine.name }}
          />
        )}
        {machineTab === "projects" && (
          <MachineProjectsTab
            machine={selectedMachine}
            machines={data.machines}
            allRoots={data.roots}
            machineName={machineName}
            machineLook={machineLook}
            projectLook={(pid) => look(pid, null, selectedMachine.id)}
            onSelectProject={(r) => {
              setSelectedMachineId(null);
              setSelectedKey(`${r.projectId}|${r.hostId}`);
              setCardHostState(selectedMachine.id);
            }}
            onOpenCopies={(r) => {
              setCopyHost(selectedMachine.id);
              setCopyRoot(r);
            }}
            onChanged={refresh}
          />
        )}
        {machineTab === "starting-folder" && (
          <MachineStartingFolderEditor hostId={selectedMachine.id} />
        )}
        {machineTab === "execution" && (
          <ExecutionEditor
            scope={{ kind: "machine", hostId: selectedMachine.id }}
          />
        )}
      </section>
    );
  })() : null;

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
              value={sel || selectedMachineId ? null : settingsView}
              onChange={(section) => {
                setSelectedKey(null);
                setSelectedMachineId(null);
                setSettingsView(section);
              }}
            />
          </nav>
          {prefs.view.groupByMachine && orderedMachines.length > 0 && (
            <>
              <div className="pf-side-heading">{t("Машины")}</div>
              {orderedMachines.map((m, idx) => {
                const mKey = machineKey(m.id);
                const mHidden = itemStyles[mKey]?.hidden === true;
                const mLook = machineLook(m.id);
                const glyphClass =
                  mLook.icon === "icon:Zap"
                    ? m.connected
                      ? "pf-bolt-live"
                      : "pf-bolt-offline"
                    : !m.connected
                      ? "pf-bolt-offline"
                      : undefined;
                const rowKey = `machine:${m.id}`;
                return (
                  <div
                    key={rowKey}
                    className={
                      "pf-side-row" +
                      (selectedMachineId === m.id ? " pf-selected" : "") +
                      (mHidden ? " pf-hidden" : "")
                    }
                  >
                    <button
                      type="button"
                      className="pf-side-label"
                      onClick={() => {
                        setSelectedKey(null);
                        setSelectedMachineId(m.id);
                      }}
                    >
                      <Glyph {...mLook} className={glyphClass} />
                      <span>{m.name}</span>
                    </button>
                    <DropdownMenu
                      open={menuKey === rowKey}
                      onOpenChange={(o) => setMenuKey(o ? rowKey : null)}
                    >
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="pf-icon"
                          aria-label={`${t("Действия")}: ${m.name}`}
                        >
                          <Icon name="MoreHorizontal" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {idx > 0 && (
                          <DropdownMenuItem
                            onSelect={() => void moveMachine(m.id, -1)}
                          >
                            <Icon name="ChevronUp" />
                            {t("Сдвинуть вверх")}
                          </DropdownMenuItem>
                        )}
                        {idx < orderedMachines.length - 1 && (
                          <DropdownMenuItem
                            onSelect={() => void moveMachine(m.id, 1)}
                          >
                            <Icon name="ChevronDown" />
                            {t("Сдвинуть вниз")}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onSelect={() => togglePanelMachineHidden(m.id)}
                        >
                          <Icon name={mHidden ? "Eye" : "EyeOff"} />
                          {mHidden
                            ? t("Показать в дереве")
                            : t("Скрыть из дерева")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
            </>
          )}
          <div className="pf-side-heading">{t("Проекты")}</div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {visibleRoots.map((r) => sideNode(r, true))}
          {reorderError && (
            <p role="alert" className="text-destructive pf-side-error">
              {reorderError}
            </p>
          )}
        </aside>
        <main className="pf-main">
          <PendingMoves />
          <PendingSectionMoves />
          {machineDetails}
          {!machineDetails && details}
          {!sel && !machineDetails && (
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
    </div>
  );
}
function SettingsSection() {
  useLanguage();
  return (
    <div className="pf" dir={direction()} data-bb-ru-skip="" data-bb-russian-skip="">
      <PluginSettings archive={<ArchiveList bare />} />
    </div>
  );
}
export default definePluginApp((app) => {
  app.slots.experimental_threadHeaderAction({
    id: "section-label",
    title: "Section location",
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
    component: Panel,
  });
  app.slots.settingsSection({
    id: "settings",
    component: SettingsSection,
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
