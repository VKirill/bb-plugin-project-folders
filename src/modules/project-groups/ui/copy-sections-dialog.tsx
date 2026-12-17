import { useMemo, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { errorText } from "../../../../error-text";
import { direction, t, useLanguage } from "../../../../i18n";
import type { rpcContract } from "../../../../server";
import { buildFolderBreadcrumb } from "../../bb-sections/models/mirror-plan";
import type { Folder } from "../../tree-data/contract";
import {
  copySections,
  sectionBranches,
  sectionSources,
  type CopyTarget,
} from "../models/copy-sections";

export default function CopySectionsDialog({
  target,
  roots,
  folders,
  onClose,
  onCopied,
  refresh,
}: {
  target: CopyTarget;
  roots: readonly Folder[];
  folders: readonly Folder[];
  onClose: () => void;
  onCopied: (count: number) => void;
  refresh: () => void;
}) {
  useLanguage();
  const rpc = useRpc<typeof rpcContract>();
  const sources = useMemo(
    () => sectionSources(roots, folders, target),
    [roots, folders, target],
  );
  const [sourceId, setSourceId] = useState("");
  const [excluded, setExcluded] = useState(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const source =
    sources.find((s) => (s.parentId ?? s.projectId) === sourceId) ?? sources[0];
  const branches = source ? sectionBranches(source, folders) : [];
  const selected = branches.filter(({ folder }) => !excluded.has(folder.id));
  const destination = target.root
    ? target.folder.name
    : [
        roots.find((r) => r.projectId === target.folder.projectId)?.name,
        buildFolderBreadcrumb(target.folder.id, folders),
      ]
        .filter(Boolean)
        .join(" / ");

  const submit = async () => {
    if (busy || !selected.length) return;
    setBusy(true);
    setError("");
    try {
      // Read the current destination again so retries reuse already created groups.
      const current = await rpc.call("list", null);
      const count = await copySections(
        target,
        selected,
        current.folders,
        (input) => rpc.call("group_create", input),
      );
      onCopied(count);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      refresh();
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>
            {t("Скопировать разделы в «{name}»").replace("{name}", destination)}
          </DialogTitle>
          <DialogDescription>
            {t(
              "Копируется только структура в виде групп без папок. Чаты, файлы и настройки останутся на месте. Совпадающие группы объединятся.",
            )}
          </DialogDescription>
        </DialogHeader>
        {source ? (
          <>
            <label className="grid gap-2 text-sm">
              {t("Скопировать разделы из…")}
              <select
                className="pf-select w-full min-w-0"
                value={source.parentId ?? source.projectId}
                disabled={busy}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setExcluded(new Set());
                  setError("");
                }}
              >
                {sources.map((s) => {
                  const id = s.parentId ?? s.projectId;
                  return (
                    <option key={id} value={id}>
                      {s.label}
                    </option>
                  );
                })}
              </select>
            </label>
            <div className="pf-reparent-list">
              {branches.map(({ folder, children }) => (
                <label key={folder.id} className="pf-reparent-option">
                  <input
                    type="checkbox"
                    checked={!excluded.has(folder.id)}
                    disabled={busy}
                    onChange={() => {
                      const next = new Set(excluded);
                      if (next.has(folder.id)) next.delete(folder.id);
                      else next.add(folder.id);
                      setExcluded(next);
                    }}
                  />
                  <span className="min-w-0 break-words">
                    {folder.name}
                    {!!children.length && (
                      <span className="block text-xs text-muted-foreground">
                        {children.map((c) => c.folder.name).join(", ")}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm">{t("Нет разделов для копирования")}</p>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("Отмена")}
          </Button>
          <Button
            disabled={busy || !selected.length}
            onClick={() => void submit()}
          >
            {t("Скопировать")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
