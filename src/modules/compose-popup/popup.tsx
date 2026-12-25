import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  experimental_NewThreadComposer as Composer,
  useRpc,
  useSdk,
  type NewThreadRequest,
} from "@get-bb/plugin-sdk/app";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "../../../components/ui/dialog";
import { managedWorktreeEnvironment } from "../../../execution";
import { SECTION_ENVIRONMENT_ID } from "../../../section-tree";
import { t, direction } from "../../../i18n";
import { ensureErrorCatalogLoaded } from "../../../error-text";
import { fillText, parseRawUserError } from "../../../user-error-parse";
import type { ComposerRequest, rpcContract, Folder } from "../../../server";
import { anchorOf, isGroupFolder } from "../tree-data";

import { environmentHostId } from "./draft-branch";
import {
  draftModelValue,
  finishDraft,
  forgetDraftObservation,
  PopupDraftProvider,
  readDraftModel,
  type DraftModelSettings,
} from "./draft-model";
import {
  PopupDestinationProvider,
  type PopupDestination,
} from "./destination-context";

export type PopupTarget = {
  projectId: string;
  folder?: Folder;
  root?: boolean;
  hostId?: string;
};
type Seeds = Partial<ComponentProps<typeof Composer>>;
type Session = {
  seeds: Seeds;
  settings: DraftModelSettings;
  projectId: string;
  launchEnvironment: Seeds["defaultEnvironment"];
  destination?: PopupDestination;
  initialValue?: string;
};
type SpawnDestination = {
  projectId: string;
  folderId: string | null;
  hostId?: string;
  syncSectionInputs?: boolean;
};

export function popupHostId(
  folder: Folder,
  root: boolean | undefined,
  hostScope?: string,
) {
  return !root && isGroupFolder(folder)
    ? (hostScope ?? folder.hostId)
    : folder.hostId;
}

export function draftKey(target: PopupTarget) {
  return target.folder
    ? "project-folders:" + target.folder.id
    : "project-folders:compose:" + target.projectId;
}

const SAFE_POPUP_ERROR_IDS = new Set([
  "srv_project_moving",
  "srv_project_no_folder_device",
  "srv_section_or_project_missing",
  "srv_nested_device",
  "srv_composer_project_mismatch",
  "srv_section_no_folder_selected",
  "srv_section_chat_device",
  "srv_workspace_mismatch",
  "srv_section_on_device",
  "srv_chat_place_blocked",
]);

export async function popupErrorText(error: unknown): Promise<string> {
  const raw =
    error instanceof Error ? error.message || String(error) : String(error);
  const tagged = parseRawUserError(raw);
  if (tagged && SAFE_POPUP_ERROR_IDS.has(tagged.id)) {
    let entries: Record<string, string> | null = null;
    try {
      entries = await ensureErrorCatalogLoaded();
    } catch {
      entries = null;
    }
    const template = entries?.[tagged.id];
    if (typeof template === "string" && template)
      return fillText(template, tagged.params);
  }
  return t("Не удалось создать чат. Повторите попытку.");
}

function sectionOfEnvironment(
  environment: NewThreadRequest["environment"] | undefined,
) {
  if (
    !environment ||
    environment.type !== "provider" ||
    environment.environmentProviderId !== SECTION_ENVIRONMENT_ID ||
    !environment.inputs ||
    typeof environment.inputs !== "object" ||
    Array.isArray(environment.inputs)
  )
    return null;
  const folderId = (environment.inputs as { folderId?: unknown }).folderId;
  return typeof folderId === "string" && folderId ? folderId : null;
}

function spawnDestination(
  target: PopupTarget,
  initialEnvironment: NewThreadRequest["environment"] | undefined,
  choice: PopupDestination | undefined,
  request: NewThreadRequest,
): SpawnDestination | null {
  const requestProjectId =
    typeof request.projectId === "string" ? request.projectId : null;
  if (!requestProjectId) return null;
  const environment = request.environment as
    NewThreadRequest["environment"] | undefined;
  const activeChoice =
    choice?.projectId === requestProjectId ? choice : undefined;
  if (activeChoice)
    return {
      projectId: requestProjectId,
      folderId: activeChoice.folderId,
      syncSectionInputs: true,
      // Only the environment knows its machine for sure: reusing another
      // environment or provisioning a new machine must not inherit the host
      // the destination happened to be picked on.
      hostId: environmentHostId(environment),
    };
  if (requestProjectId !== target.projectId || !target.folder) return null;
  const originalFolderId = target.root ? null : (target.folder.id ?? null);
  let folderId = originalFolderId;
  const selectedSection = sectionOfEnvironment(environment);
  const initialSection = sectionOfEnvironment(initialEnvironment);
  if (selectedSection && selectedSection !== initialSection)
    folderId = selectedSection;
  return {
    projectId: requestProjectId,
    folderId,
    hostId: environmentHostId(environment),
  };
}

