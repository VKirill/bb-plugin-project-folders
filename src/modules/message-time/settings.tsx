import { t } from "../../../i18n";
import { SettingRow, SettingsGroup, Switch } from "../../../settings-ui";
import {
  defaults,
  type MessageTimeOptions,
} from "../../contracts/message-time";

const labels = {
  enabled: "Показывать время сообщений",
  user: "У моих сообщений",
  assistant: "У ответов агента",
  seconds: "Показывать секунды",
  hour24: "24-часовой формат",
} as const;

export function MessageTimeSettings({
  value = defaults,
  save,
}: {
  value?: MessageTimeOptions;
  save: (value: MessageTimeOptions) => void;
}) {
  return (
    <SettingsGroup
      title={t("Время сообщений")}
      hint={t("Время над сообщениями по часовому поясу устройства.")}
    >
      {(Object.keys(labels) as (keyof MessageTimeOptions)[]).map((key) => {
        if (!value.enabled && key !== "enabled") return null;
        const id = "pf-message-time-" + key;
        return (
          <SettingRow key={key} htmlFor={id} label={t(labels[key])}>
            <Switch
              id={id}
              label={t(labels[key])}
              checked={value[key]}
              onChange={(checked) => save({ ...value, [key]: checked })}
            />
          </SettingRow>
        );
      })}
    </SettingsGroup>
  );
}
