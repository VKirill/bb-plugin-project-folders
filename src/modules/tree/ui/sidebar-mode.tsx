import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../components/ui/button";
import { Icon } from "../../../../components/ui/icon";
import { errorText } from "../../../../error-text";
import { t } from "../../../../i18n";
import {
  DEFAULT_SIDEBAR_MODE,
  sidebarModeSchema,
  type SidebarMode,
  type sidebarModeContract,
} from "../../../contracts/sidebar-mode";

export function useSidebarMode() {
  const rpc = useRpc<typeof sidebarModeContract>();
  const [mode, setMode] = useState(DEFAULT_SIDEBAR_MODE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++revision.current;
    try {
      const result = await rpc.call("sidebar_mode_get", null);
      if (revision.current === current) setMode(result.mode);
    } catch {
      // The tree is still usable if the saved view cannot be read.
    }
  }, [rpc]);
  useEffect(() => {
    void refresh();
    return () => { revision.current++; };
  }, [refresh]);
  useRealtime("sidebar-mode", () => void refresh());

  const choose = async (next: SidebarMode) => {
    if (next === mode || saving) return;
    const current = ++revision.current;
    setSaving(true);
    setError("");
    try {
      const result = await rpc.call("sidebar_mode_set", { mode: next });
      if (revision.current === current) setMode(result.mode);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return { mode, saving, error, choose };
}

export function SidebarModeToggle({
  view,
  ready,
}: {
  view: ReturnType<typeof useSidebarMode>;
  ready: boolean;
}) {
  return (
    <>
      <div className="pf-mode" role="group" aria-label={t("Вид списка")}>
        {sidebarModeSchema.options.map((mode) => (
          <Button
            key={mode}
            type="button"
            variant="ghost"
            aria-pressed={view.mode === mode}
            disabled={!ready || view.saving}
            onClick={() => void view.choose(mode)}
          >
            <Icon name={mode === "tree" ? "Folder" : "MessageSquare"} />
            {t(mode === "tree" ? "Дерево" : "Чаты")}
          </Button>
        ))}
      </div>
      {view.error && <p role="alert" className="text-destructive">{view.error}</p>}
    </>
  );
}
