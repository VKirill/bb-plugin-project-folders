import { useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { rpcContract } from "./server";
import { t } from "./i18n";
import { Button } from "./components/ui/button";
import { Icon } from "./components/ui/icon";
import { SettingRow, SettingsGroup, Switch } from "./settings-ui";
import {
  DEFAULT_GITIGNORE_TEMPLATE,
  defaultGitignoreConfig,
  type GitignoreConfig,
} from "./gitignore-template";
import { errorText } from "./error-text";

type ApplyResult = {
  updated: number;
  unchanged: number;
  skipped: number;
  failed: number;
  error?: string;
};

export function GitignoreSettings() {
  const rpc = useRpc<typeof rpcContract>();
  const [config, setConfig] = useState<GitignoreConfig>(defaultGitignoreConfig);
  const [savedConfig, setSavedConfig] = useState<GitignoreConfig>(
    defaultGitignoreConfig,
  );
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    rpc
      .call("gitignore_get", null)
      .then((c) => {
        if (!active) return;
        setConfig(c);
        setSavedConfig(c);
        setLoaded(true);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [rpc]);

  const dirty =
    loaded &&
    (config.createOnProject !== savedConfig.createOnProject ||
      config.createOnSection !== savedConfig.createOnSection ||
      config.mergeExisting !== savedConfig.mergeExisting ||
      config.template !== savedConfig.template);

  const patch = (next: Partial<GitignoreConfig>) => {
    setConfig((c) => ({ ...c, ...next }));
    setSaved(false);
    setError("");
  };

  const save = async () => {
    if (!loaded || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await rpc.call("gitignore_save", config);
      setConfig(next);
      setSavedConfig(next);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const applyAll = async () => {
    if (!loaded || applying || busy) return;
    setApplying(true);
    setError("");
    setResult(null);
    try {
      if (dirty) {
        const next = await rpc.call("gitignore_save", config);
        setConfig(next);
        setSavedConfig(next);
        setSaved(true);
      }
      const res = await rpc.call("gitignore_apply_all", null);
      setResult(res);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setApplying(false);
    }
  };

  const templateDiffers = config.template !== DEFAULT_GITIGNORE_TEMPLATE;

  return (
    <>
      <SettingsGroup
        title={t("Автосоздание .gitignore")}
        hint={t(
          "Плагин добавляет управляемый блок правил, не затирая ваши строки в существующем .gitignore.",
        )}
      >
        <SettingRow
          label={t("Создавать .gitignore при создании проекта")}
          hint={t(
            "Записывает стандартный .gitignore в папку нового проекта или новой копии проекта.",
          )}
        >
          <Switch
            checked={config.createOnProject}
            label={t("Создавать .gitignore при создании проекта")}
            onChange={(createOnProject) => loaded && !busy && patch({ createOnProject })}
          />
        </SettingRow>
        <SettingRow
          label={t("Создавать .gitignore при создании раздела")}
          hint={t(
            "Полезно, когда разделы внутри проекта являются самостоятельными git-репозиториями.",
          )}
        >
          <Switch
            checked={config.createOnSection}
            label={t("Создавать .gitignore при создании раздела")}
            onChange={(createOnSection) => loaded && !busy && patch({ createOnSection })}
          />
        </SettingRow>
        <SettingRow
          label={t("Дополнять существующий .gitignore")}
          hint={t(
            "Если .gitignore уже есть, добавляет или обновляет только управляемый блок. Выключите, чтобы не трогать существующие файлы.",
          )}
        >
          <Switch
            checked={config.mergeExisting}
            label={t("Дополнять существующий .gitignore")}
            onChange={(mergeExisting) => loaded && !busy && patch({ mergeExisting })}
          />
        </SettingRow>
      </SettingsGroup>

      <SettingsGroup
        title={t("Шаблон .gitignore")}
        hint={t(
          "Стандарт на базе github/gitignore: ОС, секреты .env, зависимости, сборки, логи и локальные папки BB/агентов (.bb, .repowise, .gitnexus).",
        )}
      >
        <div className="pf-agents-editor">
          <label className="pf-agents-field">
            {t("Правила шаблона")}
            <textarea
              className="pf-rules"
              rows={12}
              dir="ltr"
              disabled={!loaded || busy}
              value={config.template}
              onChange={(e) => patch({ template: e.target.value })}
            />
          </label>
          <div className="pf-agents-actions">
            <Button disabled={!loaded || busy || !dirty} onClick={() => void save()}>
              <Icon name={saved && !dirty ? "CircleCheck" : "Settings"} />
              {saved && !dirty ? t("Сохранено") : t("Сохранить")}
            </Button>
            <Button
              variant="outline"
              disabled={!loaded || busy || !templateDiffers}
              onClick={() => patch({ template: DEFAULT_GITIGNORE_TEMPLATE })}
            >
              <Icon name="RotateCcw" />
              {t("Сбросить к стандарту")}
            </Button>
            <Button
              variant="outline"
              disabled={
                !loaded ||
                busy ||
                applying ||
                (!config.createOnProject && !config.createOnSection)
              }
              onClick={() => void applyAll()}
            >
              <Icon name="FolderSync" />
              {applying
                ? t("Применяю…")
                : t("Применить к существующим")}
            </Button>
          </div>
          {result && (
            <p className="pf-agents-result">
              {t("Обновлено")}: {result.updated} · {t("без изменений")}:{" "}
              {result.unchanged} · {t("пропущено")}: {result.skipped} ·{" "}
              {t("с ошибками")}: {result.failed}
              {result.error ? ` — ${errorText(result.error)}` : ""}
            </p>
          )}
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
        </div>
      </SettingsGroup>
    </>
  );
}
