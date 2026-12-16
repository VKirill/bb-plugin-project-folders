import { useCallback, useEffect, useId, useRef, useState } from "react";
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
type BrowseTarget = { kind: "add" | "update"; hostId: string };
type BrowseState = {
  request: number;
  target: BrowseTarget;
  path: string;
  listing: Listing | null;
  loading: boolean;
};
const emptyVariable = { name: "", value: "", note: "" };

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
  const fieldId = useId();
  const mounted = useRef(false);
  const loadRequest = useRef(0);
  const browseRequest = useRef(0);
  const [data, setData] = useState<ProjectSettings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** The name being typed; null means "show whatever the project has now". */
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [browse, setBrowse] = useState<BrowseState | null>(null);
  const [wfHostId, setWfHostId] = useState<string | null>(null);
  const [variable, setVariable] = useState(emptyVariable);
  const [replacingVariable, setReplacingVariable] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState<"keep" | "archive">("keep");

  const load = useCallback(async () => {
    if (!mounted.current) return;
    const request = ++loadRequest.current;
    try {
      const result = await rpc.call("project_settings_get", { projectId });
      if (request === loadRequest.current) {
        setData(result);
        setError("");
      }
    } catch (e) {
      if (request === loadRequest.current) setError(errorText(e));
    }
  }, [projectId, rpc]);
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
      loadRequest.current++;
      browseRequest.current++;
    };
  }, [load]);
  // A rename or folder change made anywhere else lands here too.
  useRealtime("changed", () => void load());

  /** Runs a mutation and reloads; the result says whether it worked. */
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    if (!mounted.current) return false;
    setBusy(true);
    setError("");
    try {
      await work();
      await load();
      return mounted.current;
    } catch (e) {
      if (mounted.current) setError(errorText(e));
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const machineName = (hostId: string) =>
    data?.machines.find((m) => m.id === hostId)?.name ?? hostId;
  const sourceOf = (hostId: string) =>
    data?.sources.find((s) => s.hostId === hostId) ?? null;

  const openBrowse = async (target: BrowseTarget, path: string) => {
    if (!mounted.current) return;
    const request = ++browseRequest.current;
    const pending = { request, target, path, listing: null, loading: true };
    setBrowse(pending);
    setError("");
    try {
      const listing = await rpc.call("project_browse", {
        hostId: target.hostId,
        ...(path ? { path } : {}),
      });
      if (request === browseRequest.current) {
        setBrowse({ ...pending, path: listing.path, listing, loading: false });
      }
    } catch (e) {
      if (request === browseRequest.current) {
        setBrowse({ ...pending, loading: false });
        setError(errorText(e));
      }
    }
  };
  const closeBrowse = () => {
    browseRequest.current++;
    setBrowse(null);
  };
  const chooseFolder = (picked: string) => {
    if (!browse?.listing || browse.request !== browseRequest.current) return;
    closeBrowse();
    const { kind, hostId } = browse.target;
    void run(() =>
      rpc.call(kind === "add" ? "copy_add" : "copy_edit", {
        projectId,
        hostId,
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

  const removeSource = (hostId: string) => {
    if (
      !confirm(
        t("Удалить папку проекта с устройства? Файлы на диске останутся."),
      )
    )
      return;
    void run(() => rpc.call("copy_remove", { projectId, hostId }));
  };

  const resetVariable = () => {
    setVariable(emptyVariable);
    setReplacingVariable(false);
  };
  const saveVariable = async () => {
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
    if (
      await run(() =>
        rpc.call("project_settings_variable_set", {
          projectId,
          name,
          value,
          note: note || null,
          operation: replacingVariable ? "replace" : "add",
        }),
      )
    )
      resetVariable();
  };

  const deleteProject = () => {
    setBusy(true);
    setError("");
    void rpc
      .call("project_delete", { projectId, files: deleteFiles })
      .then(() => {
        if (mounted.current) nav.toPluginPanel("folders");
      })
      .catch((e) => {
        if (mounted.current) setError(errorText(e));
      })
      .finally(() => {
        if (mounted.current) setBusy(false);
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
    <div className="pf pf-panel space-y-6" dir={direction()}>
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
            <SettingRow
              label={t("Название проекта")}
              htmlFor={`${fieldId}-project-name`}
            >
              <div className="flex items-center gap-2">
                <Input
                  id={`${fieldId}-project-name`}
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
                                  rpc.call(
                                    "project_settings_source_set_default",
                                    {
                                      projectId,
                                      sourceId: source.id,
                                    },
                                  ),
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
                            onClick={() => removeSource(machine.id)}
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
                {browse.loading || browse.listing ? (
                  <FolderBrowser
                    key={browse.request}
                    hostId={browse.target.hostId}
                    path={browse.path}
                    parent={browse.listing?.parent ?? null}
                    directories={browse.listing?.directories ?? []}
                    loading={busy || browse.loading}
                    navigate={(path) => void openBrowse(browse.target, path)}
                    refresh={() => void openBrowse(browse.target, browse.path)}
                    onBusyChange={setBusy}
                    onBack={closeBrowse}
                    chooseDisabled={!browse.listing}
                    onChoose={chooseFolder}
                  />
                ) : (
                  <Button type="button" variant="outline" onClick={closeBrowse}>
                    {t("Назад")}
                  </Button>
                )}
              </div>
            )}
            {workingSource && workingHost && (
              <div className="pt-2">
                <label
                  htmlFor={`${fieldId}-working-device`}
                  className="text-muted-foreground mb-1 block text-xs"
                >
                  {t("Устройство")}
                </label>
                <select
                  id={`${fieldId}-working-device`}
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
                    <div className="pf-srow-control flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("Изменить")}: ${item.name}`}
                        disabled={busy}
                        onClick={() => {
                          setVariable({
                            name: item.name,
                            value: "",
                            note: item.note ?? "",
                          });
                          setReplacingVariable(true);
                        }}
                      >
                        <Icon name="Pencil" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("Удалить")}: ${item.name}`}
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
                    <label
                      htmlFor={`${fieldId}-variable-name`}
                      className="text-muted-foreground mb-1 block text-xs"
                    >
                      {t("Имя переменной")}
                    </label>
                    <Input
                      id={`${fieldId}-variable-name`}
                      value={variable.name}
                      placeholder="MY_VAR"
                      maxLength={128}
                      disabled={busy || replacingVariable}
                      onChange={(e) =>
                        setVariable((v) => ({ ...v, name: e.target.value }))
                      }
                    />
                  </div>
                  <div className="min-w-32 flex-1">
                    <label
                      htmlFor={`${fieldId}-variable-value`}
                      className="text-muted-foreground mb-1 block text-xs"
                    >
                      {t("Значение")}
                    </label>
                    <Input
                      id={`${fieldId}-variable-value`}
                      type="password"
                      maxLength={65536}
                      value={variable.value}
                      disabled={busy}
                      onChange={(e) =>
                        setVariable((v) => ({ ...v, value: e.target.value }))
                      }
                    />
                  </div>
                  <div className="min-w-32 flex-1">
                    <label
                      htmlFor={`${fieldId}-variable-note`}
                      className="text-muted-foreground mb-1 block text-xs"
                    >
                      {t("Заметка")}
                    </label>
                    <Input
                      id={`${fieldId}-variable-note`}
                      value={variable.note}
                      maxLength={1024}
                      disabled={busy}
                      onChange={(e) =>
                        setVariable((v) => ({ ...v, note: e.target.value }))
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy || !variable.name.trim() || !variable.value}
                    onClick={() => void saveVariable()}
                  >
                    {replacingVariable
                      ? t("Заменить значение")
                      : t("Добавить переменную")}
                  </Button>
                  {replacingVariable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={resetVariable}
                    >
                      {t("Отмена")}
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
