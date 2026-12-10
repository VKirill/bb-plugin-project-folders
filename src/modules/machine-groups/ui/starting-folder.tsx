import { useEffect, useState } from "react";
import { Button } from "../../../../components/ui/button";
import { Icon } from "../../../../components/ui/icon";
import { Input } from "../../../../components/ui/input";
import { errorText } from "../../../../error-text";
import { t } from "../../../../i18n";
import { machineStartingFolderSchema } from "../../../../preferences";
import { usePrefs } from "../../../../prefs-store";

export function MachineStartingFolderEditor({ hostId }: { hostId: string }) {
  const { prefs, savePrefs } = usePrefs();
  const saved = prefs.projects.startingFolders[hostId] ?? "";
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setDraft(saved);
    setOk(false);
    setError("");
  }, [hostId, saved]);
  const trimmed = draft.trim();
  const valid = machineStartingFolderSchema.safeParse(trimmed).success;
  const dirty = trimmed !== saved;
  const persist = async (nextValue: string) => {
    setBusy(true);
    setError("");
    try {
      const nextMap = { ...prefs.projects.startingFolders };
      if (nextValue) nextMap[hostId] = nextValue;
      else delete nextMap[hostId];
      await savePrefs({
        ...prefs,
        projects: { ...prefs.projects, startingFolders: nextMap },
      });
      setOk(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pf-agents-editor">
      <p className="pf-agents-hint">
        {prefs.projects.startingFolder
          ? `${t("Если оставить пустым, используется общая начальная папка:")} ${prefs.projects.startingFolder}`
          : t(
              "Абсолютный путь на выбранном устройстве. Пустое поле — домашняя папка устройства.",
            )}
      </p>
      <div className="pf-path-control">
        <Input
          aria-label={t("Начальная папка нового проекта")}
          placeholder={prefs.projects.startingFolder || "/home/user/projects"}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setOk(false);
          }}
        />
      </div>
      {!valid && (
        <p role="alert" className="text-destructive text-sm">
          {t(
            "Укажите абсолютный путь без управляющих символов или оставьте поле пустым.",
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="pf-agents-actions">
        <Button
          disabled={busy || !dirty || !valid}
          onClick={() => void persist(trimmed)}
        >
          <Icon name={ok && !dirty ? "CircleCheck" : "Settings"} />
          {ok && !dirty ? t("Сохранено") : t("Сохранить")}
        </Button>
        <Button
          variant="outline"
          disabled={busy || !saved}
          onClick={() => void persist("")}
        >
          {t("Сбросить")}
        </Button>
      </div>
    </div>
  );
}
