import { useCallback, useEffect, useState } from "react";
import { useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import type { Archive } from "../../../../archive";
import { Button } from "../../../../components/ui/button";
import { errorText } from "../../../../error-text";
import { direction, t, useLanguage } from "../../../../i18n";
import { PluginSettings } from "../../../../plugin-settings";
import type { rpcContract } from "../../../../server";

export function ArchiveList({ bare = false }: { bare?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const [items, setItems] = useState<Archive[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useCallback(() => {
    rpc.call("archive_list").then(
      (r) => setItems(r.archives),
      (e) => setError(errorText(e)),
    );
  }, [rpc]);
  useEffect(refresh, [refresh]);
  useRealtime("changed", refresh);
  const run = async (a: Archive) => {
    setBusy(a.id);
    setError("");
    try {
      if (a.state === "archiving")
        await rpc.call("archive", { folderId: a.folder.id });
      else await rpc.call("restore", { id: a.id });
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const Wrapper = bare ? "div" : "section";
  return (
    <Wrapper className={bare ? "pf-archive-bare" : "pf-card"}>
      {!bare && <h2>{t("Архив разделов")}</h2>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!items.length && <p className="pf-archive-empty">{t("Архив пуст")}</p>}
      {items.map((a) => (
        <div key={a.id} className="pf-archive-item">
          <div className="pf-archive-info">
            <strong>{a.folder.name}</strong>
            <span className="pf-archive-meta">{a.folder.path}</span>
            <span className="pf-archive-meta">
              {new Date(a.createdAt).toLocaleString()} · {a.members.length}{" "}
              {t("разделов ·")}
              {a.threadIds.length} {t("чатов")}
            </span>
            {a.error && (
              <span role="alert" className="text-destructive pf-archive-meta">
                {errorText(a.error)}
              </span>
            )}
          </div>
          <Button
            variant="outline"
            disabled={busy === a.id}
            onClick={() => void run(a)}
          >
            {busy === a.id
              ? t("Выполняю…")
              : a.state === "archived"
                ? t("Восстановить")
                : t("Повторить")}
          </Button>
        </div>
      ))}
    </Wrapper>
  );
}

export function SettingsSection() {
  useLanguage();
  return (
    <div className="pf" dir={direction()} data-bb-ru-skip="" data-bb-russian-skip="">
      <PluginSettings archive={<ArchiveList bare />} />
    </div>
  );
}

export default SettingsSection;
