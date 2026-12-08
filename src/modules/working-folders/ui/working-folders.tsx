import { useCallback, useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Icon } from "../../../../components/ui/icon";
import { errorText } from "../../../../error-text";
import { FolderBrowser } from "../../../../folder-browser";
import { direction, t } from "../../../../i18n";
import type { workingFolderRpc } from "../contract";

export function useWorkingFoldersAvailable() {
  const rpc = useRpc<typeof workingFolderRpc>();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let current = true;
    void rpc.call("project_working_folders_capability", null).then(
      (result) => {
        if (current) setAvailable(result.available);
      },
      () => {
        if (current) setAvailable(false);
      },
    );
    return () => {
      current = false;
    };
  }, [rpc]);
  return available;
}

type Listing = {
  path: string;
  parent: string | null;
  directories: { name: string; path: string }[];
};
type Props = {
  projectId: string;
  hostId: string;
  projectPath: string;
  hasCopy: boolean;
  connected: boolean;
  browseOnHost(hostId: string, path: string): Promise<Listing>;
};

export function ProjectWorkingFoldersPane(props: Props) {
  // A device switch drops old reads, picker state and late mutation refreshes.
  return (
    <WorkingFoldersForDevice
      key={JSON.stringify([props.projectId, props.hostId, props.projectPath])}
      {...props}
    />
  );
}

function WorkingFoldersForDevice({
  projectId,
  hostId,
  projectPath,
  hasCopy,
  connected,
  browseOnHost,
}: Props) {
  const rpc = useRpc<typeof workingFolderRpc>();
  const [folders, setFolders] = useState<
    { id: string; path: string; kind: "main" | "external" }[]
  >([]);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [listing, setListing] = useState<Listing | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setAvailable(false);
    setFolders([]);
    try {
      const result = await rpc.call("project_working_folders", {
        projectId,
        hostId,
      });
      setAvailable(result.available);
      setFolders(result.folders);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [hostId, projectId, rpc]);

  useEffect(() => {
    if (hasCopy) void load();
  }, [hasCopy, load]);

  const browse = async (path: string) => {
    setBusy(true);
    setError("");
    try {
      setListing(await browseOnHost(hostId, path));
      setPickerOpen(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const addFolder = async (path: string) => {
    setBusy(true);
    setError("");
    try {
      await rpc.call("project_working_folder_add", {
        projectId,
        hostId,
        path,
      });
      setPickerOpen(false);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const removeFolder = async (folderId: string) => {
    setBusy(true);
    setError("");
    try {
      await rpc.call("project_working_folder_remove", {
        projectId,
        hostId,
        folderId,
      });
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pf-agents-rule">
      <h3>{t("Рабочие папки")}</h3>
      <p className="pf-agents-hint">
        {t(
          "Это список папок проекта BB: корневая папка и дополнительные папки на выбранном устройстве. Он общий для чатов проекта и его разделов.",
        )}
      </p>
      {!hasCopy ? (
        <p className="pf-agents-hint">
          {t("На этой машине нет папки проекта.")}
        </p>
      ) : loading ? (
        <p className="pf-agents-hint">{t("Загрузка…")}</p>
      ) : !available && !error ? (
        <p className="pf-agents-hint">
          {t("На этой машине нет папки проекта.")}
        </p>
      ) : available ? (
        <>
          {folders.length ? (
            <div className="pf-working-folders">
              {folders.map((folder) => (
                <div className="pf-copy-row" key={folder.id}>
                  <span className="pf-folder-path" title={folder.path}>
                    {folder.path}
                  </span>
                  <span className="pf-working-folder-kind">
                    {folder.kind === "main"
                      ? t("Основная папка")
                      : t("Дополнительная папка")}
                  </span>
                  {folder.kind !== "main" && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`${t("Убрать папку")}: ${folder.path}`}
                      disabled={busy || !connected}
                      onClick={() => void removeFolder(folder.id)}
                    >
                      <Icon name="Trash2" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="pf-agents-hint">{t("Папки не добавлены.")}</p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={busy || !connected}
            onClick={() => void browse(projectPath)}
          >
            <Icon name="FolderPlus" />
            {t("Добавить папку")}
          </Button>
        </>
      ) : null}
      {!connected && hasCopy && (
        <p className="pf-agents-hint">{t("Машина не подключена")}</p>
      )}
      {!pickerOpen && error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Dialog
        open={pickerOpen}
        onOpenChange={(open) => {
          if (!busy) {
            setPickerOpen(open);
            if (!open) setError("");
          }
        }}
      >
        <DialogContent className="pf-dialog" dir={direction()}>
          <DialogHeader>
            <DialogTitle>{t("Добавить папку")}</DialogTitle>
            <DialogDescription>
              {t("Выберите папку на этой машине.")}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          {listing && (
            <FolderBrowser
              key={hostId + listing.path}
              hostId={hostId}
              path={listing.path}
              parent={listing.parent}
              directories={listing.directories}
              loading={busy}
              navigate={(path) => void browse(path)}
              refresh={() => void browse(listing.path)}
              onBusyChange={setBusy}
              onBack={() => {
                setPickerOpen(false);
                setError("");
              }}
              onChoose={(path) => void addFolder(path)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
