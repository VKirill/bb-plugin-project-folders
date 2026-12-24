import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";

export const queueLabels = {
  "queued-failed": "Не удалось отправить сообщение из очереди",
  "queued-waiting": "Сообщение в очереди ждёт отправки",
} as const;

export function queuedStatus(thread: PluginSidebarThread) {
  // A running turn or an unread reply can take precedence over the queue indicator.
  if (thread.queuedWork === "failed" || thread.indicator === "queued-failed")
    return "queued-failed";
  if (thread.queuedWork === "waiting" || thread.indicator === "queued-waiting")
    return "queued-waiting";
  return null;
}

export function QueueGlyph({ status }: { status: keyof typeof queueLabels }) {
  const failed = status === "queued-failed";
  const label = t(queueLabels[status]);
  return (
    <span role="img" aria-label={label} title={label} className="pf-draft-dot">
      <Icon
        name={failed ? "AlertTriangle" : "Clock"}
        className={failed ? "pf-draft-icon pf-state-failed" : "pf-draft-icon"}
        aria-hidden="true"
      />
    </span>
  );
}
