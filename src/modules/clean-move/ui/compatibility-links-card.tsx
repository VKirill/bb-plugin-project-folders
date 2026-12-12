import { useCallback, useEffect, useState } from "react";
import { useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../components/ui/button";
import { Icon } from "../../../../components/ui/icon";
import { errorText } from "../../../../error-text";
import { t, useLanguage } from "../../../../i18n";
import type { rpcContract } from "../../../../server";
import type { MoveLinkItem } from "../contract";

export function CompatibilityLinksCard({
  projectId,
}: {
  readonly projectId?: string;
}) {
  useLanguage();
  const rpc = useRpc<typeof rpcContract>();
  const [items, setItems] = useState<MoveLinkItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(() => {
    rpc
      .call("move_links_list", projectId ? { projectId } : null)
      .then(
        (list) => {
          setItems(list);
          setError("");
        },
        (e) => setError(errorText(e)),
      );
  }, [rpc, projectId]);

  useEffect(refresh, [refresh]);
  useRealtime("changed", refresh);

  if (!items.length && !error && !status) return null;

  const migrate = async (item: MoveLinkItem) => {
    const idleCount = Math.max(
      0,
      item.activeChatsOnOldPath - item.busyChatsOnOldPath,
    );
    if (
      !confirm(
        t(
          "Отправить служебный запрос на смену пути в {count} живых чатов? В каждом чате выполнится 1 ход модели.",
        ).replace("{count}", String(idleCount)),
      )
    ) {
      return;
    }
    const key = `${item.kind}:${item.id}`;
    setBusyId(key);
    setError("");
    setStatus("");
    try {
      const res = await rpc.call("move_migrate_chats", {
        kind: item.kind,
        id: item.id,
      });
      const moved = res.direct + res.requested;
      setStatus(
        t("Запрос на перевод пути отправлен в чатов: {count}.").replace(
          "{count}",
          String(moved),
        ),
      );
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const unlink = async (item: MoveLinkItem) => {
    const force = item.activeChatsOnOldPath > 0;
    const message = force
      ? t(
          "На старом пути ещё остаются активные чаты ({count}). Удалить ссылку? Их нельзя будет продолжить в BB без ссылки.",
        ).replace("{count}", String(item.activeChatsOnOldPath))
      : t("Удалить ссылку совместимости по старому пути «{path}»?").replace(
          "{path}",
          item.source,
        );
    if (!confirm(message)) return;
    const key = `${item.kind}:${item.id}`;
    setBusyId(key);
    setError("");
    setStatus("");
    try {
      await rpc.call("move_unlink_symlink", {
        kind: item.kind,
        id: item.id,
        force,
      });
      setStatus(t("Ссылка на старом пути удалена."));
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="pf-card pf-compat-links">
      <h2>{t("Ссылки после переезда")}</h2>
      <p className="text-sm text-muted-foreground mb-2">
        {t(
          "Ярлыки на старых путях позволяют продолжать прежние чаты после переноса папки. Когда все нужные чаты переведены на новый путь, ссылку можно удалить.",
        )}
      </p>
      {error && (
        <p role="alert" className="text-destructive text-sm mb-2">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="text-sm mb-2">
          {status}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {items.map((item) => {
          const key = `${item.kind}:${item.id}`;
          const isBusy = busyId === key;
          const idleCount = Math.max(
            0,
            item.activeChatsOnOldPath - item.busyChatsOnOldPath,
          );
          return (
            <div key={key} className="pf-compat-link-row">
              <div className="min-w-0 flex-1">
                <p className="pf-folder-path">{item.source}</p>
                <p className="text-xs text-muted-foreground">
                  → {item.destination}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {item.activeChatsOnOldPath > 0
                    ? t("Живых чатов на старом пути: {count}").replace(
                        "{count}",
                        String(item.activeChatsOnOldPath),
                      )
                    : t("Живых чатов на старом пути не осталось")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {idleCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => void migrate(item)}
                  >
                    <Icon name="FolderExport" aria-hidden="true" />
                    {t("Перевести чаты ({count})").replace(
                      "{count}",
                      String(idleCount),
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={item.activeChatsOnOldPath === 0 ? "default" : "outline"}
                  disabled={isBusy}
                  onClick={() => void unlink(item)}
                >
                  <Icon name="Trash2" aria-hidden="true" />
                  {t("Удалить ссылку")}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
