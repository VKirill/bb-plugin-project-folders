import { useCallback, useEffect, useRef, useState } from "react";
import { useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../components/ui/button";
import { Icon } from "../../../../components/ui/icon";
import { Input } from "../../../../components/ui/input";
import { errorText } from "../../../../error-text";
import { FolderBrowser } from "../../../../folder-browser";
import { direction, t, useLanguage } from "../../../../i18n";
import type { rpcContract } from "../../../../server";
import { SettingRow, SettingsGroup } from "../../../../settings-ui";
import { ProjectWorkingFoldersPane } from "../../working-folders";
import { VARIABLE_NAME_PATTERN, type ProjectSettings } from "../contract";

type Listing = {
  path: string;
  parent: string | null;
  directories: { name: string; path: string }[];
};

/** Where a picked folder goes: a new source, or a changed existing one. */
type BrowseTarget =
  | { kind: "add"; hostId: string }
  | { kind: "update"; sourceId: string; hostId: string };

/**
 * The project's own settings, drawn inside the plugin panel so the sidebar
 * tree stays put. Mirrors BB's project settings page: folders per device,
 * read-only thread defaults, project information, environment variables and
 * the danger zone.
 */
export function ProjectSettingsPage({ projectId }: { projectId: string }) {
  // The full contract: the page also browses host folders ("project_browse").
  const rpc = useRpc<typeof rpcContract>();
  const nav = useBbNavigate();
  useLanguage();
  const [data, setData] = useState<ProjectSettings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** The name being typed; null means "show whatever the project has now". */
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [browse, setBrowse] = useState<{
    target: BrowseTarget;
    path: string;
  } | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [wfHostId, setWfHostId] = useState<string | null>(null);
  const [variable, setVariable] = useState({ name: "", value: "", note: "" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState<"keep" | "archive">("keep");
  /** BB reuses the panel on subPath changes; stale replies must not land. */
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  /** Bumped per browse request so superseded listings are ignored. */
  const browseSeq = useRef(0);

  const load = useCallback(async () => {
    try {
      const next = await rpc.call("project_settings_get", { projectId });
      if (alive.current) {
        setData(next);
        setError("");
      }
    } catch (e) {
      if (alive.current) setError(errorText(e));
    }
  }, [projectId, rpc]);
  useEffect(() => {
    void load();
  }, [load]);
  // A rename or folder change made anywhere else lands here too.
  useRealtime("changed", () => void load());

  /** Runs a mutation and reloads; the result says whether it worked. */
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    if (!alive.current) return false;
    setBusy(true);
    setError("");
    try {
      await work();
      await load();
      return true;
    } catch (e) {
      if (alive.current) setError(errorText(e));
      return false;
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const machineName = (hostId: string) =>
    data?.machines.find((m) => m.id === hostId)?.name ?? hostId;
  const sourceOf = (hostId: string) =>
    data?.sources.find((s) => s.hostId === hostId) ?? null;

  const openBrowse = async (target: BrowseTarget, path: string) => {
    const seq = ++browseSeq.current;
    setBrowse({ target, path });
    // The old listing must not stay selectable while the new one loads.
    setListing(null);
    setError("");
    try {
      const next = await rpc.call("project_browse", {
        hostId: target.hostId,
        ...(path ? { path } : {}),
      });
      if (alive.current && seq === browseSeq.current) setListing(next);
    } catch (e) {
      if (alive.current && seq === browseSeq.current) setError(errorText(e));
    }
  };
  const refreshBrowse = (path: string) => {
    if (!browse) return;
    const seq = ++browseSeq.current;
    setListing(null);
    void rpc
      .call("project_browse", { hostId: browse.target.hostId, path })
      .then(
        (next) => {
          if (alive.current && seq === browseSeq.current) setListing(next);
        },
        (e) => {
          if (alive.current && seq === browseSeq.current)
            setError(errorText(e));
        },
      );
  };
  const chooseFolder = (picked: string) => {
    const target = browse?.target;
    browseSeq.current++;
    setBrowse(null);
    setListing(null);
    if (!target) return;
    void run(() =>
      target.kind === "add"
        ? rpc.call("project_settings_source_add", {
            projectId,
            hostId: target.hostId,
            path: picked,
          })
        : rpc.call("project_settings_source_update", {
            projectId,
            sourceId: target.sourceId,
            path: picked,
          }),
    );
  };

  const rename = async () => {
    const name = (nameDraft ?? "").trim();
    if (!name || name === data?.project.name) return;
    if (
      await run(() => rpc.call("project_settings_rename", { projectId, name }))
    )
      setNameDraft(null);
  };

  const removeSource = (sourceId: string) => {
    if (
      !confirm(
        t("Удалить папку проекта с устройства? Файлы на диске останутся."),
      )
    )
      return;
    void run(() =>
      rpc.call("project_settings_source_remove", { projectId, sourceId }),
    );
  };

  const variableName = variable.name.trim();
  const variableExists =
    data?.variables.some((item) => item.name === variableName) ?? false;

  /**
   * BB's set call replaces an existing value by name, so "add" refuses a
   * duplicate and replacement is a separate, explicit action.
   */
  const saveVariable = (replace: boolean) => {
    const name = variable.name.trim();
    const value = variable.value;
    const note = variable.note.trim();
    if (!name || !VARIABLE_NAME_PATTERN.test(name) || name.length > 128) {
      setError(
        t(
          "Неверное имя переменной. Используются заглавные буквы, цифры и подчёркивания.",
        ),
      );
      return;
    }
    if (!replace && data?.variables.some((item) => item.name === name)) {
      setError(t("Переменная с таким именем уже есть."));
      return;
    }
    setVariable({ name: "", value: "", note: "" });
    void run(() =>
      rpc.call("project_settings_variable_set", {
        projectId,
        name,
        value,
        note: note || null,
      }),
    );
  };

  const deleteProject = () => {
    if (!alive.current) return;
    setBusy(true);
    setError("");
    void rpc
      .call("project_delete", { projectId, files: deleteFiles })
      .then(() => {
        if (alive.current) void nav.toPluginPanel("folders");
      })
      .catch((e) => {
        if (alive.current) setError(errorText(e));
      })
      .finally(() => {
        if (alive.current) setBusy(false);
      });
  };

  const permissionLabel = (mode: string) =>
    ({
      "accept-edits": t("Принимать правки"),
      auto: t("Одобрять за меня"),
      full: t("Полный доступ"),
    })[mode] ?? mode;

  const workingSource =
    data?.sources.find((s) => s.hostId === wfHostId) ??
    data?.sources[0] ??
    null;
  const workingHost = workingSource?.hostId ?? null;
  const workingMachine = data?.machines.find((m) => m.id === workingHost);

  return (
    // The panel clips overflowing content. As a flex item, this root gets
    // its automatic minimum size zeroed by the overflow and shrinks to the
    // pane, so the page scrolls inside itself — the same layout the
    // management panel uses (.pf-panel).
    <div
      className="mx-auto w-full max-w-3xl space-y-6 overflow-y-auto p-4 md:p-6"
      dir={direction()}
    >
      <header className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("Назад")}
          onClick={() => nav.toPluginPanel("folders")}
        >
          <Icon name="ArrowLeft" />
        </Button>
        <h2 className="min-w-0 truncate text-lg font-semibold">
          {data?.project.name ?? t("Настройки проекта")}
        </h2>
      </header>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {!data && !error && (
        <p className="text-muted-foreground text-sm">{t("Загрузка…")}</p>
      )}

      {data && (
        <>
          <SettingsGroup title={t("Проект")}>
            <SettingRow label={t("Название проекта")}>
              <div className="flex items-center gap-2">
                <Input
                  value={nameDraft ?? data.project.name}
                  maxLength={120}
                  disabled={busy}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void rename();
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    busy ||
                    !nameDraft?.trim() ||
                    nameDraft.trim() === data.project.name
                  }
                  onClick={() => void rename()}
                >
                  {t("Сохранить")}
                </Button>
              </div>
            </SettingRow>
            <SettingRow label={t("Git-репозиторий")}>
              <span className="text-muted-foreground min-w-0 truncate font-mono text-xs">
                {data.project.gitRemoteUrl ?? t("Не определён")}
              </span>
            </SettingRow>
            <SettingRow label={t("Идентификатор проекта")}>
              <span className="text-muted-foreground font-mono text-xs">
                {data.project.id}
              </span>
            </SettingRow>
            <SettingRow label={t("Создан")}>
              <span className="text-muted-foreground text-sm">
                {new Date(data.project.createdAt).toLocaleDateString()}
              </span>
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup
            title={t("Папки")}
            hint={t(
              "Папки проекта на каждом устройстве. Чаты этого проекта работают в них.",
            )}
          >
            {!data.capabilities.folders && (
              <p className="text-muted-foreground text-sm">
                {t(
                  "Управление папками недоступно в этой версии BB. Пути показаны только для чтения.",
                )}
              </p>
            )}
            {data.machines.map((machine) => {
              const source = sourceOf(machine.id);
              return (
                <div className="pf-srow" key={machine.id}>
                  <div className="pf-srow-text">
                    <label>
                      {machine.name}
                      {!machine.connected && (
                        <span className="text-muted-foreground ml-2 text-xs">
                          {t("Не в сети")}
                        </span>
                      )}
                    </label>
                    <p className="min-w-0 truncate font-mono text-xs">
                      {source?.path ?? t("Не настроено")}
                      {source?.isDefault && (
                        <span className="ml-2">· {t("По умолчанию")}</span>
                      )}
                    </p>
                  </div>
                  <div className="pf-srow-control">
                    {data.capabilities.folders &&
                      (!source ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={
                            busy || !machine.connected || browse !== null
                          }
                          onClick={() =>
                            void openBrowse(
                              { kind: "add", hostId: machine.id },
                              "",
                            )
                          }
                        >
                          {t("Настроить")}
                        </Button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("Изменить путь")}
                            disabled={busy || browse !== null}
                            onClick={() =>
                              void openBrowse(
                                {
                                  kind: "update",
                                  sourceId: source.id,
                                  hostId: machine.id,
                                },
                                source.path,
                              )
                            }
                          >
                            <Icon name="FolderEdit" />
                          </Button>
                          {!source.isDefault && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("Сделать основным")}
                              disabled={busy}
                              onClick={() =>
                                void run(() =>
                                  rpc.call("project_settings_source_update", {
                                    projectId,
                                    sourceId: source.id,
                                    isDefault: true,
                                  }),
                                )
                              }
                            >
                              <Icon name="CircleCheck" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("Удалить")}
                            disabled={busy}
                            onClick={() => removeSource(source.id)}
                          >
                            <Icon name="Trash2" />
                          </Button>
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
            {browse && (
              <div className="border-border rounded-md border p-2">
                <FolderBrowser
                  key={browse.target.hostId + browse.path}
                  hostId={browse.target.hostId}
                  path={listing?.path ?? browse.path}
                  parent={
                    listing
                      ? listing.parent
                      : browse.path.replace(/\/[^/]*\/?$/, "") ||
                        (browse.path === "/" ? null : "/")
                  }
                  directories={listing?.directories ?? []}
                  loading={busy}
                  navigate={(path) => {
                    setBrowse((current) =>
                      current ? { ...current, path } : current,
                    );
                    refreshBrowse(path);
                  }}
                  refresh={() => refreshBrowse(browse.path)}
                  onBusyChange={setBusy}
                  onBack={() => {
                    browseSeq.current++;
                    setBrowse(null);
                    setListing(null);
                  }}
                  chooseDisabled={!listing}
                  onChoose={chooseFolder}
                />
              </div>
            )}
            {workingSource && workingHost && (
              <div className="pt-2">
                <label className="text-muted-foreground mb-1 block text-xs">
                  {t("Устройство")}
                </label>
                <select
                  className="border-input bg-background rounded-md border px-2 py-1 text-sm"
                  value={workingHost}
                  onChange={(e) => setWfHostId(e.target.value)}
                >
                  {data.sources.map((source) => (
                    <option key={source.hostId} value={source.hostId}>
                      {machineName(source.hostId)}
                    </option>
                  ))}
                </select>
                <ProjectWorkingFoldersPane
                  projectId={projectId}
                  hostId={workingHost}
                  projectPath={workingSource.path}
                  hasCopy={Boolean(workingSource)}
                  connected={workingMachine?.connected ?? false}
                  browseOnHost={(hostId, path) =>
                    rpc.call("project_browse", { hostId, path })
                  }
                />
              </div>
            )}
          </SettingsGroup>

          <SettingsGroup
            title={t("Настройки потока по умолчанию")}
            hint={t(
              "Значения, с которых начинаются новые чаты проекта. Задаются в самом чате.",
            )}
          >
            {!data.capabilities.defaults ? (
              <p className="text-muted-foreground text-sm">
                {t("Значения по умолчанию недоступны в этой версии BB.")}
              </p>
            ) : data.defaults === null ? (
              <p className="text-muted-foreground text-sm">
                {t(
                  "Ещё не было чатов в этом проекте. Настройки первого чата станут значениями по умолчанию.",
                )}
              </p>
            ) : (
              <>
                <SettingRow label={t("Провайдер")}>
                  <span className="text-muted-foreground text-sm">
                    {data.defaults.providerId}
                  </span>
                </SettingRow>
                <SettingRow label={t("Модель")}>
                  <span className="text-muted-foreground font-mono text-xs">
                    {data.defaults.model}
                  </span>
                </SettingRow>
                <SettingRow label={t("Режим разрешений")}>
                  <span className="text-muted-foreground text-sm">
                    {permissionLabel(data.defaults.permissionMode)}
                  </span>
                </SettingRow>
                <SettingRow label={t("Уровень рассуждений")}>
                  <span className="text-muted-foreground text-sm">
                    {data.defaults.reasoningLevel}
                  </span>
                </SettingRow>
                <SettingRow label={t("Уровень обслуживания")}>
                  <span className="text-muted-foreground text-sm">
                    {data.defaults.serviceTier}
                  </span>
                </SettingRow>
              </>
            )}
          </SettingsGroup>

          <SettingsGroup
            title={t("Переменные окружения")}
            hint={t("Переменные этого проекта видны агентам в его чатах.")}
          >
            {!data.capabilities.environment ? (
              <p className="text-muted-foreground text-sm">
                {t("Переменные окружения недоступны в этой версии BB.")}
              </p>
            ) : (
              <>
                {data.variables.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    {t("Переменные не добавлены.")}
                  </p>
                )}
                {data.variables.map((item) => (
                  <div className="pf-srow" key={item.name}>
                    <div className="pf-srow-text">
                      <label className="font-mono text-xs">{item.name}</label>
                      <p className="text-muted-foreground text-xs">
                        {item.note || t("Значение скрыто")}
                      </p>
                    </div>
                    <div className="pf-srow-control">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("Удалить")}
                        disabled={busy}
                        onClick={() =>
                          void run(() =>
                            rpc.call("project_settings_variable_remove", {
                              projectId,
                              name: item.name,
                            }),
                          )
                        }
                      >
                        <Icon name="Trash2" />
                      </Button>
                    </div>
                  </div>
                ))}
                <div className="flex flex-wrap items-end gap-2 pt-2">
                  <div className="min-w-32 flex-1">
                    <label className="text-muted-foreground mb-1 block text-xs">
                      {t("Имя переменной")}
                    </label>
                    <Input
                      value={variable.name}
                      placeholder="MY_VAR"
                      disabled={busy}
                      onChange={(e) =>
                        setVariable((v) => ({ ...v, name: e.target.value }))
                      }
                    />
                  </div>
                  <div className="min-w-32 flex-1">
                    <label className="text-muted-foreground mb-1 block text-xs">
                      {t("Значение")}
                    </label>
                    <Input
                      type="password"
                      value={variable.value}
                      disabled={busy}
                      onChange={(e) =>
                        setVariable((v) => ({ ...v, value: e.target.value }))
                      }
                    />
                  </div>
                  <div className="min-w-32 flex-1">
                    <label className="text-muted-foreground mb-1 block text-xs">
                      {t("Заметка")}
                    </label>
                    <Input
                      value={variable.note}
                      maxLength={1024}
                      disabled={busy}
                      onChange={(e) =>
                        setVariable((v) => ({ ...v, note: e.target.value }))
                      }
                    />
                  </div>
                  {variableExists ? (
                    <span
                      title={t(
                        "Переменная с таким именем уже есть: замените её значение.",
                      )}
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy || !variable.value}
                        onClick={() => saveVariable(true)}
                      >
                        {t("Заменить значение")}
                      </Button>
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy || !variable.name.trim() || !variable.value}
                      onClick={() => saveVariable(false)}
                    >
                      {t("Добавить переменную")}
                    </Button>
                  )}
                </div>
                {data.inheritedVariables.length > 0 && (
                  <div className="pt-2">
                    <p className="text-muted-foreground mb-1 text-xs">
                      {t("Наследуемые переменные")}
                    </p>
                    <p className="text-muted-foreground font-mono text-xs">
                      {data.inheritedVariables
                        .map((item) => item.name)
                        .join(", ")}
                    </p>
                  </div>
                )}
              </>
            )}
          </SettingsGroup>

          <SettingsGroup
            title={t("Опасная зона")}
            hint={t(
              "Удаление проекта удалит его и все чаты внутри, включая архивные. Папки на устройствах останутся на месте.",
            )}
          >
            {!confirmDelete ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                {t("Удалить проект")}
              </Button>
            ) : (
              <div className="space-y-2">
                <p className="text-sm">
                  {t("Удалить проект «{name}» и все его чаты?").replace(
                    "{name}",
                    data.project.name,
                  )}
                </p>
                <fieldset className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="delete-files"
                      checked={deleteFiles === "keep"}
                      onChange={() => setDeleteFiles("keep")}
                    />
                    {t("Не трогать файлы")}
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="delete-files"
                      checked={deleteFiles === "archive"}
                      onChange={() => setDeleteFiles("archive")}
                    />
                    {t("Перенести файлы в архив")}
                  </label>
                </fieldset>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={deleteProject}
                  >
                    {t("Удалить проект")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    {t("Отмена")}
                  </Button>
                </div>
              </div>
            )}
          </SettingsGroup>
        </>
      )}
    </div>
  );
}
