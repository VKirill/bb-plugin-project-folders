import { useEffect, useState } from "react";
import { experimental_useSidebarThreads } from "@get-bb/plugin-sdk/app";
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
import { errorText } from "../../../../error-text";
import { t } from "../../../../i18n";
import {
  machineKey,
  resolveMachineStyle,
  type ChatSort,
  type ItemStyle,
} from "../../../../preferences";
import { usePrefs } from "../../../../prefs-store";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import { useMachineAutoIcons } from "../../machine-groups";
import { PreviewRow, StyleFields, sortLabel } from "./visual-controls";

/** Per-machine look, opened from the machine heading's ⋯ menu in the sidebar. */
export function MachineAppearanceDialog({
  target,
  onClose,
}: {
  target: { hostId: string; name: string } | null;
  onClose: () => void;
}) {
  const { prefs, items, saveItem } = usePrefs();
  const sidebarThreads = hasRuntimeMember("experimental_useSidebarThreads")
    ? experimental_useSidebarThreads().threads
    : [];
  const applyAutoIcon = useMachineAutoIcons(sidebarThreads);
  const key = target ? machineKey(target.hostId) : "";
  const [draft, setDraft] = useState<ItemStyle>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!target) return;
    setDraft(items[key] ?? {});
    setError("");
    // Reset draft only when another machine opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!target]);
  if (!target) return null;
  const inheritedItems = { ...items, [key]: {} };
  const inherited = applyAutoIcon(
    target.hostId,
    resolveMachineStyle({
      prefs,
      items: inheritedItems,
      hostId: target.hostId,
    }),
    prefs,
    inheritedItems,
  );
  const effectiveItems = { ...items, [key]: draft };
  const effective = applyAutoIcon(
    target.hostId,
    resolveMachineStyle({
      prefs,
      items: effectiveItems,
      hostId: target.hostId,
    }),
    prefs,
    effectiveItems,
  );
  const save = async (style: ItemStyle | null) => {
    setBusy(true);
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="pf-dialog pf pf-appearance-dialog">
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
        <label className="flex items-center gap-2 text-sm cursor-pointer mt-3">
          <input
            type="checkbox"
            checked={!!draft.cascade}
            onChange={(e) =>
              setDraft({ ...draft, cascade: e.target.checked || undefined })
            }
          />
          <span>
            {t(
              "Применять ко всем проектам этой машины, если у них нет своего оформления",
            )}
          </span>
        </label>
        <div className="pf-chat-settings">
          <label className="block text-sm">
            {t("Сортировка чатов")}
            <select
              className="block w-full border rounded-md bg-background p-2 mt-1"
              value={draft.sort ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  sort: (e.target.value || undefined) as ChatSort | undefined,
                })
              }
            >
              <option value="">
                {t("Как в общих настройках")} ({sortLabel(prefs.chatList.sort)})
              </option>
              <option value="activity">{t("По активности")}</option>
              <option value="title">{t("По алфавиту")}</option>
              <option value="created">{t("Сначала новые")}</option>
            </select>
          </label>
          <label className="block text-sm">
            {t("Чатов в каждом разделе")}
            <input
              className="block w-full border rounded-md bg-background p-2 mt-1"
              type="number"
              min={1}
              max={100}
              placeholder={String(prefs.chatList.limit)}
              value={draft.limit ?? ""}
              onChange={(e) => {
                const n = Number(e.target.value);
                setDraft({
                  ...draft,
                  limit:
                    e.target.value && Number.isInteger(n) && n >= 1 && n <= 100
                      ? n
                      : undefined,
                });
              }}
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={busy || !items[key]}
            onClick={() => void save(null)}
          >
            {t("Сбросить")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("Отмена")}
          </Button>
          <Button disabled={busy} onClick={() => void save(draft)}>
            {t("Сохранить")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Inline style editor for a machine card's "Стиль" tab on the management page. */
export function MachineStyleEditor({
  target,
}: {
  target: { hostId: string; name: string };
}) {
  const { prefs, items, saveItem } = usePrefs();
  const sidebarThreads = hasRuntimeMember("experimental_useSidebarThreads")
    ? experimental_useSidebarThreads().threads
    : [];
  const applyAutoIcon = useMachineAutoIcons(sidebarThreads);
  const key = machineKey(target.hostId);
  const [draft, setDraft] = useState<ItemStyle>(() => items[key] ?? {});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const storedJson = JSON.stringify(items[key] ?? {});

  useEffect(() => {
    setDraft(items[key] ?? {});
    setSaved(false);
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, storedJson]);

  const inheritedItems = { ...items, [key]: {} };
  const inherited = applyAutoIcon(
    target.hostId,
    resolveMachineStyle({
      prefs,
      items: inheritedItems,
      hostId: target.hostId,
    }),
    prefs,
    inheritedItems,
  );
  const effectiveItems = { ...items, [key]: draft };
  const effective = applyAutoIcon(
    target.hostId,
    resolveMachineStyle({
      prefs,
      items: effectiveItems,
      hostId: target.hostId,
    }),
    prefs,
    effectiveItems,
  );
  const dirty = JSON.stringify(draft) !== storedJson;

  const save = async (style: ItemStyle | null) => {
    setBusy(true);
    setError("");
    try {
      await saveItem(key, style);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pf-agents-editor">
      <PreviewRow name={target.name} look={effective} depth={0} />
      <StyleFields
        inherit
        value={draft}
        effective={inherited}
        onChange={(next) => {
          setDraft({ ...draft, ...next });
          setSaved(false);
        }}
      />
      <label className="flex items-center gap-2 text-sm cursor-pointer mt-3">
        <input
          type="checkbox"
          checked={!!draft.cascade}
          onChange={(e) => {
            setDraft({ ...draft, cascade: e.target.checked || undefined });
            setSaved(false);
          }}
        />
        <span>
          {t(
            "Применять ко всем проектам этой машины, если у них нет своего оформления",
          )}
        </span>
      </label>
      <div className="pf-chat-settings">
        <label className="block text-sm">
          {t("Сортировка чатов")}
          <select
            className="block w-full border rounded-md bg-background p-2 mt-1"
            value={draft.sort ?? ""}
            onChange={(e) => {
              setDraft({
                ...draft,
                sort: (e.target.value || undefined) as ChatSort | undefined,
              });
              setSaved(false);
            }}
          >
            <option value="">
              {t("Как в общих настройках")} ({sortLabel(prefs.chatList.sort)})
            </option>
            <option value="activity">{t("По активности")}</option>
            <option value="title">{t("По алфавиту")}</option>
            <option value="created">{t("Сначала новые")}</option>
          </select>
        </label>
        <label className="block text-sm">
          {t("Чатов в каждом разделе")}
          <input
            className="block w-full border rounded-md bg-background p-2 mt-1"
            type="number"
            min={1}
            max={100}
            placeholder={String(prefs.chatList.limit)}
            value={draft.limit ?? ""}
            onChange={(e) => {
              const n = Number(e.target.value);
              setDraft({
                ...draft,
                limit:
                  e.target.value && Number.isInteger(n) && n >= 1 && n <= 100
                    ? n
                    : undefined,
              });
              setSaved(false);
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="pf-agents-actions">
        <Button disabled={busy || !dirty} onClick={() => void save(draft)}>
          <Icon name={saved && !dirty ? "CircleCheck" : "Settings"} />
          {saved && !dirty ? t("Сохранено") : t("Сохранить")}
        </Button>
        <Button
          variant="outline"
          disabled={busy || !items[key]}
          onClick={() => void save(null)}
        >
          {t("Сбросить")}
        </Button>
      </div>
    </div>
  );
}