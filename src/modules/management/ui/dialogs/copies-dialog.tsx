import { useCallback, useEffect, useState } from "react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../../components/ui/icon";
import { Input } from "../../../../../components/ui/input";
import { errorText } from "../../../../../error-text";
import { FolderBrowser } from "../../../../../folder-browser";
import { direction, t } from "../../../../../i18n";
import type { Folder, rpcContract } from "../../../../../server";

export function CopiesDialog({
  root,
  presetHost,
  onClose,
  onChanged,
  onRelocate,
}: {
  root: Folder | null;
  /** Opens with this device already chosen in the "add a copy" form. */
  presetHost?: string | null;
  onClose: () => void;
  onChanged: () => void;
  /** Hands a copy over to the folder picker of the move dialog. */
  onRelocate: (copy: Folder) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [machines, setMachines] = useState<
    { id: string; name: string; connected: boolean }[]
  >([]);
  const [copies, setCopies] = useState<Folder[]>([]);
  const [hostId, setHostId] = useState("");
  const [base, setBase] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [browse, setBrowse] = useState(false);
  const [listing, setListing] = useState<{
    path: string;
    parent: string | null;
    directories: { name: string; path: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmHost, setConfirmHost] = useState<string | null>(null);
  const load = useCallback(() => {
    rpc.call("machines").then(
      (r) => setMachines(r.machines),
      (e) => setError(errorText(e)),
    );
    if (root)
      rpc.call("list").then(
        (r) => setCopies(r.roots.filter((x) => x.projectId === root.projectId)),
        () => {},
      );
  }, [rpc, root]);
  useEffect(() => {
    if (!root) return;
    setHostId(presetHost ?? "");
    setChosen(null);
    setBrowse(false);
    setError("");
    setConfirmHost(null);
    load();
  }, [root, presetHost, load]);
  useEffect(() => {
    if (!root || !hostId) return;
    let live = true;
    setChosen(null);
    setBrowse(false);
    setLoading(true);
    rpc.call("project_browse", { hostId }).then(
      (r) => {
        if (live) {
          setBase(r.path);
          setListing(r);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, hostId, rpc]);
  const enter = async (p: string) => {
    setLoading(true);
    setError("");
    try {
      setListing(await rpc.call("project_browse", { hostId, path: p }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  const add = async () => {
    if (!root || !hostId) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("copy_add", {
        projectId: root.projectId,
        hostId,
        path: chosen ?? base,
      });
      setHostId("");
      setChosen(null);
      onChanged();
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (host: string) => {
    if (!root) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("copy_remove", {
        projectId: root.projectId,
        hostId: host,
      });
      setConfirmHost(null);
      onChanged();
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const free = machines.filter(
    (m) => m.connected && !copies.some((c) => c.hostId === m.id),
  );
  const name = (id: string) => machines.find((m) => m.id === id)?.name ?? id;
  return (
    <Dialog
      open={!!root}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>
            {browse ? t("Выбор папки") : t("Рабочие копии")}
          </DialogTitle>
          <DialogDescription>
            {t("У проекта может быть своя рабочая папка на каждом устройстве.")}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {browse ? (
          <>
            {listing && (
              <FolderBrowser
                key={hostId + listing.path}
                hostId={hostId}
                path={listing.path}
                parent={listing.parent}
                directories={listing.directories}
                loading={loading || busy}
                navigate={(p) => void enter(p)}
                refresh={() => void enter(listing.path)}
                onBusyChange={setBusy}
                onBack={() => setBrowse(false)}
                onChoose={(picked) => {
                  setChosen(picked);
                  setBrowse(false);
                }}
              />
            )}
          </>
        ) : (
          <div className="pf-copies">
            <p className="text-sm text-muted-foreground">
              {t(
                "Папка копии на устройстве. Кнопка рядом с путём открывает выбор папки: проект можно перенести в новую папку или привязать к существующей.",
              )}
            </p>
            {copies.map((c) => (
              <div key={`${c.projectId}:${c.hostId}`} className="pf-copy-row">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">
                    <Icon
                      name="Zap"
                      className={
                        machines.find((m) => m.id === c.hostId)?.connected
                          ? "pf-bolt-live"
                          : ""
                      }
                    />
                    {name(c.hostId)}
                  </p>
                  <div className="pf-path-control">
                    <Input
                      readOnly
                      aria-label={`${t("Папка проекта")} — ${name(c.hostId)}`}
                      value={c.path}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      aria-label={t("Выбрать папку")}
                      onClick={() => onRelocate(c)}
                    >
                      <Icon name="Folder" />
                    </Button>
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-1">
                  {confirmHost === c.hostId ? (
                    <>
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => void remove(c.hostId)}
                      >
                        {t("Убрать")}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setConfirmHost(null)}
                      >
                        {t("Отмена")}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="ghost"
                      disabled={busy || copies.length <= 1}
                      onClick={() => setConfirmHost(c.hostId)}
                    >
                      <Icon name="Trash2" />
                      {t("Убрать")}
                    </Button>
                  )}
                </span>
              </div>
            ))}
            <form
              className="pf-copy-add"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <label className="pf-field">
                {t("Добавить копию на устройстве")}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2 w-full justify-between"
                      disabled={busy || loading}
                    >
                      <span className="flex items-center gap-2">
                        <Icon name="Monitor" />
                        {free.find((m) => m.id === hostId)?.name ??
                          t("Выберите устройство")}
                      </span>
                      <Icon name="ChevronDown" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {free.map((m) => (
                      <DropdownMenuItem
                        key={m.id}
                        onSelect={() => setHostId(m.id)}
                      >
                        <Icon name="Monitor" />
                        {m.name}
                      </DropdownMenuItem>
                    ))}
                    {!free.length && (
                      <DropdownMenuItem disabled>
                        {t("Все подключённые устройства уже заняты.")}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </label>
              {hostId && (
                <label className="pf-field">
                  {t("Папка")}
                  <div className="pf-path-control">
                    <Input
                      aria-label={t("Папка проекта")}
                      required
                      value={chosen ?? base}
                      onChange={(e) => setChosen(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loading}
                      aria-label={t("Выбрать папку")}
                      onClick={() => setBrowse(true)}
                    >
                      <Icon name="Folder" />
                    </Button>
                  </div>
                </label>
              )}
              <p className="text-sm text-muted-foreground">
                {t(
                  "Папка будет создана при необходимости, в неё впишутся правила AGENTS.md. Чаты проекта доступны на каждом устройстве отдельно.",
                )}
              </p>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                  {t("Готово")}
                </Button>
                <Button type="submit" disabled={busy || !hostId}>
                  {busy ? t("Сохраняю…") : t("Добавить копию")}
                </Button>
              </DialogFooter>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default CopiesDialog;
