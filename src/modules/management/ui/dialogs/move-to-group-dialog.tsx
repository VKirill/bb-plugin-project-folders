import { useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../../../components/ui/dialog";
import { Icon } from "../../../../../components/ui/icon";
import { errorText } from "../../../../../error-text";
import { direction, t } from "../../../../../i18n";
import type { Folder, rpcContract } from "../../../../../server";
import { isGroupFolder, reparentTargets } from "../../../tree-data";

export function MoveToGroupDialog({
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

export default MoveToGroupDialog;
