import {
  useCallback,
  useEffect,
  useMemo,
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
import { errorText } from "../../../error-text";
import { parseRawUserError } from "../../../user-error-parse";
import type { ComposerRequest, rpcContract, Folder } from "../../../server";
import { anchorOf, isGroupFolder } from "../tree-data";

import {
  finishDraft,
  PopupDraftProvider,
  readDraftModel,
  type DraftModelSettings,
} from "./draft-model";
import {
  PopupDestinationProvider,
  type PopupDestinationPlace,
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
  destination?: PopupDestinationPlace;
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

export function popupErrorText(error: unknown): string {
  const raw =
    error instanceof Error ? error.message || String(error) : String(error);
  const tagged = parseRawUserError(raw);
  if (tagged && SAFE_POPUP_ERROR_IDS.has(tagged.id)) return errorText(error);
  return t("Не удалось создать чат. Повторите попытку.");
}

function hostOfEnvironment(
  environment: NewThreadRequest["environment"] | undefined,
) {
  if (!environment) return undefined;
  if (environment.type === "host") return environment.hostId;
  if (
    environment.type === "provider" &&
    environment.machine?.type === "existing"
  )
    return environment.machine.hostId;
  return undefined;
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
  choice: (PopupDestinationPlace & { projectId: string }) | undefined,
  request: NewThreadRequest,
) {
  const originalFolderId = target.root ? null : (target.folder?.id ?? null);
  const environment = request.environment as
    NewThreadRequest["environment"] | undefined;
  const activeChoice =
    choice?.projectId === target.projectId ? choice : undefined;
  if (activeChoice)
    return {
      folderId: activeChoice.folderId,
      hostId:
        hostOfEnvironment(environment) ??
        activeChoice.hostId ??
        target.hostId ??
        target.folder?.hostId,
    };
  let folderId = originalFolderId;
  const selectedSection = sectionOfEnvironment(environment);
  const initialSection = sectionOfEnvironment(initialEnvironment);
  if (selectedSection && selectedSection !== initialSection)
    folderId = selectedSection;
  return {
    folderId,
    hostId:
      hostOfEnvironment(environment) ?? target.hostId ?? target.folder?.hostId,
  };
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
    PopupDestinationPlace | undefined
  >();
  const { folder, root, projectId } = target;
  const reportDestination = useCallback(
    (next: PopupDestinationPlace & { projectId: string }) => {
      setDestinationChoice(
        next.projectId === projectId
          ? {
              folderId: next.folderId,
              ...(next.hostId ? { hostId: next.hostId } : {}),
            }
          : undefined,
      );
    },
    [projectId],
  );
  const hostId = target.hostId ?? folder?.hostId;
  const key = draftKey(target);
  const folderId = root ? null : (folder?.id ?? null);
  const anchor = folder && !root ? anchorOf(folders, folder) : null;
  const sectionId = anchor?.id;
  useEffect(() => {
    let live = true;
    const ready = (seeds: Seeds, launchHostId?: string) => {
      const stored = readDraftModel(key, launchHostId, projectId);
      const { destination, ...settings } = stored;
      const sessionProjectId =
        typeof settings.defaultProjectId === "string"
          ? settings.defaultProjectId
          : projectId;
      setSession({
        seeds: sessionProjectId === projectId ? seeds : {},
        settings,
        projectId: sessionProjectId,
        launchEnvironment: seeds.defaultEnvironment,
        ...(destination ? { destination } : {}),
      });
    };
    if (!folder) {
      ready({}, hostId);
      return;
    }
    rpc
      .call("execution_launch_read", {
        projectId,
        folderId,
        ...(hostId ? { hostId } : {}),
      })
      .then(({ place, effective }) => {
        if (!live) return;
        const model = effective.model;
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
        );
      })
      .catch((e) => {
        if (live) setError(popupErrorText(e));
      });
    return () => {
      live = false;
    };
  }, [rpc, folder, projectId, folderId, hostId, sectionId, key]);
  const draft = useMemo(
    () =>
      session
        ? {
            key,
            projectId: session.projectId,
            sent: false,
            destination: destinationChoice ?? session.destination,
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
                  try {
                    if (folder && request.projectId === projectId) {
                      const destination = spawnDestination(
                        target,
                        session.launchEnvironment,
                        draft.destination
                          ? { ...draft.destination, projectId }
                          : undefined,
                        request,
                      );
                      await rpc.call("spawn", {
                        projectId,
                        folderId: destination.folderId,
                        ...(destination.hostId
                          ? { hostId: destination.hostId }
                          : {}),
                        request: request as unknown as ComposerRequest,
                      });
                    } else {
                      // A new project must never receive the old project's folder or host override.
                      await sdk.threads.spawn(request);
                    }
                    finishDraft(draft);
                    close();
                  } catch (e) {
                    const safe = popupErrorText(e);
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
