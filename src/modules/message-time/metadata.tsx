import { t, useLanguage, type Language } from "../../../i18n";
import {
  experimental_useRpcQuery,
  type ExperimentalMessageMetadataProps,
} from "@get-bb/plugin-sdk/app";
import { treeReadRpc } from "../tree-data";
import type { MessageTimeOptions } from "../../contracts/message-time";

const formats = new Map<string, Intl.DateTimeFormat>();

function formatter(
  lang: Language,
  type: string,
  options: Intl.DateTimeFormatOptions,
) {
  const key = lang + ":" + type;
  let fmt = formats.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(lang, options);
    formats.set(key, fmt);
  }
  return fmt;
}

export function formatMessageTime(
  date: Date,
  { seconds, hour24 }: MessageTimeOptions,
  now = new Date(),
  lang: Language = "ru",
  yesterdayLabel = "Вчера",
) {
  const time = formatter(lang, "clock" + seconds + hour24, {
    hour: hour24 ? "2-digit" : "numeric",
    minute: "2-digit",
    second: seconds ? "2-digit" : undefined,
    hourCycle: hour24 ? "h23" : "h12",
  }).format(date);
  if (date.toDateString() === now.toDateString()) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const year = date.getFullYear() !== now.getFullYear();
  const prefix =
    date.toDateString() === yesterday.toDateString()
      ? yesterdayLabel
      : formatter(lang, "date" + year, {
          day: "numeric",
          month: "short",
          year: year ? "numeric" : undefined,
        }).format(date);
  return prefix + (lang === "ar" ? "، " : ", ") + time;
}

export function MessageTime({ message }: ExperimentalMessageMetadataProps) {
  // Same tagged cache entry as the sidebar. No timeline fetch or DOM observer.
  const { data } = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "prefs_get",
    input: null,
  });
  const options = data?.prefs.view.messageTime;
  if (
    !options?.enabled ||
    !options[message.role] ||
    (message.role === "user" && message.initiator !== "user")
  )
    return null;
  return <LocalizedTime date={new Date(message.createdAt)} options={options} />;
}
function LocalizedTime({
  date,
  options,
}: {
  date: Date;
  options: MessageTimeOptions;
}) {
  const lang = useLanguage();
  if (!Number.isFinite(date.getTime())) return null;
  const title = formatter(lang, "full" + options.hour24, {
    dateStyle: "long",
    timeStyle: "medium",
    hourCycle: options.hour24 ? "h23" : "h12",
  }).format(date);
  return (
    <time
      dateTime={date.toISOString()}
      title={title}
      aria-label={title}
      style={{
        fontSize: "0.75rem",
        lineHeight: 1.4,
        opacity: 0.75,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {formatMessageTime(date, options, new Date(), lang, t("Вчера"))}
    </time>
  );
}
