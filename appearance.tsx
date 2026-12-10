import { useEffect, useRef, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { t } from "./i18n";
import { Button } from "./components/ui/button";
import { Icon } from "./components/ui/icon";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { usePrefs } from "./prefs-store";
import { SettingRow, SettingsGroup, Switch } from "./settings-ui";
import type { rpcContract } from "./server";
import {
  ALL_LEVELS,
  LEVELS,
  MACHINE_PRESETS,
  PRESETS,
  exportPayload,
  folderKey,
  isEmptyItem,
  parseImport,
  presetAppearance,
  projectKey,
  resolveMachineStyle,
  resolveStyle,
  type AppearanceLevelKey,
  type ChatSort,
  type ItemStyle,
  type Preset,
} from "./preferences";
import { errorText } from "./error-text";
import {
  Glyph,
  PreviewRow,
  StyleFields,
  sortLabel,
} from "./src/modules/machine-appearance";

export {
  Glyph,
  ICON_GROUPS,
  IconPicker,
  MachineAppearanceDialog,
  MachineStyleEditor,
  firstEmoji,
  folderIcon,
  rowDecoration,
} from "./src/modules/machine-appearance";

type TreeFolder = {
  id: string;
  parentId: string | null;
  projectId: string;
  kind?: string;
};
/** Effective look of a project root or a section for rendering. */
export function useFolderLook(folders: readonly TreeFolder[]) {
  const { prefs, items } = usePrefs();
  return {
    prefs,
    look: (projectId: string, folder: TreeFolder | null, hostId?: string) =>
      resolveStyle({ prefs, items, folders, projectId, folder, hostId }),
    machineLook: (hostId: string) =>
      resolveMachineStyle({ prefs, items, hostId }),
  };
}

const levelTitle = (level: AppearanceLevelKey) =>
  ({
    machine: t("Машины"),
    project: t("Проекты"),
    level1: t("Разделы 1 уровня"),
    level2: t("Разделы 2 уровня"),
    level3: t("Разделы 3 уровня и глубже"),
  })[level];
const presetTitle = (preset: Preset) =>
  ({
    standard: t("Стандарт"),
    mono: t("Монохром"),
    levels: t("По уровням"),
    projects: t("По проектам"),
    machines: t("По машинам"),
  })[preset];

const sameLook = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function AppearanceSettings() {
  const { prefs, items, savePrefs } = usePrefs();
  const byMachine = prefs.view.groupByMachine;
  const visibleLevels: readonly AppearanceLevelKey[] = byMachine
    ? ALL_LEVELS
    : LEVELS;
  const visiblePresets: readonly Preset[] = byMachine
    ? MACHINE_PRESETS
    : PRESETS;
  const [selectedLevel, setLevel] = useState<AppearanceLevelKey>("project");
  const level: AppearanceLevelKey =
    !byMachine && selectedLevel === "machine" ? "project" : selectedLevel;
  const [error, setError] = useState("");
  const save = (appearance: typeof prefs.appearance) =>
    savePrefs({ ...prefs, appearance }).then(
      () => setError(""),
      (e) => setError(errorText(e)),
    );
  const sampleFolders = [
    { id: "s1", parentId: null, projectId: "sample" },
    { id: "s2", parentId: "s1", projectId: "sample" },
    { id: "s3", parentId: "s2", projectId: "sample" },
  ];
  const sampleFor = (appearance: typeof prefs.appearance) => {
    const p = { ...prefs, appearance };
    const hostId = byMachine ? "sample-host" : undefined;
    const rows = [null, ...sampleFolders].map((folder) =>
      resolveStyle({
        prefs: p,
        items: {},
        folders: sampleFolders,
        projectId: "sample",
        folder,
        hostId,
      }),
    );
    return byMachine
      ? [resolveMachineStyle({ prefs: p, items: {}, hostId: "sample-host" }), ...rows]
      : rows;
  };
  const current = sampleFor(prefs.appearance);
  const names = byMachine
    ? [
        t("Машина"),
        t("Проект"),
        t("Раздел"),
        t("Подраздел"),
        t("Раздел 3 уровня"),
      ]
    : [
        t("Проект"),
        t("Раздел"),
        t("Подраздел"),
        t("Раздел 3 уровня"),
      ];
  const custom = Object.keys(items).filter((k) => {
    const { sort, limit, cascade, ...look } = items[k]!;
    return !isEmptyItem(look);
  }).length;
  const levelShort: Record<AppearanceLevelKey, string> = {
    machine: t("Машины"),
    project: t("Проекты"),
    level1: t("1 уровень"),
    level2: t("2 уровень"),
    level3: t("3+ уровень"),
  };
  const colorChoices = byMachine
    ? ([
        ["level", t("По уровню"), t("У каждого уровня свой цвет")],
        ["project", t("По проекту"), t("Разделы берут цвет своего проекта")],
        [
          "machine",
          t("По машине"),
          t("Проекты и разделы берут цвет своей машины"),
        ],
      ] as const)
    : ([
        ["level", t("По уровню"), t("У каждого уровня свой цвет")],
        ["project", t("По проекту"), t("Разделы берут цвет своего проекта")],
      ] as const);
  const levelStyle = prefs.appearance.levels[level];
  return (
    <div className="pf-appearance">
      <SettingsGroup
        title={t("Готовые стили")}
        hint={t(
          "Меняют оформление всех уровней сразу; дальше его можно донастроить.",
        )}
      >
        <div className="pf-preset-grid">
          {visiblePresets.map((p) => {
            const look = presetAppearance(p);
            const active = sameLook(look, prefs.appearance);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                className={"pf-preset" + (active ? " pf-selected" : "")}
                onClick={() => void save(look)}
              >
                <span className="pf-preset-sample" aria-hidden="true">
                  {sampleFor(look)
                    .slice(0, 3)
                    .map((s, i) => (
                      <PreviewRow key={i} name="" look={s} depth={i} />
                    ))}
                </span>
                {active && (
                  <span className="pf-preset-check" aria-hidden="true">
                    <Icon name="Check" />
                  </span>
                )}
                <span className="pf-preset-name">{presetTitle(p)}</span>
              </button>
            );
          })}
        </div>
      </SettingsGroup>
      <SettingsGroup title={t("Цвет определяется")}>
        <div className="pf-choice-grid" role="radiogroup">
          {colorChoices.map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={prefs.appearance.colorBy === value}
              className={
                "pf-choice" +
                (prefs.appearance.colorBy === value ? " pf-selected" : "")
              }
              onClick={() => void save({ ...prefs.appearance, colorBy: value })}
            >
              <span className="pf-choice-dot" />
              <span className="pf-choice-text">
                <strong>{label}</strong>
                <span>{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </SettingsGroup>
      <SettingsGroup
        title={t("Уровни")}
        hint={t("Выберите уровень и настройте его иконку, цвет и заливку.")}
      >
        <div className="pf-tabs pf-level-tabs" role="tablist">
          {visibleLevels.map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={level === l}
              className={"pf-tab" + (level === l ? " pf-selected" : "")}
              onClick={() => setLevel(l)}
            >
              <Glyph {...current[visibleLevels.indexOf(l)]!} />
              {levelShort[l]}
            </button>
          ))}
        </div>
        <div className="pf-appearance-grid">
          <div role="tabpanel" aria-label={levelTitle(level)}>
            <StyleFields
              key={level}
              inherit={false}
              value={levelStyle}
              effective={{
                icon:
                  levelStyle.icon ??
                  (level === "machine" ? "icon:Zap" : "icon:Folder"),
                color: levelStyle.color,
                fill: levelStyle.fill ?? "none",
              }}
              onChange={(next) =>
                void save({
                  ...prefs.appearance,
                  levels: { ...prefs.appearance.levels, [level]: next },
                })
              }
            />
            {prefs.appearance.colorBy === "project" &&
              level !== "project" &&
              level !== "machine" && (
                <p className="pf-sgroup-hint mt-2">
                  {t("Цвет берётся у проекта; здесь он не применяется.")}
                </p>
              )}
            {prefs.appearance.colorBy === "machine" && level !== "machine" && (
              <p className="pf-sgroup-hint mt-2">
                {t("Цвет берётся у машины; здесь он не применяется.")}
              </p>
            )}
          </div>
          <aside className="pf-preview" aria-label={t("Предпросмотр")}>
            <div className="pf-preview-title">{t("Предпросмотр")}</div>
            {current.map((s, i) => (
              <div
                key={i}
                className={
                  "pf-preview-slot" +
                  (visibleLevels.indexOf(level) === i ? " pf-selected" : "")
                }
              >
                <PreviewRow name={names[i]!} look={s} depth={i} />
              </div>
            ))}
          </aside>
        </div>
      </SettingsGroup>
      <SettingsGroup
        title={t("Отдельное оформление")}
        hint={t(
          "Любой проект или раздел можно оформить отдельно: пункт «Оформление» в его меню ⋯.",
        )}
        actions={
          custom > 0 ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (
                  !confirm(
                    t(
                      "Сбросить оформление всех проектов и разделов к настройкам уровней?",
                    ),
                  )
                )
                  return;
                const next: typeof items = {};
                for (const [k, v] of Object.entries(items)) {
                  const kept = { sort: v.sort, limit: v.limit };
                  if (!isEmptyItem(kept)) next[k] = kept;
                }
                savePrefs(prefs, next).catch((e) => setError(errorText(e)));
              }}
            >
              {t("Сбросить все")}
            </Button>
          ) : undefined
        }
      >
        <p className="text-sm">
          {t("Оформлено отдельно")}: {custom}
        </p>
      </SettingsGroup>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function TransferSettings() {
  const { prefs, items, loaded, savePrefs } = usePrefs();
  const rpc = useRpc<typeof rpcContract>();
  const [withItems, setWithItems] = useState(true);
  const [merge, setMerge] = useState(false);
  const [message, setMessage] = useState("");
  const [fullMessage, setFullMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const fullFileRef = useRef<HTMLInputElement>(null);
  const exportJson = () => {
    const blob = new Blob(
      [JSON.stringify(exportPayload(prefs, items), null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "project-folders-settings.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const exportEverything = async () => {
    try {
      const payload = await rpc.call("backup_export", null);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "project-folders-backup.json";
      a.click();
      URL.revokeObjectURL(url);
      setFullMessage("");
    } catch (err) {
      setFullMessage(errorText(err));
    }
  };
  return (
    <>
      <SettingsGroup
        title={t("Экспорт")}
        hint={t(
          "Файл содержит настройки списка, оформление уровней и оформление отдельных проектов и разделов. Правила AGENTS.md в него не входят.",
        )}
        actions={
          <Button size="sm" variant="outline" onClick={exportJson}>
            <Icon name="Download" />
            {t("Экспортировать")}
          </Button>
        }
      >
        {null}
      </SettingsGroup>
      <SettingsGroup
        title={t("Импорт")}
        actions={
          <Button
            size="sm"
            variant="outline"
            disabled={!loaded}
            onClick={() => fileRef.current?.click()}
          >
            <Icon name="FolderExport" />
            {t("Импортировать…")}
          </Button>
        }
      >
        <SettingRow
          label={t(
            "При импорте заменить и оформление отдельных проектов и разделов",
          )}
          htmlFor="pf-set-import-items"
        >
          <Switch
            id="pf-set-import-items"
            label={t(
              "При импорте заменить и оформление отдельных проектов и разделов",
            )}
            checked={withItems}
            onChange={setWithItems}
          />
        </SettingRow>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const data = parseImport(await file.text(), prefs.projects.repoHosts);
              await savePrefs(data.prefs, withItems ? data.items : undefined);
              setMessage(t("Настройки импортированы."));
            } catch (err) {
              setMessage(errorText(err));
            }
          }}
        />
        {message && (
          <p className="text-sm" role="status">
            {message}
          </p>
        )}
      </SettingsGroup>
      <SettingsGroup
        title={t("Экспорт всего")}
        hint={t(
          "Полный файл содержит разделы, правила, архивы, оформление и настройки. Очереди экспорта чатов и незавершённые переносы в него не входят.",
        )}
        actions={
          <Button size="sm" variant="outline" onClick={() => void exportEverything()}>
            <Icon name="Download" />
            {t("Экспортировать всё")}
          </Button>
        }
      >
        {null}
      </SettingsGroup>
      <SettingsGroup
        title={t("Импорт всего")}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => fullFileRef.current?.click()}
          >
            <Icon name="FolderExport" />
            {t("Импортировать всё…")}
          </Button>
        }
      >
        <SettingRow
          label={t("При импорте объединить с уже существующими записями")}
          htmlFor="pf-set-import-merge"
        >
          <Switch
            id="pf-set-import-merge"
            label={t("При импорте объединить с уже существующими записями")}
            checked={merge}
            onChange={setMerge}
          />
        </SettingRow>
        <input
          ref={fullFileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (
              !merge &&
              !confirm(
                t(
                  "Заменить все данные плагина содержимым файла? Текущие разделы, правила и архивы будут удалены.",
                ),
              )
            )
              return;
            try {
              const backup = JSON.parse(await file.text());
              await rpc.call("backup_import", {
                backup,
                mode: merge ? "merge" : "replace",
              });
              setFullMessage(t("Все данные импортированы."));
            } catch (err) {
              setFullMessage(errorText(err));
            }
          }}
        />
        {fullMessage && (
          <p className="text-sm" role="status">
            {fullMessage}
          </p>
        )}
      </SettingsGroup>
    </>
  );
}

