import { useEffect, useMemo, useState, type ComponentProps } from "react";
import {
  experimental_NewThreadComposer as Composer,
  useRpc,
  useSdk,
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
import type { ComposerRequest, rpcContract, Folder } from "../../../server";
import { anchorOf } from "../tree-data/models/folder-tree";

import { finishDraft, PopupDraftProvider, readDraftModel } from "./draft-model";

export type PopupTarget = {
  projectId: string;
  folder?: Folder;
  root?: boolean;
  hostId?: string;
};
type Seeds = Partial<ComponentProps<typeof Composer>>;

export function draftKey(target: PopupTarget) {
  return target.folder
    ? "project-folders:" + target.folder.id
    : "project-folders:compose:" + target.projectId;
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
  const [seeds, setSeeds] = useState<Seeds | null>(null);
  const { folder, root, projectId } = target;
  const hostId = target.hostId ?? folder?.hostId;
  const key = draftKey(target);
  const draft = useMemo(
    () => ({
      key,
      projectId,
      sent: false,
      settings: readDraftModel(key, hostId),
    }),
    [key, projectId, hostId],
  );
  const folderId = root ? null : (folder?.id ?? null);
  const anchor = folder && !root ? anchorOf(folders, folder) : null;
  const sectionId = anchor?.id;
  useEffect(() => {
    if (!folder) {
      setSeeds({});
      return;
    }
    let live = true;
    rpc
      .call("execution_launch_read", {
        projectId,
        folderId,
        ...(hostId ? { hostId } : {}),
      })
      .then(({ place, effective }) => {
        if (!live) return;
        const model = effective.model;
        setSeeds({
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
        });
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [rpc, folder, projectId, folderId, hostId, sectionId]);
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
        {!seeds ? (
          !error && <p>{t("Загрузка…")}</p>
        ) : (
          <PopupDraftProvider value={draft}>
            <Composer
              {...seeds}
              {...draft.settings}
              defaultProjectId={projectId}
              draftKey={key}
              layout="document"
              focusRequest={1}
              onSubmit={async (request) => {
                setSending(true);
                setError("");
                try {
                  if (folder && request.projectId === projectId) {
                    await rpc.call("spawn", {
                      projectId,
                      folderId,
                      hostId: hostId!,
                      request: request as unknown as ComposerRequest,
                    });
                  } else {
                    // A new project must never receive the old project's folder or host override.
                    await sdk.threads.spawn(request);
                  }
                  finishDraft(draft);
                  close();
                } catch (e) {
                  setError(errorText(e));
                  setSending(false);
                  throw e;
                }
              }}
            />
          </PopupDraftProvider>
        )}
      </DialogContent>
    </Dialog>
  );
}
