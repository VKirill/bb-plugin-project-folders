import { useCallback, useEffect, useRef, useState } from "react";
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
import { usePrefs } from "../../../../../prefs-store";
import type { rpcContract } from "../../../../../server";

export function ProjectDialog({
  open,
  onClose,
  onCreated,
  defaultHostId,
}: {
  open: boolean;
  defaultHostId?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const { prefs, loaded: prefsLoaded } = usePrefs();
  // Read defaults at open/device change, without replacing an in-progress choice.
  const startingFolder = useRef(prefs.projects.startingFolder);
  startingFolder.current = prefs.projects.startingFolder;
  const startingFolders = useRef(prefs.projects.startingFolders);
  startingFolders.current = prefs.projects.startingFolders;
  const browseRequest = useRef(0);
  const [warning, setWarning] = useState("");
  const [hosts, setHosts] = useState<
    { id: string; name: string; connected: boolean }[]
  >([]);
  const [hostId, setHostId] = useState("");
  const [name, setName] = useState("");
  const [base, setBase] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  /** Open folder browser: null = closed, copyHost = picking for that copy's row. */
  const [browse, setBrowse] = useState(false);
  const [listing, setListing] = useState<{
    path: string;
    parent: string | null;
    directories: { name: string; path: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let live = true;
    setError("");
    setName("");
    setChosen(null);
    setBrowse(false);
    setHostId("");
    setBase("");
    setListing(null);
    setLoading(true);
    setWarning("");
    rpc.call("machines").then(
      (r) => {
        if (live) {
          setHosts(r.machines);
          setHostId(
            r.machines.find((h) => h.connected && h.id === defaultHostId)?.id ??
              r.machines.find((h) => h.connected)?.id ??
              "",
          );
        }
      },
      (e) => {
        if (live) setError(errorText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [open, rpc, defaultHostId]);
  useEffect(() => {
    if (!open || !hostId || !prefsLoaded) return;
    const request = ++browseRequest.current;
    setChosen(null);
    setBase("");
    setListing(null);
    setBrowse(false);
    setError("");
    setWarning("");
    setLoading(true);
    const path = startingFolders.current[hostId] || startingFolder.current;
    const load = async () => {
      try {
        let r;
        try {
          r = await rpc.call(
            "project_browse",
            path ? { hostId, path } : { hostId },
          );
        } catch (e) {
          if (!path || request !== browseRequest.current) throw e;
          r = await rpc.call("project_browse", { hostId });
          if (request === browseRequest.current)
            setWarning(
              t(
                "Начальная папка недоступна. Используется домашняя папка выбранного устройства.",
              ) +
                " " +
                path,
            );
        }
        if (request === browseRequest.current) {
          setBase(r.path);
          setListing(r);
        }
      } catch (e) {
        if (request === browseRequest.current) setError(errorText(e));
      } finally {
        if (request === browseRequest.current) setLoading(false);
      }
    };
    void load();
    return () => {
      browseRequest.current++;
    };
  }, [open, hostId, rpc, prefsLoaded]);
  const enter = async (path: string) => {
    const request = ++browseRequest.current;
    setLoading(true);
    setError("");
    try {
      const next = await rpc.call("project_browse", { hostId, path });
      if (request === browseRequest.current) setListing(next);
    } catch (e) {
      if (request === browseRequest.current) setError(errorText(e));
    } finally {
      if (request === browseRequest.current) setLoading(false);
    }
  };
  const save = async () => {
    if (busy || loading || !hostId || !base) return;
    setBusy(true);
    setError("");
    try {
      await rpc.call("project_create", {
        hostId,
        name,
        path: chosen ?? base.replace(/\/$/, "") + "/" + name,
      });
      onCreated();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent className="pf-dialog" dir={direction()}>
        <DialogHeader>
          <DialogTitle>
            {browse ? t("Выбор папки") : t("Новый проект")}
          </DialogTitle>
          <DialogDescription>
            {t("Устройство и рабочая папка проекта")}
          </DialogDescription>
        </DialogHeader>
        {warning && (
          <p role="status" className="text-sm text-muted-foreground">
            {warning}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <label className="pf-field">
          {t("Устройство")}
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
                  {hosts.find((h) => h.id === hostId)?.name ?? t("Загрузка…")}
                </span>
                <Icon name="ChevronDown" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {hosts.map((h) => (
                <DropdownMenuItem
                  key={h.id}
                  disabled={!h.connected}
                  onSelect={() => setHostId(h.id)}
                >
                  <Icon name="Monitor" />
                  {h.name}
                  {!h.connected ? t("— не подключено") : ""}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </label>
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
                  if (!name) setName(picked.split("/").at(-1) ?? "");
                  setBrowse(false);
                }}
              />
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label className="pf-field">
              {t("Название проекта")}
              <Input
                required
                autoFocus
                disabled={busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="pf-field">
              {t("Папка")}
              <div className="pf-path-control">
                <Input
                  aria-label={t("Папка проекта")}
                  required
                  disabled={loading || busy}
                  value={
                    chosen ?? (base ? base.replace(/\/$/, "") + "/" + name : "")
                  }
                  onChange={(e) => setChosen(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading || !hostId}
                  aria-label={t("Выбрать папку")}
                  onClick={() => setBrowse(true)}
                >
                  <Icon name="Folder" />
                </Button>
              </div>
            </label>
            <p className="text-sm text-muted-foreground mb-4">
              {t(
                "Можно выбрать существующую папку или указать новую — она будет создана на выбранном устройстве.",
              )}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {t("Отмена")}
              </Button>
              <Button disabled={busy || loading || !hostId || !base}>
                {busy ? t("Создаю…") : t("Создать проект")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default ProjectDialog;