/** Per project or section look, opened from its ⋯ menu. */
export function AppearanceDialog({
  target,
  folders,
  onClose,
}: {
  target: { projectId: string; folder: TreeFolder | null; name: string } | null;
  folders: readonly TreeFolder[];
  onClose: () => void;
}) {
  const { prefs, items, saveItem } = usePrefs();
  const key = target
    ? target.folder
      ? folderKey(target.folder.id)
      : projectKey(target.projectId)
    : "";
  const [draft, setDraft] = useState<ItemStyle>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!target) return;
    setDraft(items[key] ?? {});
    setError("");
    // Reset the draft only when another item opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!target]);
  if (!target) return null;
  const inherited = resolveStyle({
    prefs,
    items: { ...items, [key]: {} },
    folders,
    projectId: target.projectId,
    folder: target.folder,
  });
  const effective = resolveStyle({
    prefs,
    items: { ...items, [key]: { ...draft, cascade: draft.cascade } },
    folders,
    projectId: target.projectId,
    folder: target.folder,
  });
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
              "Применять ко всем вложенным разделам, если у них нет своего оформления",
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
                {t("Как в общих настройках")} ({sortLabel(inherited.sort)})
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
              placeholder={String(inherited.limit)}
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

/** Inline style editor for the project/section/group details "Стиль" tab. */
export function ItemStyleEditor({
  target,
  folders,
}: {
  target: { projectId: string; folder: TreeFolder | null; name: string };
  folders: readonly TreeFolder[];
}) {
  const { prefs, items, saveItem } = usePrefs();
  const key = target.folder
    ? folderKey(target.folder.id)
    : projectKey(target.projectId);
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

  const inherited = resolveStyle({
    prefs,
    items: { ...items, [key]: {} },
    folders,
    projectId: target.projectId,
    folder: target.folder,
  });
  const effective = resolveStyle({
    prefs,
    items: { ...items, [key]: { ...draft, cascade: draft.cascade } },
    folders,
    projectId: target.projectId,
    folder: target.folder,
  });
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
            "Применять ко всем вложенным разделам, если у них нет своего оформления",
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
              {t("Как в общих настройках")} ({sortLabel(inherited.sort)})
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
            placeholder={String(inherited.limit)}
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
