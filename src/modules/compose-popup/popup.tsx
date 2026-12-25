import {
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
import { SECTION_ENVIRONMENT_ID, currentPick } from "../../../section-tree";
import { t, direction } from "../../../i18n";
import { errorText } from "../../../error-text";
import { parseRawUserError } from "../../../user-error-parse";
import type { ComposerRequest, rpcContract, Folder } from "../../../server";
import { anchorOf, isGroupFolder } from "../tree-data";

import { finishDraft, PopupDraftProvider, readDraftModel } from "./draft-model";

export type PopupTarget = {
  projectId: string;
  folder?: Folder;
  root?: boolean;
  hostId?: string;
};
type Seeds = Partial<ComponentProps<typeof Composer>>;
type Session = {
  seeds: Seeds;
  settings: ReturnType<typeof readDraftModel>;
  projectId: string;
  launchEnvironment: Seeds["defaultEnvironment"];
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

export function popupErrorText(error: unknown): string {
  const raw =
    error instanceof Error ? error.message || String(error) : String(error);
  if (parseRawUserError(raw)) return errorText(error);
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

function projectCheckoutPath(
  environment: NewThreadRequest["environment"] | undefined,
) {
  if (
    !environment ||
    environment.type !== "provider" ||
    environment.environmentProviderId !== "project-checkout" ||
    !environment.inputs ||
    typeof environment.inputs !== "object" ||
    Array.isArray(environment.inputs)
  )
    return null;
  const path = (environment.inputs as { path?: unknown }).path;
  return typeof path === "string" && path ? path : null;
}

function spawnDestination(
  target: PopupTarget,
  initialEnvironment: NewThreadRequest["environment"] | undefined,
  anchorId: string | undefined,
  openingPick: ReturnType<typeof currentPick>,
  request: NewThreadRequest,
) {
  const originalFolderId = target.root ? null : (target.folder?.id ?? null);
  const environment = request.environment as
    | NewThreadRequest["environment"]
    | undefined;
  let folderId = originalFolderId;
  const selectedSection = sectionOfEnvironment(environment);
  if (selectedSection) {
    const unchanged =
      originalFolderId !== null &&
      (selectedSection === originalFolderId ||
        (isGroupFolder(target.folder) && selectedSection === anchorId));
    if (!unchanged) folderId = selectedSection;
  } else {
    const picked = currentPick();
    if (
      picked &&
      picked !== openingPick &&
      picked.projectId === target.projectId &&
      !(
        environment?.type === "provider" &&
        environment.environmentProviderId === "project-checkout"
      )
    )
      return {
        folderId: picked.folderId,
        hostId: hostOfEnvironment(environment) ?? picked.hostId,
      };
    if (
      environment?.type === "provider" &&
      environment.environmentProviderId === "project-checkout" &&
      (!(
        initialEnvironment?.type === "provider" &&
        initialEnvironment.environmentProviderId === "project-checkout"
      ) ||
        (originalFolderId !== null &&
          !isGroupFolder(target.folder) &&
          projectCheckoutPath(environment) !== null))
    )
      folderId = null;
  }
  return {
    folderId,
    hostId:
      hostOfEnvironment(environment) ??
      target.hostId ??
      target.folder?.hostId,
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
  const openingPick = useRef(currentPick());
  const { folder, root, projectId } = target;
  const hostId = target.hostId ?? folder?.hostId;
  const key = draftKey(target);
  const folderId = root ? null : (folder?.id ?? null);
  const anchor = folder && !root ? anchorOf(folders, folder) : null;
  const sectionId = anchor?.id;
  useEffect(() => {
    let live = true;
    const ready = (seeds: Seeds, launchHostId?: string) => {
      const settings = readDraftModel(key, launchHostId, projectId);
      const sessionProjectId =
        typeof settings.defaultProjectId === "string"
          ? settings.defaultProjectId
          : projectId;
      setSession({
        seeds: sessionProjectId === projectId ? seeds : {},
        settings,
        projectId: sessionProjectId,
        launchEnvironment: seeds.defaultEnvironment,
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
          }
        : null,
    [key, session],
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
                      sectionId,
                      openingPick.current,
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
          </PopupDraftProvider>
        )}
      </DialogContent>
    </Dialog>
  );
}
