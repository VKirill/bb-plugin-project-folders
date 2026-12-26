import { useCallback, useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Help, RuleFields, type RuleDraft } from "../../../../../agents-apply";
import { Button } from "../../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../../components/ui/icon";
import { Input } from "../../../../../components/ui/input";
import { errorText } from "../../../../../error-text";
import { clientUserError } from "../../../../../user-error-parse";
import { FolderBrowser, type FolderListing } from "../../../../../folder-browser";
import { folderPrefix, isWindowsPath, pathBasename } from "../../../../shared/paths";
import { direction, t } from "../../../../../i18n";
import type { Archive } from "../../../../../archive";
import type { Folder, rpcContract } from "../../../../../server";
import { isGroupFolder, type Modal } from "../../../tree-data";

export function FolderDialog({
  modal,
  onClose,
  onCreated,
}: {
  modal: Modal | null;
  onClose: () => void;
  onCreated: (created?: Folder) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [hostId, setHostId] = useState("");
  const [locations, setLocations] = useState<
    {
      hostId: string;
      name: string;
      path: string | null;
      available: boolean;
      reason: string | null;
    }[]
  >([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const selectedLocation = locations.find((l) => l.hostId === hostId);
  const folderPath =
    modal?.action === "create"
      ? (selectedLocation?.path ?? modal.folder.path)
      : modal?.folder.path;
  const [matches, setMatches] = useState<Archive[]>([]);
  const [name, setName] = useState("");
  const [relative, setRelative] = useState("");
  const [picked, setPicked] = useState(false);
  /** The absolute folder open in the picker; null while the form is shown. */
  const [browse, setBrowse] = useState<string | null>(null);
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [content, setContent] = useState("");
  const [claude, setClaude] = useState<string | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [dialogRules, setDialogRules] = useState<RuleDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [projectFiles, setProjectFiles] = useState<"keep" | "archive">("keep");
  const [sectionMode, setSectionMode] = useState<
    "archive" | "unbind" | "purge"
  >("unbind");
  /** Rules tabs: which device's copy of the project root is being edited. */
  const [rulesHost, setRulesHost] = useState<string | null>(null);
  const [machines, setMachines] = useState<
    { id: string; name: string; connected: boolean }[]
  >([]);
  const ruleCopies =
    modal?.action === "rules" && !modal.target.folderId
      ? (modal.copies ?? [modal.folder])
      : null;
  const machineName = (id: string) =>
    machines.find((m) => m.id === id)?.name ?? id;
  useEffect(() => {
    setHostId(modal?.folder.hostId ?? "");
    setLocations([]);
    setLocationsLoading(modal?.action === "create");
    let live = true;
    if (modal?.action === "rules" && !modal.target.folderId)
      rpc.call("machines").then(
        (r) => live && setMachines(r.machines),
        () => {},
      );
    if (modal?.action === "create")
      rpc.call("locations", modal.target).then(
        (r) => {
          if (live) {
            setLocations(r.locations);
            setLocationsLoading(false);
          }
        },
        (e) => {
          if (live) {
            setError(errorText(e));
            setLocationsLoading(false);
          }
        },
      );
    setName(modal?.action === "rename" ? modal.folder.name : "");
    setRelative("");
    setPicked(false);
    setBrowse(null);
    setError("");
    setContent("");
    setClaude(null);
    setDialogRules(null);
    setProjectFiles("keep");
    setSectionMode("unbind");
    setLoading(false);
    // Root rules wait for the rules tab (rulesHost); sections load right away.
    if (
      modal?.action === "rules" &&
      (modal.target.folderId || rulesHost !== null)
    ) {
      setLoading(true);
      rpc
        .call("rules_read", {
          ...modal.target,
          ...(rulesHost ? { hostId: rulesHost } : {}),
        })
        .then(
          (r) => {
            setContent(r.content);
            setClaude(r.claude);
            setSha(r.sha);
            setDialogRules({
              mode: r.mode,
              sectionTemplate: r.template || r.suggestedSection,
              projectTemplate: r.projectTemplate || r.suggestedProject,
              custom: r.custom,
              customTarget: r.customTarget,
              startup: r.startup,
            });
            setLoading(false);
          },
          (e) => {
            setError(errorText(e));
            setLoading(false);
          },
        );
    }
    return () => {
      live = false;
    };
  }, [modal, rpc, rulesHost]);
  useEffect(() => {
    setRulesHost(
      modal?.action === "rules" && !modal.target.folderId
        ? (modal.rulesHost ?? modal.folder.hostId)
        : null,
    );
  }, [modal]);
  useEffect(() => {
    if (browse === null || !modal || !hostId) return;
    let live = true;
    setLoading(true);
    setListing(null);
    rpc.call("project_browse", { hostId, path: browse }).then(
      (r) => {
        if (live) {
          setListing(r);
          setError("");
          setLoading(false);
        }
      },
      (e) => {
        if (live) {
          setError(errorText(e));
          setLoading(false);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [browse, modal, rpc, hostId]);
  const base = folderPath ?? "";
  const prefix = folderPrefix(base);
  /** A picked folder inside the parent is kept relative; any other is absolute. */
  const pickedPath = (p: string) =>
    p.startsWith(prefix) && p.length > prefix.length
      ? p.slice(prefix.length)
      : p;
  const sectionPath =
    picked && (relative.startsWith("/") || isWindowsPath(relative))
      ? relative
      : prefix + (picked ? relative : name);
  const save = async (allowFresh = false) => {
    if (!modal) return;
    setBusy(true);
    setError("");
    try {
      let created: Folder | undefined;
      if (modal.action === "create") {
        const relativePath = picked ? relative : name.trim();
        if (!allowFresh) {
          const found = await rpc.call("archive_matches", {
            ...modal.target,
            hostId,
            name,
            relativePath,
          });
          if (found.archives.length) {
            setMatches(found.archives);
            return;
          }
        }
        created = await rpc.call("create", {
          ...modal.target,
          hostId,
          name,
          relativePath,
          allowFresh,
        });
      } else if (modal.action === "group")
        created = await rpc.call("group_create", {
          ...modal.target,
          ...(modal.target.folderId === null
            ? { hostId: modal.folder.hostId }
            : {}),
          name,
        });
      else if (modal.action === "rename")
        await rpc.call("rename", { ...modal.target, name });
      else if (modal.action === "forget") {
        if (!modal.target.folderId)
          throw clientUserError(
            "file_section_not_found",
            "Section not found.",
          );
        await rpc.call("section_remove", {
          folderId: modal.target.folderId,
          mode: sectionMode,
        });
      } else if (modal.action === "remove")
        await rpc.call("project_delete", {
          projectId: modal.target.projectId,
          files: projectFiles,
        });
      else {
        const at = {
          ...modal.target,
          ...(rulesHost ? { hostId: rulesHost } : {}),
        };
        await rpc.call("rules_save", {
          ...at,
          content,
          sha,
        });
        if (claude !== null)
          await rpc.call("rules_save", {
            ...at,
            content: claude,
            sha: null,
            file: "CLAUDE.md",
          });
        if (dialogRules)
          await rpc.call("rules_settings_save", {
            projectId: modal.target.projectId,
            folderId: modal.target.folderId,
            mode: dialogRules.mode,
            sectionTemplate: dialogRules.sectionTemplate,
            projectTemplate: dialogRules.projectTemplate,
            custom: dialogRules.custom,
            customTarget: dialogRules.customTarget,
            startup: dialogRules.startup,
          });
      }
      onCreated(created);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => setMatches([]), [name, relative, hostId, picked, modal]);
  const restoreMatch = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const restored = await rpc.call("restore", { id });
      onCreated(restored);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const title =
    browse !== null
      ? t("Выбор папки")
      : modal?.action === "create"
        ? t("Новый раздел")
        : modal?.action === "group"
          ? t("Новая группа")
          : modal?.action === "rules"
            ? t("Правила работы")
            : modal?.action === "rename"
              ? t("Переименовать")
              : modal?.action === "remove"
                ? t("Удалить проект")
                : t("Удалить раздел");
  return (
    <Dialog
      open={!!modal}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{modal?.folder.name}</DialogDescription>
        </DialogHeader>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {modal?.action === "create" && (
          <label className="pf-field">
            {t("Устройство")}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2 w-full justify-between"
                  disabled={busy || locationsLoading}
                >
                  <span className="flex items-center gap-2">
                    <Icon name="Monitor" />
                    {locationsLoading
                      ? t("Загрузка устройств…")
                      : (selectedLocation?.name ?? t("Выберите устройство"))}
                  </span>
                  <Icon name="ChevronDown" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {locations.map((l) => (
                  <DropdownMenuItem
                    key={l.hostId}
                    disabled={!l.available}
                    onSelect={() => {
                      setHostId(l.hostId);
                      setBrowse(null);
                      setRelative("");
                      setPicked(false);
                      setError("");
                    }}
                  >
                    <Icon name="Monitor" />
                    <span>
                      {l.name}
                      {l.reason && (
                        <span className="block text-xs text-muted-foreground">
                          {l.reason}
                        </span>
                      )}
                    </span>
                    {hostId === l.hostId && <Icon name="Check" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </label>
        )}
        {browse !== null ? (
          <>
            <FolderBrowser
              key={hostId + browse}
              hostId={hostId}
              path={listing?.path ?? browse}
              parent={
                listing
                  ? listing.parent
                  : browse.replace(/\/[^/]*\/?$/, "") ||
                    (browse === "/" ? null : "/")
              }
              roots={listing?.roots}
              directories={listing?.directories ?? []}
              loading={loading || busy}
              navigate={setBrowse}
              refresh={() => {
                setLoading(true);
                void rpc
                  .call("project_browse", { hostId, path: browse })
                  .then(setListing, (e) => setError(errorText(e)))
                  .finally(() => setLoading(false));
              }}
              onBusyChange={setBusy}
              onBack={() => setBrowse(null)}
              chooseDisabled={!listing}
              onChoose={(picked) => {
                setRelative(pickedPath(picked));
                setPicked(true);
                if (!name) setName(pathBasename(picked, ""));
                setBrowse(null);
              }}
            />
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(matches.length > 0);
            }}
          >
            {matches.length > 0 && (
              <div className="rounded-lg border p-3 mb-4">
                <p className="font-medium mb-2">
                  {t("В архиве найден раздел с таким названием")}
                </p>
                {matches.map((a) => (
                  <div key={a.id} className="mb-3">
                    <p>
                      {a.folder.name} ·{" "}
                      {new Date(a.createdAt).toLocaleDateString()}
                    </p>
                    <p className="pf-folder-path">{a.folder.path}</p>
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void restoreMatch(a.id)}
                    >
                      <Icon name="Archive" />
                      {t("Восстановить с историей")}
                    </Button>
                  </div>
                ))}
                <p className="text-sm text-muted-foreground">
                  {t(
                    "Восстановление вернёт прежнюю папку, правила, вложенные разделы и чаты на исходное место.",
                  )}
                </p>
              </div>
            )}
            {modal?.action === "group" && (
              <p className="text-sm text-muted-foreground mb-3">
                {t(
                  "Группа объединяет разделы в дереве и не создаёт папку. Разделы внутри неё создаются в ближайшей папке выше.",
                )}{" "}
                {t(
                  "Разделы внутри группы можно создавать на любом устройстве, где у проекта есть папка.",
                )}
              </p>
            )}
            {(modal?.action === "create" ||
              modal?.action === "rename" ||
              modal?.action === "group") && (
              <label className="pf-field">
                {t(
                  modal?.action === "rename" && !modal.target.folderId
                    ? "Название проекта"
                    : modal?.action === "group" ||
                        (modal?.action === "rename" &&
                          isGroupFolder(modal.folder))
                      ? "Название группы"
                      : "Название раздела",
                )}
                <Input
                  autoFocus
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            {modal?.action === "create" && (
              <>
                <label className="pf-field">
                  {t("Папка")}
                  <div className="pf-path-control">
                    <Input
                      readOnly
                      value={sectionPath}
                      aria-label={t("Папка раздела")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={t("Выбрать папку")}
                      disabled={!selectedLocation?.path}
                      onClick={() => {
                        setListing(null);
                        setBrowse(base);
                      }}
                    >
                      <Icon name="Folder" />
                    </Button>
                  </div>
                </label>
                <p className="text-sm text-muted-foreground mb-4">
                  {t(
                    "Новая папка создастся по названию раздела. Кнопка папки позволяет выбрать существующую.",
                  )}{" "}
                  {t("Разные разделы могут указывать на одну папку.")}{" "}
                  {t(
                    "Папку можно выбрать и вне проекта, например папку сайта на сервере.",
                  )}
                </p>
                {picked && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setPicked(false);
                      setRelative("");
                    }}
                  >
                    {t("Создать новую папку по названию")}
                  </Button>
                )}
              </>
            )}
            {modal?.action === "rules" && (
              <>
                {ruleCopies && ruleCopies.length > 1 && (
                  <div
                    className="pf-tabs"
                    role="tablist"
                    aria-label={t("Устройство")}
                  >
                    {ruleCopies.map((c) => (
                      <button
                        key={`${c.projectId}:${c.hostId}`}
                        type="button"
                        role="tab"
                        aria-selected={rulesHost === c.hostId}
                        className={
                          "pf-tab" +
                          (rulesHost === c.hostId ? " pf-selected" : "") +
                          (machines.find((m) => m.id === c.hostId)?.connected
                            ? " pf-tab-live"
                            : "")
                        }
                        title={c.path}
                        disabled={busy}
                        onClick={() => setRulesHost(c.hostId)}
                      >
                        <Icon name="Zap" />
                        {machineName(c.hostId)}
                      </button>
                    ))}
                  </div>
                )}
                {dialogRules && (
                  <div className="pf-agents-override">
                    <RuleFields
                      draft={dialogRules}
                      onChange={(patch) =>
                        setDialogRules({ ...dialogRules, ...patch })
                      }
                      showProject={!modal.target.folderId}
                      namePrefix="pf-dialog"
                      fileSlot={
                        loading ? (
                          <p className="pf-agents-hint">{t("Загрузка…")}</p>
                        ) : (
                          <div className="pf-file-editors">
                            <p className="pf-folder-path">
                              {ruleCopies?.find((c) => c.hostId === rulesHost)
                                ?.path ?? modal.folder.path}
                            </p>
                            <textarea
                              className="pf-rules"
                              aria-label={t("Содержимое AGENTS.md")}
                              rows={10}
                              value={content}
                              onChange={(e) => setContent(e.target.value)}
                            />
                            {claude !== null && (
                              <label className="pf-field">
                                CLAUDE.md
                                <textarea
                                  className="pf-rules"
                                  aria-label="CLAUDE.md"
                                  rows={8}
                                  value={claude}
                                  onChange={(e) => setClaude(e.target.value)}
                                />
                              </label>
                            )}
                          </div>
                        )
                      }
                    />
                    <p className="pf-agents-hint">
                      {t(
                        "Сохранение вписывает свои правила вниз AGENTS.md и CLAUDE.md, если он есть.",
                      )}
                    </p>
                  </div>
                )}
              </>
            )}
            {modal?.action === "forget" && (
              <fieldset className="pf-choices">
                {(
                  [
                    {
                      mode: "unbind" as const,
                      icon: "EyeOff" as const,
                      title: t("Убрать из дерева"),
                      hint: t(
                        "Папка на диске останется. Раздел пропадёт из дерева вместе с чатами, которые в нём открывались. Эти чаты уйдут в архив чатов BB.",
                      ),
                    },
                    {
                      mode: "archive" as const,
                      icon: "Archive" as const,
                      title: t("В архив проекта"),
                      hint: t(
                        "Папка, вложенные разделы и история переедут в скрытый архив. Чаты тоже архивируются. Потом можно восстановить.",
                      ),
                    },
                    {
                      mode: "purge" as const,
                      icon: "Trash2" as const,
                      title: t("Удалить полностью"),
                      hint: t(
                        "Раздел и его чаты исчезнут безвозвратно. Папка на диске удалится, если её не делит другой раздел и внутри нет другого проекта BB.",
                      ),
                      danger: true,
                    },
                  ] as const
                ).map((choice) => (
                  <label
                    key={choice.mode}
                    className={
                      "pf-choice" +
                      (sectionMode === choice.mode ? " pf-choice-on" : "") +
                      ("danger" in choice && choice.danger
                        ? " pf-choice-danger"
                        : "")
                    }
                  >
                    <span className="pf-choice-head">
                      <input
                        type="radio"
                        name="section-remove"
                        checked={sectionMode === choice.mode}
                        onChange={() => setSectionMode(choice.mode)}
                      />
                      <Icon name={choice.icon} />
                      <span className="pf-choice-title">{choice.title}</span>
                    </span>
                    <span className="pf-choice-hint">{choice.hint}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {modal?.action === "remove" && (
              <fieldset className="mb-4 space-y-3">
                <p className="text-sm">
                  {t(
                    "Проект пропадёт из дерева BB. Его чаты будут удалены из BB. Это нельзя отменить из плагина.",
                  )}
                </p>
                <label className="pf-field">
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="project-files"
                      checked={projectFiles === "keep"}
                      onChange={() => setProjectFiles("keep")}
                    />
                    {t("Не трогать файлы")}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t("Папки проекта на всех устройствах останутся на месте.")}
                  </span>
                </label>
                <label className="pf-field">
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="project-files"
                      checked={projectFiles === "archive"}
                      onChange={() => setProjectFiles("archive")}
                    />
                    {t("Перенести файлы в архив")}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t(
                      "Каждая копия папки переедет в скрытый архив рядом с ней, в .bb/archive/projects/.",
                    )}
                  </span>
                </label>
              </fieldset>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {t("Отмена")}
              </Button>
              <Button
                type="submit"
                variant={
                  modal?.action === "remove" ||
                  (modal?.action === "forget" && sectionMode === "purge")
                    ? "destructive"
                    : "default"
                }
                disabled={
                  busy ||
                  loading ||
                  (modal?.action === "create" &&
                    (locationsLoading || !selectedLocation?.available))
                }
              >
                {busy
                  ? t("Сохраняю…")
                  : modal?.action === "group"
                    ? t("Создать")
                    : modal?.action === "create"
                      ? matches.length
                        ? t("Создать новый, не восстанавливая")
                        : t("Создать")
                      : modal?.action === "forget"
                        ? sectionMode === "unbind"
                          ? t("Убрать из дерева")
                          : sectionMode === "purge"
                            ? t("Удалить полностью")
                            : t("Архивировать")
                        : modal?.action === "remove"
                          ? t("Удалить")
                          : t("Сохранить")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default FolderDialog;
