import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  experimental_useRpcQuery,
  useBbNavigate,
  useComposer,
  useRpc,
  type PluginEnvironmentProviderInputsProps,
} from "@get-bb/plugin-sdk/app";
import { treeReadRpc } from "./src/modules/tree-data/contract";
import { usePopupDestinationReporter } from "./src/modules/compose-popup";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";
import { Icon } from "./components/ui/icon";
import { useChipTaken } from "./composer-chip";
import type { Folder, rpcContract } from "./server";
import {
  composerEnvironmentId,
  currentPick,
  environmentLabel,
  placeLabel,
  recallPick,
  rememberPick,
  sectionOptions,
  SECTION_ENVIRONMENT_ID,
  subscribePick,
  type SectionTree,
} from "./section-tree";
import { direction, t, useLanguage } from "./i18n";
import {
  managedWorktreeEnvironment,
  selectionFromExecution,
} from "./execution";
import { errorText, safeErrorText } from "./error-text";
import { pfDebug } from "./src/shared/ui/debug-log";

export { SECTION_ENVIRONMENT_ID };

/** A group holds sections and has no folder a chat could run in. */
const isGroup = (f: Folder) => f.kind === "group";

const folderPathOnHost = (folder: Folder, hostId: string) =>
  folder.paths?.find((p) => p.hostId === hostId)?.path ?? folder.path;

/**
 * The control BB's New thread composer renders beside "Project section".
 * Matches BB's native environment-inputs trigger (e.g. branch picker): a
 * compact inline button opening a dropdown/mobile sheet with the section tree.
 */
