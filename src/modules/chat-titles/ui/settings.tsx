import { useEffect, useState } from "react";
import {
  experimental_ProviderModelPicker as ProviderModelPicker,
  experimental_useRpcQuery,
  useRpc,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server";
import { errorText } from "../../../../error-text";
import { t } from "../../../../i18n";
import { SettingRow, SettingsGroup, Switch } from "../../../../settings-ui";
import { chatTitlesRpc } from "../contract";
import {
  defaultChatTitlesConfig,
  type ChatTitlesConfig,
} from "../models/config";
import { MAX_ATTEMPTS } from "../models/policy";

export function ChatTitlesSettings() {
  const rpc = useRpc<typeof rpcContract>();
  const { data, error: loadError } = experimental_useRpcQuery({
    contract: chatTitlesRpc,
    method: "chat_titles_get",
    input: null,
  });
  const [draft, setDraft] = useState<ChatTitlesConfig | null>(null);
  /** On before a model is picked: nothing to save yet. */
  const [picking, setPicking] = useState(false);
  const [candidate, setCandidate] = useState<ChatTitlesConfig["model"]>(null);
  const [error, setError] = useState("");
  const saved = data?.config;
  useEffect(() => setDraft(null), [saved]);

  const config = draft ?? saved ?? defaultChatTitlesConfig;
  const selection = candidate ?? config.model;
  const ownModel = config.model !== null || picking;
  const save = async (next: ChatTitlesConfig) => {
    if (!data) return;
    setDraft(next);
    setError("");
    try {
      await rpc.call("chat_titles_save", next);
    } catch (e) {
      setDraft(null);
      setError(errorText(e));
    }
  };
  const problem = error || (loadError ? errorText(loadError) : "");

  return (
    <div className="pf-sgroup">
      <SettingsGroup title={t("Названия чатов")}>
        <SettingRow
          label={t("Автоматические названия")}
          hint={t(
            "Один раз после первого ответа, только в чатах, созданных после включения. Введённые вами названия не меняются.",
          )}
        >
          <Switch
            label={t("Автоматические названия")}
            checked={config.enabled}
            onChange={(enabled) => void save({ ...config, enabled })}
          />
        </SettingRow>
        <SettingRow
          label={t("Своя модель для названий")}
          hint={t(
            "Сервис BB доступен только из меню чата. Для автоматического названия нового чата без имени сохраните модель. Скрытый чат расходует её лимит.",
          )}
          disabled={!config.enabled}
        >
          {ownModel && (
            <ProviderModelPicker
              value={{
                providerId: selection?.providerId ?? "",
                model: selection?.model ?? "",
                reasoningLevel: selection?.reasoningLevel ?? "low",
                ...(selection?.serviceTier
                  ? { serviceTier: selection.serviceTier }
                  : {}),
              }}
              disabled={!config.enabled}
              align="end"
              onChange={(value) => {
                // A disabled picker still reports what it resolved.
                if (!config.enabled || !value.providerId || !value.model)
                  return;
                const model = {
                  providerId: value.providerId,
                  model: value.model,
                  ...(value.reasoningLevel
                    ? { reasoningLevel: value.reasoningLevel }
                    : {}),
                  ...(value.serviceTier
                    ? { serviceTier: value.serviceTier }
                    : {}),
                };
                setCandidate((old) =>
                  JSON.stringify(model) === JSON.stringify(old) ? old : model,
                );
              }}
            />
          )}
          {candidate &&
            JSON.stringify(candidate) !== JSON.stringify(config.model) && (
              <button
                type="button"
                disabled={!config.enabled}
                onClick={() => {
                  setCandidate(null);
                  void save({ ...config, model: candidate });
                }}
              >
                {t("Сохранить")}
              </button>
            )}
          <Switch
            label={t("Своя модель для названий")}
            checked={ownModel}
            onChange={(on) => {
              if (!config.enabled) return;
              setCandidate(null);
              setPicking(on);
              if (!on && config.model) void save({ ...config, model: null });
            }}
          />
        </SettingRow>
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {problem}
          </p>
        )}
      </SettingsGroup>
      {!!data?.failures.length && (
        <SettingsGroup
          title={t("Последние ошибки")}
          hint={t(
            "До трёх попыток на чат: после ответа агента, с паузой 5 и 30 минут. Смена модели сбрасывает счётчик.",
          )}
        >
          {data.failures.map((failure) => (
            <SettingRow
              key={failure.threadId}
              label={failure.title ?? failure.threadId}
              hint={errorText(failure.error)}
            >
              <span className="text-muted-foreground text-xs">
                {failure.attempts >= MAX_ATTEMPTS
                  ? t("Попытки остановлены")
                  : t("Попыток: {n} из {max}")
                      .replace("{n}", String(failure.attempts))
                      .replace("{max}", String(MAX_ATTEMPTS))}
              </span>
            </SettingRow>
          ))}
        </SettingsGroup>
      )}
    </div>
  );
}
