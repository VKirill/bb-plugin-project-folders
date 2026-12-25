import { groupOptions } from "../models/hierarchy";
import { useEffect, useState } from "react";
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
import { Icon } from "../../../../components/ui/icon";
import { Input } from "../../../../components/ui/input";
import { errorText } from "../../../../error-text";
import { direction, t, useLanguage } from "../../../../i18n";
import {
  GROUP_ICON,
  projectGroupKey,
  type ItemStyle,
} from "../../../../preferences";
import { usePrefs } from "../../../../prefs-store";
import type { rpcContract } from "../../../../server";
import { PreviewRow, StyleFields } from "../../machine-appearance";
import type { ProjectGroup } from "../contract";
import { resolveProjectGroupStyle } from "../models/grouping";

export type ProjectGroupFormTarget =
  | { readonly mode: "create"; parentId?: string }
  | { readonly mode: "rename"; readonly group: ProjectGroup };

export function ProjectGroupFormDialog({
  target,
  groups = [],
  onClose,
  onSaved,
}: {
  readonly groups?: readonly ProjectGroup[];
  readonly target: ProjectGroupFormTarget | null;
  readonly onClose: () => void;
  readonly onSaved: (created?: ProjectGroup) => void;
}) {
  useLanguage();
  const rpc = useRpc<typeof rpcContract>();
  const [parent, setParent] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setParent(
      (target.mode === "rename" ? target.group.parentId : target.parentId) ??
        "",
    );
    setName(target.mode === "rename" ? target.group.name : "");
    setError("");
  }, [target]);

  if (!target) return null;

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    try {
      if (target.mode === "create") {
        const created = await rpc.call("project_group_create", {
          name: trimmed,
          ...(parent ? { parentId: parent } : {}),
        });
        onSaved(created);
      } else {
        await rpc.call("project_group_rename", {
          groupId: target.group.id,
          ...(parent !== (target.group.parentId ?? "")
            ? { parentId: parent || null }
            : {}),
          name: trimmed,
        });
        onSaved();
      }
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
          <DialogTitle>
            {target.mode === "create"
              ? t("Новая группа проектов")
              : t("Переименовать группу проектов")}
          </DialogTitle>
          <DialogDescription>
            {t("Группы объединяют проекты и другие группы без создания папок на диске.")}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="pf-field">
            {t("Название группы")}
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("Например: Работа, Клиенты, Личное")}
              maxLength={120}
              required
              autoFocus
              disabled={busy}
            />
          </label>
          <label className="pf-field">
            {t("Родительская группа")}
            <select
              className="bg-background border rounded p-2"
              value={parent}
              disabled={busy}
              onChange={(e) => setParent(e.target.value)}
            >
              <option value="">{t("Без группы (верхний уровень)")}</option>
              {groupOptions(
                groups,
                target.mode === "rename" ? target.group.id : undefined,
              ).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              {t("Отмена")}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy
                ? t("Сохраняю…")
                : target.mode === "create"
                  ? t("Создать")
                  : t("Сохранить")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AssignProjectGroupDialog({
  project,
  groups,
  currentGroupId,
  onClose,
  onSaved,
}: {
  readonly project: { readonly id: string; readonly name: string } | null;
  readonly groups: readonly ProjectGroup[];
  readonly currentGroupId: string | null;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  useLanguage();
  const rpc = useRpc<typeof rpcContract>();
  const [choice, setChoice] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!project) return;
    setChoice(currentGroupId);
    setCreatingNew(groups.length === 0);
    setNewName("");
    setError("");
  }, [project, currentGroupId, groups.length]);

  if (!project) return null;

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      let targetGroupId = choice;
      if (creatingNew) {
        const trimmed = newName.trim();
        if (!trimmed) {
          setBusy(false);
          return;
        }
        const created = await rpc.call("project_group_create", {
          name: trimmed,
        });
        targetGroupId = created.id;
      }
      await rpc.call("project_group_assign", {
        projectId: project.id,
        groupId: targetGroupId,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = creatingNew ? Boolean(newName.trim()) : true;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>{t("Переместить в группу проектов")}</DialogTitle>
          <DialogDescription>{project.name}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {t(
            "Меняется только расположение проекта в списке: папки и чаты на диске не затрагиваются.",
          )}
        </p>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="pf-reparent-list" role="radiogroup">
            <label className="pf-reparent-option">
              <input
                type="radio"
                name="pf-project-group"
                checked={!creatingNew && choice === null}
                onChange={() => {
                  setCreatingNew(false);
                  setChoice(null);
                }}
                disabled={busy}
              />
              <Icon name="Folder" aria-hidden="true" />
              <span>{t("Без группы (верхний уровень)")}</span>
            </label>
            {groupOptions(groups).map((group) => (
              <label key={group.id} className="pf-reparent-option">
                <input
                  type="radio"
                  name="pf-project-group"
                  checked={!creatingNew && choice === group.id}
                  onChange={() => {
                    setCreatingNew(false);
                    setChoice(group.id);
                  }}
                  disabled={busy}
                />
                <Icon name="Layers" aria-hidden="true" />
                <span>{group.name}</span>
              </label>
            ))}
            <label className="pf-reparent-option">
              <input
                type="radio"
                name="pf-project-group"
                checked={creatingNew}
                onChange={() => setCreatingNew(true)}
                disabled={busy}
              />
              <Icon name="FolderPlus" aria-hidden="true" />
              <span>{t("Создать новую группу…")}</span>
            </label>
          </div>
          {creatingNew && (
            <label className="pf-field mt-2">
              {t("Название группы")}
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("Например: Работа, Клиенты, Личное")}
                maxLength={120}
                autoFocus
                disabled={busy}
              />
            </label>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              {t("Отмена")}
            </Button>
            <Button type="submit" disabled={busy || !canSubmit}>
              {busy ? t("Сохраняю…") : t("Сохранить")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProjectGroupAppearanceDialog({
  target,
  onClose,
}: {
  readonly target: { readonly id: string; readonly name: string } | null;
  readonly onClose: () => void;
}) {
  useLanguage();
  const { items, saveItem } = usePrefs();
  const key = target ? projectGroupKey(target.id) : "";
  const [draft, setDraft] = useState<ItemStyle>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setDraft(items[key] ?? {});
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!target]);

  if (!target) return null;

  const inherited = {
    icon: GROUP_ICON,
    color: undefined,
    fill: "none" as const,
  };
  const effective = resolveProjectGroupStyle(target.id, {
    ...items,
    [key]: draft,
  });

  const save = async (style: ItemStyle | null) => {
    setBusy(true);
    setError("");
    try {
      await saveItem(key, style);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        className="pf-dialog pf pf-appearance-dialog"
        dir={direction()}
      >
        <DialogHeader>
          <DialogTitle>{t("Оформление")}</DialogTitle>
          <DialogDescription>{target.name}</DialogDescription>
        </DialogHeader>
        <PreviewRow name={target.name} look={effective} depth={0} />
        <StyleFields
          inherit
          value={draft}
          effective={inherited}
          onChange={(next) => setDraft({ ...draft, ...next })}
        />
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={busy || !items[key]}
            onClick={() => void save(null)}
          >
            {t("Сбросить")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            {t("Отмена")}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void save(draft)}
          >
            {t("Сохранить")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