export function SectionEnvironmentInputs({
  projectId,
  target,
  value,
  onChange,
}: PluginEnvironmentProviderInputsProps) {
  useLanguage();
  const nav = useBbNavigate();
  const composer = useComposer();
  const composerKey = composer.key;
  const reportPopupDestination = usePopupDestinationReporter();
  const rootRef = useRef<HTMLDivElement>(null);
  const emittedFolderId = useRef<string | null>(null);
  const listQuery = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "list",
    input: null,
  });
  const tree: SectionTree | null = useMemo(
    () =>
      listQuery.data
        ? { folders: listQuery.data.folders, roots: listQuery.data.roots }
        : null,
    [listQuery.data],
  );
  const error = listQuery.error
    ? reportPopupDestination
      ? safeErrorText(
          listQuery.error,
          t("Что-то пошло не так. Повторите попытку."),
        )
      : errorText(listQuery.error)
    : "";
  const hostId = target.kind === "existing-host" ? target.hostId : null;
  useSyncExternalStore(
    subscribePick,
    () => currentPick(composerKey),
    () => currentPick(composerKey),
  );
  const valueFolderId =
    value && typeof value === "object" && !Array.isArray(value)
      ? String((value as { folderId?: unknown }).folderId ?? "")
      : "";
  const recalled = recallPick(projectId, hostId, composerKey);
  const options = useMemo(
    () =>
      tree && projectId && hostId
        ? sectionOptions(tree, projectId, hostId).filter(
            (o) => !isGroup(o.folder) && o.available,
          )
        : [],
    [tree, projectId, hostId],
  );
  const recalledAvailable =
    recalled && tree ? options.some((o) => o.folder.id === recalled) : true;
  const chosen = (recalledAvailable ? recalled : null) ?? valueFolderId;
  useEffect(() => {
    if (!tree || !recalled || recalledAvailable) return;
    rememberPick(null, composerKey);
  }, [tree, recalled, recalledAvailable, composerKey]);
  useEffect(() => {
    if (valueFolderId && emittedFolderId.current === valueFolderId)
      emittedFolderId.current = null;
  }, [valueFolderId]);
  useEffect(() => {
    if (
      valueFolderId &&
      projectId &&
      hostId &&
      !recallPick(projectId, hostId, composerKey)
    )
      rememberPick({
        composerKey,
        projectId,
        hostId,
        folderId: valueFolderId,
      });
  }, [composerKey, projectId, hostId, valueFolderId]);
  // Keep BB's inputs state synchronized with the tree: block a removed section
  // and mark a recalled pick ready so submission is never stuck on "Configure".
  useEffect(() => {
    if (!tree) return;
    if (chosen && !options.some((o) => o.folder.id === chosen)) {
      onChange({
        status: "blocked",
        reason: t("Раздел больше не доступен здесь. Выберите другой."),
      });
      return;
    }
    if (
      chosen &&
      chosen !== valueFolderId &&
      emittedFolderId.current !== chosen
    ) {
      onChange({ status: "ready", value: { folderId: chosen } });
      if (projectId && hostId)
        reportPopupDestination?.({ projectId, hostId, folderId: chosen });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, chosen, valueFolderId, options]);
  if (error)
    return (
      <p role="alert" className="pf-env-inputs-note text-destructive">
        {error}
      </p>
    );
  if (!projectId || !hostId)
    return (
      <p className="pf-env-inputs-note">
        {t("Сначала выберите проект и устройство.")}
      </p>
    );
  if (!tree) return <p className="pf-env-inputs-note">{t("Загрузка…")}</p>;
  if (options.length === 0)
    return (
      <p className="pf-env-inputs-note">
        {t("У проекта нет разделов на этом устройстве.")}
      </p>
    );
  const selected = options.find((o) => o.folder.id === chosen) ?? null;
  const selectedPath = selected
    ? folderPathOnHost(selected.folder, hostId)
    : null;
  const selectSection = (folderId: string) => {
    if (rootRef.current?.closest(".pf-native-compose")) {
      nav.toPluginPanel("folders", {
        subPath: `chat/${projectId}/${folderId}`,
      });
      return;
    }
    emittedFolderId.current = folderId || null;
    onChange(
      folderId
        ? { status: "ready", value: { folderId } }
        : { status: "blocked", reason: t("Выберите раздел проекта.") },
    );
    if (folderId && projectId && hostId) {
      rememberPick({ composerKey, projectId, hostId, folderId });
      reportPopupDestination?.({ projectId, hostId, folderId }, { explicit: true });
    }
  };
  return (
    <div
      ref={rootRef}
      className="pf pf-env-inputs"
      data-bb-ru-skip=""
      data-bb-russian-skip=""
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="pf-env-inputs-trigger"
            aria-label={t("Раздел проекта")}
            title={
              selectedPath ?? t("Чат начнёт работу в папке этого раздела.")
            }
          >
            <Icon name="Folder" />
            <span className="min-w-0 truncate">
              {selected?.folder.name ?? t("Выберите раздел проекта")}
            </span>
            <Icon name="ChevronDown" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          collisionPadding={8}
          mobileTitle={selectedPath ?? t("Раздел проекта")}
          className="max-h-80 overflow-auto min-w-56 max-w-[min(90vw,26rem)]"
        >
          {options.map(({ folder, depth }) => (
            <DropdownMenuItem
              key={folder.id}
              style={depth > 0 ? { paddingLeft: 8 + depth * 16 } : undefined}
              title={folderPathOnHost(folder, hostId)}
              onSelect={() => selectSection(folder.id)}
            >
              <Icon name="Folder" />
              <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              {folder.id === chosen ? " ✓" : ""}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/**
 * A line under BB's own New thread composer naming the section the chat will
 * start in. BB's project chip says the project and stops there, so a chat
 * handed off to a new thread looked like it was starting at the project root
 * when it was really continuing in a section folder.
 */
export function ComposerSectionBanner() {
  useLanguage();
  const marker = useRef<HTMLSpanElement>(null);
  const [insideNativeCompose, setInsideNativeCompose] = useState(false);
  const composer = useComposer();
  const projectId =
    composer.scope.kind === "new-thread" ? composer.scope.projectId : null;
  const pick = useSyncExternalStore(
    subscribePick,
    () => currentPick(composer.key),
    () => currentPick(composer.key),
  );
  useEffect(() => {
    setInsideNativeCompose(Boolean(marker.current?.closest(".pf-native-compose")));
  }, []);
  const listQuery = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "list",
    input: null,
    enabled: !insideNativeCompose,
  });
  const tree = useMemo(
    () =>
      listQuery.data
        ? {
            folders: listQuery.data.folders,
            roots: listQuery.data.roots,
            bindings: listQuery.data.bindings,
          }
        : null,
    [listQuery.data],
  );
  const selectionEnv = composer.selection?.environment;
  const reactiveEnvId =
    selectionEnv &&
    typeof selectionEnv === "object" &&
    "environmentId" in selectionEnv &&
    typeof selectionEnv.environmentId === "string"
      ? selectionEnv.environmentId
      : null;
  const [fallbackEnvId, setFallbackEnvId] = useState<string | null>(null);
  // In BB 0.52 `composer.selection` updates reactively; only fall back to
  // sessionStorage polling on older hosts where selection is unavailable.
  useEffect(() => {
    if (insideNativeCompose) return;
    const read = () =>
      setFallbackEnvId(composerEnvironmentId(projectId, sessionStorage));
    read();
    if (composer.selection !== null && composer.selection !== undefined) {
      return;
    }
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  }, [insideNativeCompose, projectId, composer.selection]);
  const environmentId = reactiveEnvId ?? fallbackEnvId;
  const fromEnv =
    tree && environmentId ? environmentLabel(tree, environmentId) : null;
  const fromPick = useMemo(() => {
    if (!tree || !pick || (projectId && pick.projectId !== projectId))
      return null;
    const folder = tree.folders.find((f) => f.id === pick.folderId);
    if (!folder) return null;
    const root = tree.roots.find((r) => r.projectId === folder.projectId);
    const label = placeLabel(tree, {
      folder,
      depth: 1,
      projectId: folder.projectId,
      projectName: root?.name ?? "",
      kind: folder.kind === "group" ? "group" : "section",
    });
    return { label, path: folder.path };
  }, [tree, pick, projectId]);
  const found = fromEnv ?? fromPick;
  if (insideNativeCompose || !found) {
    return <span ref={marker} hidden aria-hidden="true" />;
  }
  return (
    <>
      <span ref={marker} hidden aria-hidden="true" />
      <p className="pf pf-composer-section" dir={direction()} title={found.path}>
        <span>{t("Чат начнётся в разделе:")}</span> {found.label}
      </p>
    </>
  );
}

/**
 * The section picker BB's own New thread screen gets from this plugin: a
 * control in the composer's action row, next to the model and the machine.
 *
 * BB's composer knows projects, not folders, and its environment picker needs
 * two clicks to reach ours. This is the one click: choose a section, and the
 * composer's environment switches to "Project section" on that section's
 * machine — `setSelection` applies it exactly as if the pickers
 * had been used by hand.
 */
export function SectionComposerAction() {
  useLanguage();
  const marker = useRef<HTMLSpanElement>(null);
  const [insideNativeCompose, setInsideNativeCompose] = useState(false);
  useEffect(() => {
    setInsideNativeCompose(Boolean(marker.current?.closest(".pf-native-compose")));
  }, []);
  // With the tree inside BB's project chip this action would offer the same
  // choice a second time and crowd the action row into BB's overflow menu.
  const chipTaken = useChipTaken();
  const rpc = useRpc<typeof rpcContract>();
  const composer = useComposer();
  const reportPopupDestination = usePopupDestinationReporter();
  const projectId =
    composer.scope.kind === "new-thread" ? composer.scope.projectId : null;
  const listQuery = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "list",
    input: null,
    enabled: !chipTaken && !insideNativeCompose,
  });
  const tree: SectionTree | null = useMemo(
    () =>
      listQuery.data
        ? { folders: listQuery.data.folders, roots: listQuery.data.roots }
        : null,
    [listQuery.data],
  );
  const [chosen, setChosen] = useState<{
    folder: Folder;
    hostId: string;
    path: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A sent message starts a fresh draft: the section goes with it.
  useEffect(
    () =>
      composer.onSubmitted(() => {
        setChosen(null);
        rememberPick(null, composer.key);
      }),
    [composer],
  );
  // Switching to another project drops a section of the old one. A pick that
  // belongs to the project being switched *to* is the reason for the switch —
  // the chip applies the section's project — and has to survive it.
  useEffect(() => {
    setChosen(null);
    const pick = currentPick(composer.key);
    // A null projectId is the composer still resolving its project, not a
    // project change: wiping the pick here would forget the choice exactly
    // when applying it remounts this surface.
    if (pick && projectId && pick.projectId !== projectId)
      rememberPick(null, composer.key);
  }, [composer.key, projectId]);
  const options = useMemo(() => {
    if (!tree || !projectId) return [];
    const hosts = [
      ...new Set(
        tree.roots
          .filter((r) => r.projectId === projectId)
          .map((r) => r.hostId),
      ),
    ];
    const rows = hosts.flatMap((hostId) =>
      sectionOptions(tree, projectId, hostId)
        .filter((o) => !isGroup(o.folder) && o.available)
        .map((o) => ({ ...o, hostId, many: hosts.length > 1 })),
    );
    const copies = new Map<string, number>();
    for (const row of rows)
      copies.set(row.folder.id, (copies.get(row.folder.id) ?? 0) + 1);
    return rows.map((row) => ({
      ...row,
      explicitCopy:
        (copies.get(row.folder.id) ?? 0) > 1 ||
        row.hostId !== row.folder.hostId,
    }));
  }, [tree, projectId]);
  // Never render nothing: a control that vanishes when the composer has no
  // project yet reads as a missing feature. It says what it is waiting for.
  const unavailable = !projectId
    ? t("Сначала выберите проект")
    : !tree
      ? t("Загрузка…")
      : options.length === 0
        ? t("У проекта нет разделов")
        : "";
  const choose = async (
    folder: Folder,
    selectedHostId: string,
    explicitCopy: boolean,
  ) => {
    if (!projectId) return;
    setBusy(true);
    setError("");
    try {
      let hostId = selectedHostId;
      let path = folderPathOnHost(folder, selectedHostId);
      let worktree = false;
      let execution: ReturnType<typeof selectionFromExecution> = {};
      try {
        const read = await rpc.call("execution_launch_read", {
          projectId,
          folderId: folder.id,
          hostId: selectedHostId,
          ...(explicitCopy ? { preferHost: true } : {}),
        });
        hostId = read.place.hostId;
        path = read.place.path;
        worktree = read.effective.environment?.value === "worktree";
        execution = selectionFromExecution(read.effective);
      } catch {
        worktree = false;
        execution = {};
      }
      const environmentProviderId = worktree
        ? "managed-worktree"
        : SECTION_ENVIRONMENT_ID;
      try {
        await composer.setSelection({
          ...execution,
          environment: worktree
            ? managedWorktreeEnvironment(hostId)
            : {
                type: "provider",
                environmentProviderId: SECTION_ENVIRONMENT_ID,
                machine: { type: "existing", hostId },
                inputs: { folderId: folder.id },
              },
        });
        // The pick is only a fact once the composer wears it: remembered
        // earlier, a failed application would steer the next input nowhere.
        rememberPick({
          composerKey: composer.key,
          projectId,
          hostId,
          folderId: folder.id,
        });
        reportPopupDestination?.(
          {
            projectId,
            hostId,
            folderId: folder.id,
          },
          { explicit: true },
        );
        pfDebug("section-environment", "selection applied", {
          projectId,
          environmentProviderId,
          hostId,
          explicitCopy,
        });
      } catch (e) {
        pfDebug("section-environment", "selection failed", {
          projectId,
          environmentProviderId,
          error: errorText(e),
        });
        throw e;
      }
      setChosen({ folder, hostId, path });
    } catch (e) {
      setError(
        reportPopupDestination
          ? safeErrorText(e, t("Что-то пошло не так. Повторите попытку."))
          : errorText(e),
      );
    } finally {
      setBusy(false);
    }
  };
  if (chipTaken || insideNativeCompose) {
    return <span ref={marker} hidden aria-hidden="true" />;
  }
  if (unavailable)
    return (
      <>
        <span ref={marker} hidden aria-hidden="true" />
        <button
          type="button"
          className="pf-composer-pick"
          disabled
          title={unavailable}
          aria-label={t("Раздел проекта")}
        >
          <Icon name="Folder" />
          <span className="min-w-0 truncate">{t("Раздел")}</span>
        </button>
      </>
    );
  return (
    <>
      <span ref={marker} hidden aria-hidden="true" />
      <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="pf-composer-pick"
          disabled={busy}
          title={error || chosen?.path || t("Раздел проекта")}
          aria-label={t("Раздел проекта")}
        >
          <Icon name="Folder" />
          <span className="min-w-0 truncate">
            {chosen?.folder.name ?? t("Раздел")}
          </span>
          <Icon name="ChevronDown" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        collisionPadding={8}
        className="max-h-80 overflow-auto min-w-56 max-w-[min(90vw,26rem)]"
      >
        {options.map(({ folder, depth, hostId, many, explicitCopy }) => (
          <DropdownMenuItem
            key={`${folder.id}:${hostId}`}
            style={depth > 0 ? { paddingLeft: 8 + depth * 16 } : undefined}
            title={folderPathOnHost(folder, hostId)}
            onSelect={() => void choose(folder, hostId, explicitCopy)}
          >
            <Icon name="Folder" />
            {folder.name}
            {many && <span className="pf-menu-host">· {hostId}</span>}
            {chosen?.folder.id === folder.id && chosen.hostId === hostId
              ? " ✓"
              : ""}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}