function requestWithDestination(
  request: NewThreadRequest,
  destination: SpawnDestination,
) {
  const environment = request.environment as
    NewThreadRequest["environment"] | undefined;
  if (
    !destination.syncSectionInputs ||
    !destination.folderId ||
    !environment ||
    environment.type !== "provider" ||
    environment.environmentProviderId !== SECTION_ENVIRONMENT_ID
  )
    return request;
  const inputs =
    environment.inputs &&
    typeof environment.inputs === "object" &&
    !Array.isArray(environment.inputs)
      ? { ...environment.inputs }
      : {};
  if ((inputs as { folderId?: unknown }).folderId === destination.folderId)
    return request;
  return {
    ...request,
    environment: {
      ...environment,
      inputs: { ...inputs, folderId: destination.folderId },
    },
  };
}

function seedSectionId(
  folders: readonly Folder[],
  folderId: string | null,
  targetFolder?: Folder,
) {
  if (!folderId) return null;
  const folder =
    targetFolder?.id === folderId
      ? targetFolder
      : folders.find((item) => item.id === folderId);
  if (!folder) return folderId;
  return anchorOf(folders, folder)?.id ?? null;
}

export function ComposePopup({
  target,
  folders,
  close,
}: {
  target: PopupTarget;
  folders: readonly Folder[];
  close: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const sdk = useSdk();
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [destinationChoice, setDestinationChoice] = useState<
    PopupDestination | undefined
  >();
  const [missingDestinationProject, setMissingDestinationProject] = useState<
    string | null
  >(null);
  const { folder, root, projectId } = target;
  const reportDestination = useCallback(
    (next: PopupDestination, options?: { explicit?: boolean }) => {
      setDestinationChoice(next);
      // Only a choice inside the blocked project replaces the missing place:
      // a detour through another project must not lift the gate.
      if (options?.explicit && next.projectId === missingDestinationProject) {
        setMissingDestinationProject(null);
        setError((current) =>
          current === t("Раздел больше не доступен здесь. Выберите другой.")
            ? ""
            : current,
        );
      }
    },
    [missingDestinationProject],
  );
  const hostId = target.hostId ?? folder?.hostId;
  const key = draftKey(target);
  const folderId = root ? null : (folder?.id ?? null);
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  useEffect(() => {
    let live = true;
    const ready = (
      seeds: Seeds,
      launchHostId?: string,
      hasStoredDraft = false,
    ) => {
      if (!live) return;
      const stored = readDraftModel(key, launchHostId);
      const { destination, hostId: _storedHostId, ...settings } = stored;
      const sessionProjectId =
        typeof settings.defaultProjectId === "string"
          ? settings.defaultProjectId
          : projectId;
      const activeDestination =
        destination?.projectId === sessionProjectId ? destination : undefined;
      const merged = { ...seeds, ...settings };
      const initialValue = hasStoredDraft
        ? draftModelValue(
            {
              projectId: sessionProjectId,
              providerId: merged.defaultProviderId,
              model: merged.defaultModel,
              reasoningLevel: merged.defaultReasoningLevel,
              serviceTier: merged.defaultServiceTier,
              permissionMode: merged.defaultPermissionMode,
              environment: merged.defaultEnvironment,
            },
            sessionProjectId,
            activeDestination,
          )
        : undefined;
      setSession({
        seeds,
        settings,
        projectId: sessionProjectId,
        launchEnvironment: seeds.defaultEnvironment,
        ...(activeDestination ? { destination: activeDestination } : {}),
        ...(initialValue ? { initialValue } : {}),
      });
    };
    const initial = readDraftModel(key);
    const initialProjectId =
      typeof initial.defaultProjectId === "string"
        ? initial.defaultProjectId
        : projectId;
    const initialDestination =
      initial.destination?.projectId === initialProjectId
        ? initial.destination
        : undefined;
    const sameProject = initialProjectId === projectId;
    const hasStoredDraft = Object.keys(initial).length > 0;
    // A draft switched to another project without a picked place still owns
    // the machine its environment was chosen on: read the foreign project's
    // root there, or reopening silently falls back to the default machine.
    const foreignMachine =
      !initialDestination && !sameProject ? initial.hostId : undefined;
    if (!initialDestination && (!folder || !sameProject) && !foreignMachine) {
      ready({}, undefined, hasStoredDraft);
      return;
    }
    const launchFolderId = initialDestination
      ? initialDestination.folderId
      : foreignMachine
        ? null
        : folderId;
    const chosenHostId = initialDestination?.hostId ?? initial.hostId;
    const launchHostId = chosenHostId ?? (sameProject ? hostId : undefined);
    rpc
      .call("execution_launch_read", {
        projectId: initialProjectId,
        folderId: launchFolderId,
        ...(launchHostId ? { hostId: launchHostId } : {}),
        ...(chosenHostId ? { preferHost: true } : {}),
      })
      .then(({ place, effective }) => {
        if (!live) return;
        const model = effective.model;
        const sectionId = seedSectionId(
          foldersRef.current,
          launchFolderId,
          folder,
        );
        ready(
          {
            defaultProviderId: model?.providerId,
            defaultModel: model?.model,
            defaultReasoningLevel: model?.reasoningLevel ?? undefined,
            defaultServiceTier: model?.serviceTier ?? undefined,
            defaultPermissionMode: effective.permissionMode?.value,
            defaultEnvironment:
              effective.environment?.value === "worktree"
                ? managedWorktreeEnvironment(place.hostId)
                : {
                    type: "provider",
                    environmentProviderId: sectionId
                      ? SECTION_ENVIRONMENT_ID
                      : "project-checkout",
                    machine: { type: "existing", hostId: place.hostId },
                    inputs: sectionId
                      ? { folderId: sectionId }
                      : { path: place.path },
                  },
          },
          place.hostId,
          hasStoredDraft,
        );
      })
      .catch((e) => {
        if (!live) return;
        const raw =
          e instanceof Error ? e.message || String(e) : String(e);
        const tagged = parseRawUserError(raw);
        if (
          initialDestination &&
          tagged?.id === "srv_section_or_project_missing"
        ) {
          setMissingDestinationProject(initialProjectId);
          setError(t("Раздел больше не доступен здесь. Выберите другой."));
          ready({}, undefined, hasStoredDraft);
          return;
        }
        // A failed launch read must never lock the draft behind a dead
        // popup: open with empty seeds and show the safe error beside the
        // editor instead.
        ready({}, undefined, hasStoredDraft);
        void popupErrorText(e).then((safe) => {
          if (live) setError(safe);
        });
      });
    return () => {
      live = false;
    };
  }, [rpc, folder, projectId, folderId, hostId, key]);
  useEffect(() => () => forgetDraftObservation(key), [key]);
  const draft = useMemo(
    () =>
      session
        ? {
            key,
            projectId: session.projectId,
            sent: false,
            destination: destinationChoice ?? session.destination,
            initialValue: session.initialValue,
          }
        : null,
    [key, session, destinationChoice],
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending) close();
      }}
    >
      <DialogContent className="pf-compose-popup" dir={direction()}>
        <DialogTitle>
          {t("Новый чат")}
          {folder ? " · " + folder.name : ""}
        </DialogTitle>
        <DialogDescription>
          {t(
            "Черновик сохранится при закрытии. Проект можно изменить перед отправкой.",
          )}
        </DialogDescription>
        {error && (
          <p className="text-destructive" role="alert">
            {error}
          </p>
        )}
        {!session || !draft ? (
          !error && <p>{t("Загрузка…")}</p>
        ) : (
          <PopupDraftProvider value={draft}>
            <PopupDestinationProvider value={reportDestination}>
              <Composer
                {...session.seeds}
                {...session.settings}
                defaultProjectId={session.projectId}
                draftKey={key}
                layout="document"
                focusRequest={1}
                onSubmit={async (request) => {
                  setSending(true);
                  setError("");
                  if (
                    missingDestinationProject &&
                    request.projectId === missingDestinationProject
                  ) {
                    const message = t(
                      "Раздел больше не доступен здесь. Выберите другой.",
                    );
                    setError(message);
                    setSending(false);
                    throw new Error(message);
                  }
                  try {
                    const destination = spawnDestination(
                      target,
                      session.launchEnvironment,
                      draft.destination,
                      request,
                    );
                    if (destination) {
                      await rpc.call("spawn", {
                        projectId: destination.projectId,
                        folderId: destination.folderId,
                        ...(destination.hostId
                          ? { hostId: destination.hostId }
                          : {}),
                        request: requestWithDestination(
                          request,
                          destination,
                        ) as unknown as ComposerRequest,
                      });
                    } else {
                      // A new project must never receive the old project's folder or host override.
                      await sdk.threads.spawn(request);
                    }
                    finishDraft(draft);
                    close();
                  } catch (e) {
                    const safe = await popupErrorText(e);
                    setError(safe);
                    setSending(false);
                    throw new Error(safe);
                  }
                }}
              />
            </PopupDestinationProvider>
          </PopupDraftProvider>
        )}
      </DialogContent>
    </Dialog>
  );
}
